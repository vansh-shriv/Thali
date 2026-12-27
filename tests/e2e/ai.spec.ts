import { expect, test } from './helpers';

test('estimates a described meal, lets it be corrected, and adds it', async ({ app }) => {
  await app.getByRole('button', { name: 'Add to lunch' }).click();
  await app.getByRole('button', { name: 'Photo or text' }).click();
  await app.getByRole('button', { name: 'Estimate', exact: true }).click();
  await expect(app.getByText('Describe the meal or add a photo first.')).toBeVisible();
  await app.getByLabel('Or describe it').fill('2 roti and dal');
  await app.getByRole('button', { name: 'Estimate', exact: true }).click();
  await expect(app.getByText('368 kcal, 15 g protein, 10 g fibre')).toBeVisible();
  // Names from the model are shown as text, never as markup
  await expect(app.getByText('<b>Dal</b> tadka', { exact: false })).toBeVisible();
  await app.getByRole('button', { name: 'More Roti' }).click();
  await expect(app.getByText('423 kcal')).toBeVisible();
  await app.getByRole('dialog').getByRole('button', { name: 'Add to lunch' }).click();
  await expect(app.getByRole('region', { name: 'Lunch' })).toContainText('423 kcal');
});

test('reads a photo, and says when there is no food or the service is busy', async ({ app }) => {
  await app.getByRole('button', { name: 'Add to lunch' }).click();
  await app.getByRole('button', { name: 'Photo or text' }).click();
  await app.getByLabel(/^Choose/).setInputFiles('playwright.config.ts');
  await expect(app.getByText('That photo could not be opened here.')).toBeVisible();
  await app.getByLabel(/^Choose/).setInputFiles('public/icons/icon-512.png');
  await expect(app.getByAltText('Your meal')).toBeVisible();
  await app.getByLabel('Add details (optional)').fill('with extra butter');
  await app.getByRole('button', { name: 'Estimate', exact: true }).click();
  // The scan plays over the photo, and is gone once the answer is there
  await expect(app.locator('.scan canvas').first()).toBeVisible();
  await expect(app.getByRole('button', { name: 'Remove photo' })).toHaveCount(0);
  // Below the photo, so it has to be brought onto the screen
  await expect(app.getByRole('dialog').getByRole('button', { name: 'Add to lunch' })).toBeInViewport({ ratio: 1 });
  await expect(app.getByText('Masala dosa')).toBeVisible();
  await expect(app.locator('.scan')).toHaveCount(0);
  await app.getByRole('button', { name: 'Remove photo' }).click();
  await app.getByLabel('Or describe it').fill('nothing');
  await app.getByRole('button', { name: 'Estimate', exact: true }).click();
  await expect(app.getByText('No food was found.')).toBeVisible();
  await app.getByLabel('Or describe it').fill('overloaded');
  await app.getByRole('button', { name: 'Estimate', exact: true }).click();
  await expect(app.getByText('The estimator is busy. Try again in a minute.')).toBeVisible();
  // The test server allows three a day
  await app.getByLabel('Or describe it').fill('one more roti');
  await app.getByRole('button', { name: 'Estimate', exact: true }).click();
  await expect(app.getByText('You have used today’s 3 estimates and questions.')).toBeVisible();
});

test('a phone opens its camera app or gallery, and a computer without a camera says so', async ({ app, isMobile }) => {
  await app.getByRole('button', { name: 'Add to lunch' }).click();
  await app.getByRole('button', { name: 'Photo or text' }).click();
  // Closing the gallery without a photo leaves the panel open. The browser reports it like an Escape key.
  await app.getByLabel(/^Choose/).dispatchEvent('cancel');
  await expect(app.getByRole('dialog', { name: 'Add food' })).toBeVisible();
  if (isMobile) {
    await expect(app.getByLabel('Take a photo')).toHaveAttribute('capture', 'environment');
    await expect(app.getByLabel('Choose from gallery')).not.toHaveAttribute('capture');
    await app.getByLabel('Take a photo').setInputFiles('public/icons/icon-512.png');
  } else {
    await app.getByRole('button', { name: 'Take a photo' }).click();
    await expect(app.getByText(/No camera was found|The camera is blocked/)).toBeVisible();
    await app.getByRole('button', { name: 'Back' }).click();
    await app.getByLabel('Choose a photo').setInputFiles('public/icons/icon-512.png');
  }
  await expect(app.getByAltText('Your meal')).toBeVisible();
});

test('the coach answers with the person’s own numbers', async ({ app }) => {
  await app.getByRole('link', { name: 'Eat' }).click();
  await app.getByRole('button', { name: 'Ask the coach' }).click();
  await app.getByRole('button', { name: 'What should I eat for dinner?' }).click();
  await expect(app.getByText('Have dal, two roti and curd. Your plan is 1940 kcal.')).toBeVisible();
  await app.getByLabel('Your question').fill('And tomorrow?');
  await expect(app.getByRole('button', { name: 'Ask', exact: true })).toBeEnabled();
  await app.keyboard.press('Enter');
  await expect(app.getByText('Your plan is 1940 kcal.')).toHaveCount(2);
  await app.getByRole('button', { name: 'Close' }).click();
  await app.getByRole('button', { name: 'Ask the coach' }).click();
  await expect(app.getByText('And tomorrow?')).toBeVisible();
});

test('the coach looks at a photo, and remembers what was in it', async ({ app }) => {
  await app.getByRole('link', { name: 'Eat' }).click();
  await app.getByRole('button', { name: 'Ask the coach' }).click();
  await app.getByRole('button', { name: 'Add a photo' }).click();
  await app.getByLabel(/^Choose|^From gallery/).setInputFiles('playwright.config.ts');
  await expect(app.getByText('That photo could not be opened here.')).toBeVisible();
  await app.getByRole('button', { name: 'Add a photo' }).click();
  await app.getByLabel(/^Choose|^From gallery/).setInputFiles('public/icons/icon-512.png');
  await expect(app.getByAltText('Your photo')).toBeVisible();
  await app.getByRole('button', { name: 'Remove photo' }).click();
  await expect(app.getByAltText('Your photo')).toHaveCount(0);
  await app.getByRole('button', { name: 'Add a photo' }).click();
  await app.getByLabel(/^Choose|^From gallery/).setInputFiles('public/icons/icon-512.png');

  // A photo can go without a word
  await app.getByRole('button', { name: 'Ask', exact: true }).click();
  await expect(app.locator('.scan canvas').first()).toBeVisible();
  await expect(app.getByText('Looking at your photo').first()).toBeVisible();
  await expect(app.getByText('From this menu, have the idli.')).toBeVisible();
  await expect(app.locator('.scan')).toHaveCount(0);

  const next = app.waitForRequest('**/api/coach');
  await app.getByLabel('Your question').fill('How many?');
  await app.getByRole('button', { name: 'Ask', exact: true }).click();
  const { messages, photo } = (await next).postDataJSON() as { messages: { seen?: string }[]; photo?: object };
  expect(messages[0].seen).toBe('A menu: masala dosa 90, idli 50, poha 40');
  expect(photo).toBeUndefined();
  await expect(app.getByText('and curd. Your plan is 1940 kcal.')).toBeVisible();
});

test('a question that failed can be asked again with one tap', async ({ app }) => {
  await app.getByRole('link', { name: 'Eat' }).click();
  await app.getByRole('button', { name: 'Ask the coach' }).click();
  await app.route('**/api/coach', (route) => route.abort());
  await app.getByLabel('Your question').fill('Is poha fine?');
  await app.getByRole('button', { name: 'Ask', exact: true }).click();
  await expect(app.getByText('You are offline. This needs a connection.')).toBeVisible();
  await app.unroute('**/api/coach');
  await app.getByRole('button', { name: 'Try again' }).click();
  await expect(app.getByText('Your plan is 1940 kcal.')).toBeVisible();
  await expect(app.getByText('Is poha fine?')).toHaveCount(1);
  await expect(app.getByRole('button', { name: 'Try again' })).toHaveCount(0);
});

test('refuses requests from other websites and from nobody', async ({ app, playwright }) => {
  const evil = { origin: 'https://evil.example', 'sec-fetch-site': 'cross-site' };
  for (const path of ['/api/sync', '/api/estimate', '/api/coach'])
    expect((await app.request.post(path, { data: {}, headers: evil })).status(), path).toBe(403);
  const stranger = await playwright.request.newContext({
    baseURL: 'http://localhost:3210',
    extraHTTPHeaders: { origin: 'http://localhost:3210' },
  });
  for (const path of ['/api/sync', '/api/estimate', '/api/coach'])
    expect((await stranger.post(path, { data: {} })).status(), path).toBe(401);
  expect((await stranger.get('/api/barcode/8901491101837')).status()).toBe(401);
  await stranger.dispose();
});
