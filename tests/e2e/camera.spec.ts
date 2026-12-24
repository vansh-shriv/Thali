import path from 'node:path';
import { expect, test } from './helpers';

/** The browser is given a video of a barcode in place of a camera, so these cover the camera and the reader themselves */
test.use({
  permissions: ['camera'],
  launchOptions: {
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: [
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      `--use-file-for-fake-video-capture=${path.resolve('tests/fixtures/barcode.mjpeg')}`,
    ],
  },
});

test('reads a barcode with the camera', async ({ app }) => {
  await app.getByRole('button', { name: 'Add to evening' }).click();
  await app.getByRole('button', { name: 'Barcode' }).click();
  await expect(app.getByRole('dialog', { name: 'Test Brand Classic Salted Chips' })).toBeVisible({ timeout: 20_000 });
});

test('takes a photo with the webcam of a computer, and turns it off', async ({ app, isMobile }) => {
  test.skip(isMobile, 'Phones use their own camera app');
  await app.getByRole('button', { name: 'Add to evening' }).click();
  await app.getByRole('button', { name: 'Photo or text' }).click();
  await app.getByRole('button', { name: 'Take a photo' }).click();
  const take = app.getByRole('button', { name: 'Take photo', exact: true });
  await expect(take).toBeEnabled();
  const track = await app
    .getByLabel('Camera view')
    .evaluateHandle((video) => ((video as HTMLVideoElement).srcObject as MediaStream).getTracks()[0]);
  await take.click();
  await expect(app.getByAltText('Your meal')).toBeVisible();
  expect(await track.evaluate((t) => t.readyState)).toBe('ended');

  await app.getByRole('button', { name: 'Estimate', exact: true }).click();
  await expect(app.getByText('Masala dosa')).toBeVisible();
});
