import path from 'node:path';
import { expect, test } from './helpers';

/** The browser is given a video of a barcode in place of a camera, so this covers the reader itself */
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
