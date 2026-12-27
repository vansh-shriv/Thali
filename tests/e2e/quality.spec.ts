import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, push, test, TODAY } from './helpers';
import { zeroNutrients } from '../../src/core/nutrition';

const PUBLIC = ['/', '/sign-in', '/sign-up', '/forgot-password', '/reset-password', '/privacy', '/terms'];
const APP = ['/today', '/eat', '/move', '/progress', '/settings'];

const check = async (page: Page, where: string) => {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  expect.soft(violations.map((v) => `${where}: ${v.id} ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
};
const noSidewaysScroll = async (page: Page, where: string) => {
  const extra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(extra, `${where} is wider than the screen`).toBeLessThanOrEqual(0);
};
const fill = (context: Parameters<typeof push>[0]) =>
  push(context, [
    {
      entity: 'entry',
      key: 'entry-0001',
      patch: {
        date: TODAY,
        meal: 'breakfast',
        name: 'Averyveryverylongfoodnamewithoutanyspacesatallwhichmustwrap',
        unit: 'katori',
        grams: 150,
        qty: 1.5,
        per: { ...zeroNutrients(), kcal: 2150, protein: 7.5, sodium: 9000 },
        foodId: null,
        loggedAt: 1,
      },
    },
    {
      entity: 'activity',
      key: 'activity-1',
      patch: {
        date: TODAY,
        name: 'Brisk walk',
        minutes: 60,
        kcal: 280,
        strength: false,
        routine: null,
        lifts: null,
        loggedAt: 1,
      },
    },
    { entity: 'day', key: TODAY, patch: { weight: 88, waist: 96, water: 3, steps: 12345 } },
    { entity: 'day', key: '2026-12-21', patch: { weight: 88.4, waist: 97 } },
  ]);

for (const scheme of ['light', 'dark'] as const) {
  test(`public pages are accessible in ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    for (const path of PUBLIC) {
      await page.goto(path);
      await check(page, path);
    }
  });

  test(`the app is accessible in ${scheme}`, async ({ app, context }) => {
    test.slow();
    await fill(context);
    await app.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    for (const path of APP) {
      await app.goto(path);
      await expect(app.getByRole('heading', { level: 1 })).toBeVisible();
      await check(app, path);
    }
    await app.goto('/today');
    await app.getByRole('button', { name: 'Add to lunch' }).click();
    for (const tab of ['Photo or text', 'Barcode', 'New food', 'Search']) {
      await app.getByRole('button', { name: tab, exact: true }).click();
      await check(app, `Add food, ${tab}`);
    }
    await app.getByRole('button', { name: /^Dal tadka/ }).click();
    await check(app, 'Quantity');
    await app.goto('/eat');
    await app.getByRole('button', { name: 'Ask the coach' }).click();
    await check(app, 'Ask the coach');
    await app.getByRole('button', { name: 'Add a photo' }).click();
    await check(app, 'Ask the coach, where to get a photo');
    await app.getByLabel(/^Choose|^From gallery/).setInputFiles('public/icons/icon-512.png');
    await expect(app.getByAltText('Your photo')).toBeVisible();
    await check(app, 'Ask the coach, with a photo');
    await app.getByRole('button', { name: 'Ask', exact: true }).click();
    await expect(app.getByText('From this menu, have the idli.')).toBeVisible();
    await check(app, 'Ask the coach, an answer');
  });
}

test('nothing is wider than the screen, from small phones up', async ({ app, context }) => {
  test.slow();
  await fill(context);
  for (const width of [320, 360, 480, 700, 831, 832, 1024, 1600]) {
    await app.setViewportSize({ width, height: 760 });
    for (const path of [...APP, '/setup', '/privacy']) {
      await app.goto(path);
      await expect(app.getByRole('heading', { level: 1 })).toBeVisible();
      await noSidewaysScroll(app, `${path} at ${width}px`);
    }
  }
  await context.clearCookies();
  for (const width of [320, 390, 768, 1280]) {
    await app.setViewportSize({ width, height: 760 });
    await app.goto('/');
    await noSidewaysScroll(app, `Landing at ${width}px`);
  }
});

test('works with a keyboard alone', async ({ app }) => {
  await app.keyboard.press('Tab');
  await expect(app.getByRole('link', { name: 'Skip to content' })).toBeFocused();
  await app.getByRole('button', { name: 'Add to lunch' }).focus();
  await app.keyboard.press('Enter');
  const sheet = app.getByRole('dialog', { name: 'Add food' });
  await expect(sheet).toBeVisible();
  expect(await sheet.evaluate((d) => d.contains(document.activeElement))).toBe(true);
  await app.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(app.getByRole('button', { name: 'Add to lunch' })).toBeFocused();
});
