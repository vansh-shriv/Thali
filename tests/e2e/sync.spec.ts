import { expect, NOW, plan, push, saved, signIn, test } from './helpers';

test('a phone and a computer keep each other up to date', async ({ app, email, browser }) => {
  const pc = await browser.newContext({ baseURL: 'http://localhost:3210', viewport: { width: 1200, height: 800 } });
  await signIn(pc, email);
  const page = await pc.newPage();
  await page.clock.install({ time: NOW });
  await page.goto('/today');
  await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();

  await app.getByRole('button', { name: 'Add to lunch' }).click();
  await app.getByRole('button', { name: 'Add one Rice, cooked' }).click();
  await app.getByRole('button', { name: 'Close' }).click();
  await app.getByRole('button', { name: /add a glass/ }).click();
  await saved(app);

  // The computer checks once a minute while it is on screen
  await page.getByRole('button', { name: /^Steps/ }).click();
  await page.getByLabel('Steps for the day').fill('4000');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('region', { name: 'Lunch' })).toContainText('Rice, cooked');
  await expect(page.getByRole('button', { name: /add a glass/ })).toContainText('0.25 L');

  await app.clock.runFor(61_000);
  await expect(app.getByRole('button', { name: /^Steps/ })).toContainText('4,000');
  await pc.close();
});

test('two tabs show the same thing', async ({ app, context }) => {
  const second = await context.newPage();
  await second.clock.install({ time: NOW });
  await second.goto('/today');
  await expect(second.getByRole('heading', { name: 'Today' })).toBeVisible();
  await app.getByRole('button', { name: /add a glass/ }).click();
  await expect(second.getByRole('button', { name: /add a glass/ })).toContainText('0.25 L');
});

test('a new device says so when the server cannot be reached, and recovers', async ({ page, context, email }) => {
  expect(email).toBeTruthy();
  await push(context, [{ entity: 'profile', key: 'me', patch: plan }]);
  await page.route('**/api/sync', (route) => route.abort());
  await page.goto('/today');
  await expect(page.getByRole('heading', { name: 'Your log could not be loaded' })).toBeVisible();
  await expect(page.getByText('Check your connection')).toBeVisible();
  await page.unroute('**/api/sync');
  await page.route('**/api/sync', (route) => route.fulfill({ status: 500, body: '{}' }));
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('Something is wrong on the server.')).toBeVisible();
  await page.unroute('**/api/sync');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();
});
