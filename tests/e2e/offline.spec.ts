import { expect, pull, saved, test } from './helpers';

test.use({ serviceWorkers: 'allow' });

test('works without a network, on pages never opened before, and catches up later', async ({ app, context }) => {
  // Wait until every page is kept on the device
  await expect(async () => {
    const kept = await app.evaluate(async () =>
      (await (await caches.open('thali-pages-1')).keys()).map((r) => new URL(r.url).pathname),
    );
    expect(new Set(kept)).toEqual(new Set(['/today', '/eat', '/move', '/progress', '/settings', '/setup']));
  }).toPass({ timeout: 20_000 });

  await context.setOffline(true);
  await app.reload();
  await expect(app.getByRole('heading', { name: 'Today' })).toBeVisible();
  await expect(app.getByText('You are offline.')).toBeVisible();

  await app.getByRole('button', { name: 'Add to lunch' }).click();
  await app.getByRole('button', { name: 'Add one Roti, plain' }).click();
  await app.getByRole('button', { name: 'Close' }).click();
  await expect(app.getByText('1 change saved on this device and will sync later.')).toBeVisible();

  for (const [link, heading] of [
    ['Progress', 'Progress'],
    ['Move', 'Move'],
    ['Eat', 'What to eat'],
    ['Today', 'Today'],
  ]) {
    await app.getByRole('link', { name: link }).click();
    await expect(app.getByRole('heading', { name: heading, level: 1 })).toBeVisible();
  }
  await app.goto('/progress');
  await expect(app.getByRole('heading', { name: 'Progress', exact: true })).toBeVisible();
  await app.goto('/today');
  await expect(app.getByRole('region', { name: 'Lunch' })).toContainText('110 kcal');

  await context.setOffline(false);
  await app.evaluate(() => window.dispatchEvent(new Event('online')));
  await saved(app);
  await expect(app.getByText('You are offline.')).toHaveCount(0);
  expect((await pull(context)).filter((r) => r.entity === 'entry')).toHaveLength(1);
});

test('can be installed', async ({ page, request }) => {
  const manifest = await (await request.get('/manifest.webmanifest')).json();
  expect(manifest).toMatchObject({ name: 'Thali', start_url: '/today', display: 'standalone' });
  for (const icon of manifest.icons) {
    const response = await request.get(icon.src);
    expect(response.headers()['content-type']).toBe('image/png');
    const [width, height] = [(await response.body()).readUInt32BE(16), (await response.body()).readUInt32BE(20)];
    expect(`${width}x${height}`).toBe(icon.sizes);
  }
  await page.goto('/');
  await expect(page.locator('link[rel=manifest]')).toHaveAttribute('href', '/manifest.webmanifest');
});
