import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './helpers';

/** The browser plays beeps in place of a microphone, so these cover the recording itself */
test.use({
  permissions: ['microphone'],
  launchOptions: {
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  },
});

/** Keeps every microphone track that the page opens, to see whether it was turned off again */
async function openCoach(app: Page) {
  await app.evaluate(() => {
    const media = navigator.mediaDevices;
    const open = media.getUserMedia.bind(media);
    const tracks: MediaStreamTrack[] = [];
    Object.assign(window, { tracks });
    media.getUserMedia = async (wanted) => {
      const stream = await open(wanted);
      tracks.push(...stream.getTracks());
      return stream;
    };
  });
  await app.getByRole('link', { name: 'Eat' }).click();
  await app.getByRole('button', { name: 'Ask the coach' }).click();
}
const listening = (app: Page) =>
  app.evaluate(
    () => (window as unknown as { tracks: MediaStreamTrack[] }).tracks.filter((t) => t.readyState === 'live').length,
  );

test('takes a spoken question, shows it in words and answers it', async ({ app }) => {
  await openCoach(app);
  await app.getByRole('button', { name: 'Ask by voice' }).click();
  await expect(app.getByText('Recording. Say your question, then press Ask.')).toBeAttached();
  await expect(app.getByRole('button', { name: 'Ask', exact: true })).toBeFocused();
  const { violations } = await new AxeBuilder({ page: app }).analyze();
  expect(violations.map((v) => `${v.id} ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
  await expect(app.getByText('0:01')).toBeVisible();
  expect(await listening(app)).toBe(1);
  const request = app.waitForRequest('**/api/coach');
  await app.getByRole('button', { name: 'Ask', exact: true }).click();
  const { voice, messages } = (await request).postDataJSON() as {
    voice: { type: string; data: string };
    messages: object[];
  };
  expect(voice.type).toBe('audio/webm');
  expect(messages).toEqual([{ role: 'user', content: '' }]);
  await expect(app.getByText('Rajma mein kitna protein hai?')).toBeVisible();
  await expect(app.getByText('About 9 g in a katori.')).toBeVisible();
  expect(await listening(app)).toBe(0);
  // Back to typing or the next spoken question
  await expect(app.getByRole('button', { name: 'Ask by voice' })).toBeEnabled();
  await app.getByLabel('Your question').fill('And dal?');
  await expect(app.getByRole('button', { name: 'Ask by voice' })).toHaveCount(0);
});

test('turns the microphone off when a recording is cancelled or the panel is closed', async ({ app }) => {
  await openCoach(app);
  let asked = 0;
  app.on('request', (request) => (asked += Number(request.url().endsWith('/api/coach'))));
  await app.getByRole('button', { name: 'Ask by voice' }).click();
  await expect(app.getByText('0:01')).toBeVisible();
  await app.getByRole('button', { name: 'Cancel recording' }).click();
  await expect(app.getByRole('button', { name: 'Ask by voice' })).toBeFocused();
  expect(await listening(app)).toBe(0);

  await app.getByRole('button', { name: 'Ask by voice' }).click();
  await expect(app.getByText('0:01')).toBeVisible();
  await app.getByRole('button', { name: 'Close' }).click();
  await expect(app.getByRole('dialog')).toHaveCount(0);
  await expect.poll(() => listening(app)).toBe(0);
  expect(asked).toBe(0);
});

test('says what to do when a question was too short, was not heard, or the microphone is blocked', async ({ app }) => {
  await openCoach(app);
  await app.getByRole('button', { name: 'Ask by voice' }).click();
  await app.getByRole('button', { name: 'Ask', exact: true }).click();
  await expect(app.getByRole('alert').filter({ hasText: 'Nothing was heard.' })).toBeVisible();

  const message = 'Nothing was heard. Hold the microphone closer and try again, or type your question.';
  await app.route('**/api/coach', (route) =>
    route.fulfill({ status: 422, json: { error: { code: 'ai_unreadable', message } } }),
  );
  await app.getByRole('button', { name: 'Ask by voice' }).click();
  await expect(app.getByText('0:01')).toBeVisible();
  await app.getByRole('button', { name: 'Ask', exact: true }).click();
  await expect(app.getByText(message)).toBeVisible();
  // The same recording would be just as hard to hear
  await expect(app.getByRole('button', { name: 'Try again' })).toHaveCount(0);
  // Neither the recording nor what was said about it comes back
  await app.getByRole('button', { name: 'Close' }).click();
  await app.getByRole('button', { name: 'Ask the coach' }).click();
  await expect(app.getByRole('button', { name: 'What should I eat for dinner?' })).toBeVisible();

  await app.evaluate(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('no', 'NotAllowedError'));
  });
  await app.getByRole('button', { name: 'Ask by voice' }).click();
  await expect(app.getByText('The microphone is blocked.')).toBeVisible();
  await expect(app.getByLabel('Your question')).toBeVisible();
});
