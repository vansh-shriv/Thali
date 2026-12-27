import type { Page } from '@playwright/test';
import { accessible, expect, test, TODAY } from './helpers';

/**
 * The body finder, with a drawn person who walks up and turns around in front of the camera. The browser draws without a
 * graphics card here, which is slow but gives the same answers.
 */
test.use({
  launchOptions: {
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  },
});
test.slow();

const FILM = 'tests/fixtures/turning.webm';
/** Moments of the film, in seconds */
const [TOO_NEAR, FRONT, LEFT] = [1, 2.8, 5];
const PATIENT = { timeout: 45_000 };

/** Makes the camera show a moment of the film, until the next one is asked for */
async function pretendCamera(page: Page) {
  const film = (await import('node:fs/promises')).readFile(FILM, 'base64');
  await page.evaluate(
    async (data) => {
      const video = Object.assign(document.createElement('video'), { muted: true });
      video.src = URL.createObjectURL(new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))]));
      await new Promise((done) => (video.onloadeddata = done));
      const canvas = Object.assign(document.createElement('canvas'), { width: 540, height: 960 });
      const draw = () => canvas.getContext('2d')!.drawImage(video, 0, 0, 540, 960);
      setInterval(draw, 60);
      navigator.mediaDevices.getUserMedia = async () => canvas.captureStream(15);
      Object.assign(window, { film: video, scene: canvas });
    },
    await film,
  );
}
const show = (page: Page, time: number) =>
  page.evaluate((time) => {
    (window as unknown as { film: HTMLVideoElement }).film.currentTime = time;
  }, time);
/** A picture of what the camera shows, cut out differently: `size` times as large, and moved */
async function picture(page: Page, size: number, x: number, y: number) {
  const data = await page.evaluate(
    ([size, x, y]) => {
      const { scene } = window as unknown as { scene: HTMLCanvasElement };
      const canvas = Object.assign(document.createElement('canvas'), { width: 900, height: 1200 });
      const context = canvas.getContext('2d')!;
      context.fillStyle = '#c3cabf';
      context.fillRect(0, 0, 900, 1200);
      context.drawImage(scene, x, y, 540 * size, 960 * size);
      return canvas.toDataURL('image/png').split(',')[1];
    },
    [size, x, y],
  );
  return { name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from(data, 'base64') };
}
/** What was saved: how much of the body each photo shows, and a small grey copy of its middle */
const kept = (page: Page) =>
  page.evaluate(async () => {
    const wait = <T>(request: IDBRequest<T>) =>
      new Promise<T>((done) => (request.onsuccess = () => done(request.result)));
    const db = await wait(indexedDB.open(`thali-photos-${localStorage.getItem('thali:user')}`));
    const work = db.transaction(['info', 'photos']);
    const [info, photos] = await Promise.all([
      wait(work.objectStore('info').getAll()) as Promise<{ date: string; pose: string; part: string }[]>,
      wait(work.objectStore('photos').getAll()) as Promise<ArrayBuffer[]>,
    ]);
    db.close();
    const out: Record<string, { part: string; grey: number[] }> = {};
    for (const [i, { date, pose, part }] of info.entries()) {
      const image = await createImageBitmap(new Blob([photos[i]]));
      const [w, h] = [image.width, image.height];
      const context = new OffscreenCanvas(27, 48).getContext('2d')!;
      context.drawImage(image, w * 0.2, h * 0.1, w * 0.6, h * 0.8, 0, 0, 27, 48);
      out[`${date} ${pose}`] = {
        part,
        grey: [...context.getImageData(0, 0, 27, 48).data].filter((_, k) => k % 4 === 1),
      };
    }
    return out;
  });
const apart = (a: number[], b: number[]) => a.reduce((sum, value, i) => sum + Math.abs(value - b[i]), 0) / a.length;
const openDay = (page: Page) => page.getByRole('button', { name: /^Photos/ }).click();
const canFind = (page: Page) => page.evaluate(() => Boolean(document.createElement('canvas').getContext('webgl2')));

test('the camera finds someone, says what to do, and takes the photo by itself', async ({ app }) => {
  test.skip(!(await canFind(app)), 'This browser has no WebGL');
  await pretendCamera(app);
  await show(app, TOO_NEAR);
  const asked: string[] = [];
  app.on('request', (r) => r.method() !== 'GET' && asked.push(new URL(r.url()).pathname));

  await openDay(app);
  await app.getByRole('group', { name: 'Timer' }).getByRole('button', { name: 'Auto' }).click();
  await app.getByRole('button', { name: 'Open the camera' }).click();
  const camera = app.getByRole('dialog', { name: 'Camera' });
  const words = camera.getByRole('status');
  await expect(words).toContainText(
    'Press Start, then step back until your head and hips are in the picture.',
    PATIENT,
  );
  await camera.getByRole('button', { name: 'Back' }).click();
  await camera.getByRole('button', { name: 'Right' }).click();
  await camera.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(camera.getByText('Move back', { exact: true })).toBeVisible(PATIENT);
  await expect(camera.getByRole('button', { name: 'Take it anyway' })).toBeVisible();
  await accessible(app, 'The camera, waiting');
  await expect(camera.getByRole('button', { name: 'Front' }).locator('svg')).toHaveCount(0);

  await show(app, FRONT);
  await expect(words).toHaveText('Good. Stay like that.', PATIENT);
  await expect(camera.getByRole('button', { name: 'Front' }).locator('svg')).toBeAttached(PATIENT);
  await show(app, LEFT);
  await expect(app.getByRole('button', { name: 'Save 2 photos' })).toBeVisible(PATIENT);
  await app.getByRole('button', { name: 'Save 2 photos' }).click();
  await expect(app.getByText('2 photos saved on this device')).toBeVisible();
  const photos = await kept(app);
  expect(Object.entries(photos).map(([name, { part }]) => `${name} ${part}`)).toEqual([
    `${TODAY} front whole`,
    `${TODAY} left whole`,
  ]);
  expect(asked.filter((path) => path !== '/api/sync')).toEqual([]);
});

test('photos of any size line themselves up', async ({ app }) => {
  test.skip(!(await canFind(app)), 'This browser has no WebGL');
  await pretendCamera(app);
  await show(app, FRONT);
  await app.waitForTimeout(300);
  // The same person, once far away on the left, and once near and without legs
  const [far, near] = [await picture(app, 1, 20, 180), await picture(app, 1.9, -60, 60)];
  const add = async (side: string, photo: typeof far) => {
    await app.getByRole('button', { name: side, exact: true }).click();
    await app.getByLabel(/^From gallery|^Choose files/).setInputFiles(photo);
    await expect(app.getByText('You were found in it, and it is lined up.')).toBeVisible(PATIENT);
  };
  await openDay(app);
  await add('Left side', near);
  await app.getByRole('button', { name: 'Save 1 photo' }).click();

  await openDay(app);
  await app.getByLabel('Day', { exact: true }).fill('2026-12-01');
  await add('Left side', far);
  const alone = app.getByRole('button', { name: 'Left side, new photo' }).locator('img');
  const before = await alone.getAttribute('src');
  await add('Front', near);
  // The photo of the whole body leaves out the legs, like the other one
  await expect(alone).not.toHaveAttribute('src', before!);
  await app.getByRole('button', { name: 'Save 2 photos' }).click();
  await expect(app.getByText('2 photos saved on this device')).toBeVisible();

  const photos = await kept(app);
  expect(Object.values(photos).map(({ part }) => part)).toEqual(['upper', 'upper', 'upper']);
  expect(apart(photos[`${TODAY} left`].grey, photos['2026-12-01 left'].grey)).toBeLessThan(10);
});

test('a video needs no lining up', async ({ app }) => {
  test.skip(!(await canFind(app)), 'This browser has no WebGL');
  await openDay(app);
  await app.getByLabel(/^From gallery|^Choose files/).setInputFiles(FILM);
  const stage = app.getByRole('dialog', { name: 'Your video' });
  await expect(stage.getByText('Looking for you in the picture')).toBeVisible(PATIENT);
  await expect(stage.getByLabel('Moment in the video')).toBeVisible(PATIENT);
  await expect(stage.getByText('Slide if another moment is better.')).toBeVisible();
  // The outline is only there for someone who moves the picture by hand
  await expect(stage.getByText('Shoulders')).toHaveCount(0);
  await stage.getByRole('button', { name: 'Zoom in' }).click();
  await expect(stage.getByText('Shoulders')).toBeVisible();
  await stage.getByRole('button', { name: 'Right', exact: true }).click();
  await expect(stage.getByText('Shoulders')).toHaveCount(0);
  await stage.getByRole('button', { name: 'Done' }).click();
  await expect(app.getByRole('button', { name: 'Save 4 photos' })).toBeVisible(PATIENT);
});
