import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { accessible, createAccount, expect, newEmail, NOW, plan, push, signIn, test, TODAY } from './helpers';

/** The browser shows a test picture in place of a camera. The countdown runs on a clock that can be moved on. */
test.use({
  permissions: ['camera'],
  launchOptions: {
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  },
});

const PICTURE = 'public/icons/icon-512.png';
const openDay = (page: Page) => page.getByRole('button', { name: /^Photos/ }).click();
const progress = (page: Page) => page.getByRole('navigation').getByRole('link', { name: 'Progress' }).first().click();

/** Which photos this browser keeps for whoever is signed in, and what is in them */
const kept = (page: Page) =>
  page.evaluate(async () => {
    const wait = <T>(request: IDBRequest<T>) =>
      new Promise<T>((done, fail) => {
        request.onsuccess = () => done(request.result);
        request.onerror = () => fail(request.error);
      });
    const db = await wait(indexedDB.open(`thali-photos-${localStorage.getItem('thali:user')}`));
    const photos = db.transaction('photos').objectStore('photos');
    const [keys, data] = await Promise.all([wait(photos.getAllKeys()), wait(photos.getAll())]);
    db.close();
    const out: Record<string, { width: number; height: number; hash: string }> = {};
    for (const [i, key] of keys.entries()) {
      const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', data[i] as ArrayBuffer));
      const { width, height } = await createImageBitmap(new Blob([data[i] as ArrayBuffer]));
      out[(key as string[]).join(' ')] = { width, height, hash: hash.slice(0, 6).join('.') };
    }
    return out;
  });
/** Puts small drawn photos in the library, all four sides of each day, and loads the page again */
async function fill(page: Page, dates: string[], at = NOW.getTime()) {
  await page.evaluate(
    async ({ dates, at }) => {
      const request = indexedDB.open(`thali-photos-${localStorage.getItem('thali:user')}`);
      const db = await new Promise<IDBDatabase>((done) => (request.onsuccess = () => done(request.result)));
      const canvas = Object.assign(document.createElement('canvas'), { width: 180, height: 320 });
      const context = canvas.getContext('2d')!;
      for (const [i, date] of dates.entries())
        for (const [p, pose] of ['front', 'left', 'back', 'right'].entries()) {
          context.fillStyle = `hsl(${i * 40 + p * 90} 60% 50%)`;
          context.fillRect(0, 0, 180, 320);
          const photo = await new Promise<Blob>((done) => canvas.toBlob((blob) => done(blob!), 'image/jpeg'));
          const data = await photo.arrayBuffer();
          const work = db.transaction(['info', 'photos'], 'readwrite');
          work.objectStore('photos').put(data, [date, pose]);
          work.objectStore('info').put({ date, pose, bytes: data.byteLength, at });
          await new Promise((done) => (work.oncomplete = done));
        }
      db.close();
    },
    { dates, at },
  );
  await page.reload();
}

test('takes all four sides in one go, and sends them nowhere', async ({ app, isMobile }) => {
  const sent: string[] = [];
  app.on('request', (r) => {
    if (r.method() !== 'GET') sent.push(`${new URL(r.url()).pathname} ${r.postDataBuffer()?.length ?? 0}`);
  });
  await openDay(app);
  await app.getByRole('button', { name: 'Open the camera' }).click();
  const camera = app.getByRole('dialog', { name: 'Camera' });
  await expect(camera.getByText('Step back until your head and feet touch the lines.')).toBeVisible();
  await expect(camera.getByRole('button', { name: 'Switch camera' })).toHaveCount(isMobile ? 1 : 0);
  await expect(camera.getByRole('button', { name: 'Last photo' })).toHaveCount(0);
  const track = await camera
    .getByLabel('Camera view')
    .evaluateHandle((video) => ((video as HTMLVideoElement).srcObject as MediaStream).getTracks()[0]);

  await camera.getByRole('button', { name: 'Start' }).click();
  await expect(camera.getByRole('status')).toHaveText('Face the camera, arms slightly away from your body.');
  await app.clock.runFor(10_000);
  const turns = [
    'Quarter turn to your right. Look straight ahead.',
    'Quarter turn to your right. Now your back is to the camera.',
    'Quarter turn to your right. Look straight ahead.',
  ];
  for (const [i, words] of turns.entries()) {
    // The photo itself takes real time. Only the waiting is skipped.
    await expect(camera.getByRole('button', { name: ['Front', 'Left', 'Back'][i] }).locator('svg')).toBeAttached();
    await app.clock.runFor(900);
    await expect(camera.getByRole('status')).toHaveText(words);
    await app.clock.runFor(6000);
  }
  await expect(camera.getByRole('button', { name: 'Right' }).locator('svg')).toBeAttached();
  await app.clock.runFor(900);
  await expect(camera).toHaveCount(0);
  expect(await track.evaluate((t) => t.readyState)).toBe('ended');

  await app.getByRole('button', { name: 'Save 4 photos' }).click();
  await expect(app.getByText('4 photos saved on this device')).toBeVisible();
  await expect(app.getByRole('button', { name: /^Photos/ })).toContainText('Done');
  const photos = await kept(app);
  expect(Object.keys(photos)).toEqual(['back', 'front', 'left', 'right'].map((side) => `${TODAY} ${side}`));
  for (const { width, height } of Object.values(photos)) expect(width / height).toBeCloseTo(9 / 16, 2);

  // The log may sync in the meantime. That is a cursor and no changes, far too small for a photo.
  for (const request of sent) {
    const [path, size] = request.split(' ');
    expect(path).toBe('/api/sync');
    expect(Number(size)).toBeLessThan(200);
  }

  // Opened again, the sheet has a tick where the photos are, not the photos
  await openDay(app);
  await expect(app.getByRole('button', { name: 'Front, saved' })).toBeVisible();
  await expect(app.getByRole('dialog').locator('img')).toHaveCount(0);
});

test('keeps what was taken when the camera is closed early', async ({ app }) => {
  await openDay(app);
  await app.getByRole('button', { name: 'Open the camera' }).click();
  const camera = app.getByRole('dialog', { name: 'Camera' });
  // Two sides only, and a shorter wait
  await camera.getByRole('button', { name: 'Left' }).click();
  await camera.getByRole('button', { name: 'Right' }).click();
  await camera.getByRole('button', { name: '10 s countdown. Press to change' }).click();
  await camera.getByRole('button', { name: '15 s countdown. Press to change' }).click();
  await camera.getByRole('button', { name: 'Start' }).click();
  await app.clock.runFor(5000);
  await expect(camera.getByRole('button', { name: 'Front' }).locator('svg')).toBeAttached();
  await app.clock.runFor(900);
  await expect(camera.getByRole('status')).toHaveText('Turn around. Now your back is to the camera.');
  await app.keyboard.press('Escape');
  await expect(camera).toHaveCount(0);

  await app.getByRole('button', { name: 'Close' }).click();
  await expect(app.getByText('1 photo not saved')).toBeVisible();
  await app.getByRole('button', { name: 'Undo' }).click();
  await expect(app.getByRole('button', { name: 'Front, new photo' })).toBeVisible();
  await app.getByRole('button', { name: 'Save 1 photo' }).click();
  await expect(app.getByRole('button', { name: /^Photos/ })).toContainText('1 of 2');
  await app.reload();
  await expect(app.getByRole('button', { name: /^Photos/ })).toContainText('2 sides, once a day');
});

test('lines up a photo from the gallery, for an earlier day', async ({ app }) => {
  await openDay(app);
  await app.getByRole('button', { name: 'Left side' }).click();
  const gallery = app.getByLabel(/^From gallery|^Choose a photo/);
  await gallery.setInputFiles({ name: 'x.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('not a photo') });
  await expect(app.getByText('That photo could not be opened here. Try another one.')).toBeVisible();
  await gallery.setInputFiles(PICTURE);

  const stage = app.getByRole('dialog', { name: 'Line it up' });
  await expect(stage).toBeVisible();
  const zoom = stage.getByLabel('Zoom', { exact: true });
  await stage.getByRole('button', { name: 'Zoom in' }).click();
  await expect(zoom).toHaveValue('0.1');
  const frame = stage.getByRole('group', { name: 'Your photo. The arrow keys move it' });
  const look = () => frame.locator('canvas').evaluate((c) => (c as HTMLCanvasElement).toDataURL().length);
  const before = await look();
  await frame.focus();
  for (let i = 0; i < 20; i++) await app.keyboard.press('ArrowRight');
  await expect.poll(look).not.toBe(before);
  await stage.getByRole('button', { name: 'Done' }).click();
  await expect(stage).toHaveCount(0);

  // Taken out again, it is gone, and there is nothing left to save
  await app.getByRole('button', { name: 'Left side, new photo' }).click();
  await app.getByRole('button', { name: 'Remove' }).click();
  await expect(app.getByRole('button', { name: /^Save/ })).toHaveCount(0);
  await gallery.setInputFiles(PICTURE);
  await stage.getByRole('button', { name: 'Done' }).click();

  await app.getByLabel('Day', { exact: true }).fill('2026-12-01');
  await expect(app.getByRole('dialog', { name: 'Photos, 1 Dec 2026' })).toBeVisible();
  await app.getByRole('button', { name: 'Save 1 photo' }).click();
  await expect(app.getByText('1 photo saved on this device')).toBeVisible();
  expect(Object.keys(await kept(app))).toEqual(['2026-12-01 left']);
  await expect(app.getByRole('button', { name: /^Photos/ })).toContainText('Not yet');
});

test('says what to do when the camera is not allowed', async ({ app, isMobile }) => {
  await app.evaluate(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('no', 'NotAllowedError'));
  });
  await openDay(app);
  await app.getByRole('button', { name: 'Open the camera' }).click();
  await expect(app.getByText(/^The camera is blocked. Allow it for this site in your browser settings/)).toBeVisible();
  await expect(app.getByRole('button', { name: 'Open the camera' })).toHaveCount(0);
  // The first side is picked already, and the phone's own camera takes over
  await expect(app.getByRole('heading', { name: 'Front' })).toBeVisible();
  if (isMobile) expect(await app.getByLabel('Take a photo').getAttribute('capture')).toBe('user');
  await app.getByLabel(/^From gallery|^Choose a photo/).setInputFiles(PICTURE);
  await app.getByRole('button', { name: 'Done' }).click();
  await expect(app.getByRole('heading', { name: 'Left side' })).toBeVisible();
});

test('plays the photos, compares two days and makes a video', async ({ app, context }) => {
  test.slow();
  await push(context, [
    { entity: 'day', key: '2026-12-01', patch: { weight: 90, waist: 99 } },
    { entity: 'day', key: '2026-12-21', patch: { weight: 88 } },
  ]);
  await fill(app, ['2026-12-01', '2026-12-11', '2026-12-21']);
  await progress(app);
  await expect(app.getByText('3 days, 12 photos.')).toBeVisible();
  await app.getByRole('button', { name: 'Look back' }).click();
  const sheet = app.getByRole('dialog', { name: 'Look back' });
  const position = sheet.getByLabel('Position in the film');
  await sheet.getByRole('button', { name: 'Play', exact: true }).last().click();
  await expect.poll(async () => Number(await position.inputValue())).toBeGreaterThan(0.5);
  await sheet.getByRole('button', { name: 'Pause' }).click();

  await sheet.getByRole('button', { name: 'All', exact: true }).click();
  await sheet.getByRole('button', { name: 'Hide weight' }).click();
  await sheet.getByRole('button', { name: 'Make a video' }).click();
  await expect(sheet.getByText('Keep this page open.')).toBeVisible();
  const save = sheet.getByRole('button', { name: /^Save the video/ });
  await expect(save).toBeVisible({ timeout: 40_000 });
  const [video] = await Promise.all([app.waitForEvent('download'), save.click()]);
  expect(video.suggestedFilename()).toMatch(new RegExp(`^thali-all-sides-${TODAY}\\.(mp4|webm)$`));
  expect((await readFile((await video.path())!)).length).toBeGreaterThan(20_000);
  // It shows what was chosen when it was made, so another choice needs another video
  await sheet.getByRole('button', { name: 'Hide face' }).click();
  await expect(sheet.getByRole('button', { name: 'Make a video' })).toBeVisible();

  await sheet.getByRole('button', { name: 'Compare' }).click();
  await expect(sheet.getByAltText('Front, 1 Dec 2026')).toBeVisible();
  await expect(sheet.getByAltText('Front, 21 Dec 2026')).toBeAttached();
  await expect(sheet.getByText('90.0 kg')).toBeVisible();
  await expect(sheet.getByText('Waist 99 cm')).toBeVisible();
  const slider = sheet.getByLabel('Move between the two photos');
  const box = (await slider.locator('..').boundingBox())!;
  await app.mouse.move(box.x + box.width * 0.5, box.y + 60);
  await app.mouse.down();
  await app.mouse.move(box.x + box.width * 0.2, box.y + 60, { steps: 5 });
  await app.mouse.up();
  await expect(slider).toHaveValue(/^(19|20|21)(\.\d+)?$/);
  await sheet.getByLabel('Right', { exact: true }).selectOption('2026-12-11');
  await expect(sheet.getByAltText('Front, 11 Dec 2026')).toBeAttached();

  await sheet.getByRole('button', { name: 'All photos', exact: true }).click();
  await sheet.getByText('11 Dec 2026').click();
  await expect(sheet.locator('figure img')).toHaveCount(4);
  await sheet.getByRole('button', { name: 'Delete this day' }).click();
  await expect(sheet.getByText('11 Dec 2026', { exact: true })).toHaveCount(0);
  await app.getByRole('button', { name: 'Undo' }).click();
  await expect(sheet.getByText('11 Dec 2026', { exact: true })).toBeVisible();
  expect(Object.keys(await kept(app))).toHaveLength(12);
  await sheet.getByRole('button', { name: 'Delete all photos' }).click();
  await sheet.getByRole('button', { name: 'Delete them all' }).click();
  await expect(app.getByText('All photos deleted')).toBeVisible();
  expect(await kept(app)).toEqual({});
});

test('at the goal, the whole way is one tap away', async ({ app, context }) => {
  await push(context, [{ entity: 'day', key: TODAY, patch: { weight: 73 } }]);
  await fill(app, ['2026-12-01', '2026-12-21']);
  await progress(app);
  await expect(app.getByRole('heading', { name: 'You are in your goal range. Watch the whole way' })).toBeVisible();
  await app.getByRole('button', { name: 'Play it' }).click();
  await expect(app.getByLabel('Position in the film')).toBeVisible();
});

test('an example shows what the film looks like', async ({ app }) => {
  await progress(app);
  await app.getByRole('button', { name: 'See an example' }).click();
  const sheet = app.getByRole('dialog', { name: 'An example' });
  await sheet.getByRole('button', { name: 'Play', exact: true }).last().click();
  await expect
    .poll(async () => Number(await sheet.getByLabel('Position in the film').inputValue()))
    .toBeGreaterThan(0.5);
  await expect(sheet.getByRole('button', { name: 'Make a video' })).toHaveCount(0);
});

test('a backup brings the photos to another device', async ({ app, browser, email }) => {
  await fill(app, ['2026-11-01', '2026-11-02'], NOW.getTime() - 40 * 864e5);
  await progress(app);
  await expect(app.getByText('Time for a backup.')).toBeVisible();
  const [file] = await Promise.all([
    app.waitForEvent('download'),
    app.getByRole('button', { name: 'Back up all photos' }).click(),
  ]);
  expect(file.suggestedFilename()).toBe(`thali-photos-${TODAY}.zip`);
  await expect(app.getByText('Time for a backup.')).toHaveCount(0);
  await expect(app.getByText('Last backup: 23 Dec 2026.')).toBeVisible();

  const other = await browser.newContext();
  await signIn(other, email);
  const page = await other.newPage();
  await page.goto('/progress');
  await expect(page.getByText('They stay on this device.', { exact: false })).toBeVisible();
  const restore = page.getByLabel('Photo backup');
  await restore.setInputFiles({ name: 'x.zip', mimeType: 'application/zip', buffer: Buffer.from('nothing') });
  await expect(page.getByText('That file could not be read')).toBeVisible();
  await restore.setInputFiles((await file.path())!);
  await expect(page.getByText('8 photos added')).toBeVisible();
  expect(await kept(page)).toEqual(await kept(app));
  await restore.setInputFiles((await file.path())!);
  await expect(page.getByText('All of those photos are here already')).toBeVisible();
  await other.close();
});

test('an iPhone app on the home screen saves files through the share sheet', async ({ browser, isMobile }) => {
  test.skip(!isMobile, 'Only phones have it');
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)',
  });
  await context.addInitScript(() => {
    const shared: string[] = [];
    Object.assign(window, { shared, away: true });
    Object.defineProperties(navigator, {
      standalone: { value: true },
      canShare: { value: () => true },
      share: {
        value: async ({ files }: { files: File[] }) => {
          if (!navigator.userActivation.isActive) throw new DOMException('no tap', 'NotAllowedError');
          if ((window as unknown as { away: boolean }).away) throw new DOMException('closed', 'AbortError');
          shared.push(files[0].name);
        },
      },
    });
  });
  await createAccount(context);
  await push(context, [{ entity: 'profile', key: 'me', patch: plan }]);
  const page = await context.newPage();
  await page.goto('/progress');
  await expect(page.getByRole('button', { name: 'See an example' })).toBeVisible();
  await expect(page.getByText(/^On an iPhone, first add Thali/)).toHaveCount(0);
  await fill(page, ['2026-12-20'], 1);
  const save = page.getByRole('button', { name: /^Save the backup/ });
  await page.getByRole('button', { name: 'Back up all photos' }).click();
  await save.click();
  // Closed without saving, so there is still no backup
  await expect(page.getByRole('button', { name: 'Back up all photos' })).toBeVisible();
  await page.evaluate(() => Object.assign(window, { away: false }));
  await page.getByRole('button', { name: 'Back up all photos' }).click();
  await save.click();
  await expect(page.getByText('Backup saved. Keep it somewhere safe')).toBeVisible();
  await expect(page.getByText(/Last backup:/)).toBeVisible();
  const shared = await page.evaluate(() => (window as unknown as { shared: string[] }).shared);
  expect(shared).toHaveLength(1);
  expect(shared[0]).toMatch(/^thali-photos-.*\.zip$/);
  await context.close();
});

test('signing out asks about the photos, and they belong to one account', async ({ app, context, email }) => {
  await fill(app, ['2026-12-20']);
  await app.goto('/settings');
  await app.getByRole('button', { name: 'Sign out' }).click();
  await expect(app.getByText(/^4 progress photos are on this device only/)).toBeVisible();
  await app.getByRole('button', { name: 'Sign out, keep photos' }).click();
  await expect(app).toHaveURL('/');

  // Someone else on the same browser does not see them
  await createAccount(context, newEmail());
  await push(context, [{ entity: 'profile', key: 'me', patch: plan }]);
  await app.goto('/progress');
  await expect(app.getByRole('button', { name: 'See an example' })).toBeVisible();
  await app.goto('/settings');
  await app.getByRole('button', { name: 'Sign out' }).click();
  await expect(app).toHaveURL('/');

  // The first person finds them again, and takes them along this time
  await signIn(context, email);
  await app.goto('/progress');
  await expect(app.getByText('1 day, 4 photos.')).toBeVisible();
  await app.goto('/settings');
  await app.getByRole('button', { name: 'Sign out' }).click();
  await app.getByRole('button', { name: 'Sign out, delete photos' }).click();
  await expect(app).toHaveURL('/');
  expect((await app.evaluate(() => indexedDB.databases())).filter((db) => db.name?.includes('photos'))).toEqual([]);
  await signIn(context, email);
  await app.goto('/progress');
  await expect(app.getByRole('button', { name: 'See an example' })).toBeVisible();
});

test('deleting the account deletes its photos from the device', async ({ app }) => {
  await fill(app, ['2026-12-20']);
  await app.goto('/settings');
  await app.getByRole('button', { name: 'Delete account' }).click();
  await expect(app.getByText(/^It also deletes the 4 progress photos on this device/)).toBeVisible();
  await app.getByLabel('Your password').fill('correct horse battery');
  await app.getByRole('button', { name: 'Delete my account and data' }).click();
  await expect(app).toHaveURL(/deleted=1/);
  expect((await app.evaluate(() => indexedDB.databases())).filter((db) => db.name?.includes('photos'))).toEqual([]);
});

for (const colorScheme of ['light', 'dark'] as const)
  test(`the photo screens are accessible in ${colorScheme}`, async ({ app }) => {
    test.slow();
    await app.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await fill(app, ['2026-12-01', '2026-12-21']);
    await openDay(app);
    await accessible(app, 'A day');
    await app.getByRole('button', { name: 'Back', exact: true }).click();
    await accessible(app, 'One side');
    await app.getByLabel(/^From gallery|^Choose a photo/).setInputFiles(PICTURE);
    await expect(app.getByRole('dialog', { name: 'Line it up' })).toBeVisible();
    await accessible(app, 'Lining up');
    await app.getByRole('button', { name: 'Done' }).click();
    await app.getByRole('button', { name: 'Take again' }).click();
    await expect(app.getByRole('button', { name: 'Start' })).toBeVisible();
    await accessible(app, 'Camera');
    await app.getByRole('button', { name: 'Start' }).click();
    await accessible(app, 'Countdown');
    await app.keyboard.press('Escape');
    await app.goto('/progress');
    await accessible(app, 'Progress');
    await app.getByRole('button', { name: 'Look back' }).click();
    for (const tab of ['Play', 'Compare', 'All photos']) {
      await app.getByRole('group', { name: 'View' }).getByRole('button', { name: tab }).click();
      if (tab === 'All photos') await app.getByText('21 Dec 2026').click();
      await expect(
        app
          .getByRole('dialog')
          .locator(tab === 'Play' ? 'canvas' : 'img')
          .first(),
      ).toBeVisible();
      await accessible(app, tab);
    }
  });

test('the photo screens fit a small phone', async ({ app }) => {
  await app.setViewportSize({ width: 320, height: 568 });
  await fill(app, ['2026-12-01', '2026-12-21']);
  const extra = () =>
    app.evaluate(() =>
      [document.documentElement, ...document.querySelectorAll('dialog[open], dialog[open] > div')].map(
        (e) => e.scrollWidth - e.clientWidth,
      ),
    );
  await openDay(app);
  expect(Math.max(...(await extra()))).toBe(0);
  await app.getByRole('button', { name: 'Open the camera' }).click();
  await expect(app.getByRole('button', { name: 'Start' })).toBeInViewport({ ratio: 1 });
  expect(Math.max(...(await extra()))).toBe(0);
  await app.keyboard.press('Escape');
  await app.getByRole('button', { name: 'Close' }).click();
  await progress(app);
  await app.getByRole('button', { name: 'Look back' }).click();
  for (const tab of ['Play', 'Compare', 'All photos']) {
    await app.getByRole('group', { name: 'View' }).getByRole('button', { name: tab }).click();
    expect(Math.max(...(await extra()))).toBe(0);
  }
});
