import { readFileSync } from 'node:fs';
import { addDays } from '../../src/core/dates';
import { zeroNutrients } from '../../src/core/nutrition';
import { expect, plan, pull, push, saved, test, TODAY } from './helpers';

/** A month of someone who eats 1,900 kcal, burns about 2,300 and weighs in every other day */
const month = () =>
  Array.from({ length: 30 }, (_, i) => {
    const date = addDays(TODAY, i - 30);
    const food = {
      date,
      meal: 'lunch' as const,
      name: 'Everything',
      unit: 'day',
      grams: 0,
      qty: 1,
      per: { ...zeroNutrients(), kcal: 1900, protein: 80, fibre: 28 },
      foodId: null,
      loggedAt: 1,
    };
    return [
      { entity: 'entry' as const, key: `month-${1000 + i}`, patch: food },
      ...(i % 2
        ? []
        : [
            {
              entity: 'day' as const,
              key: date,
              patch: { weight: +(88 - i * 0.052 + Math.sin(i) * 0.3).toFixed(1) },
            },
          ]),
    ];
  }).flat();

test('swaps a planned meal and logs it', async ({ app, context }) => {
  await app.getByRole('link', { name: 'Eat' }).click();
  await expect(app.getByRole('button', { name: 'Wednesday, today' })).toHaveAttribute('aria-pressed', 'true');
  await expect(app.getByRole('heading', { name: 'Mess plate, done right' })).toBeVisible();
  await app.getByRole('button', { name: 'Swap lunch' }).click();
  await expect(app.getByRole('heading', { name: 'Rice, sambar, sprouts and curd' })).toBeVisible();
  await app.getByRole('button', { name: 'I ate this for lunch' }).click();
  await saved(app);
  expect((await pull(context)).find((r) => r.entity === 'profile')?.data).toMatchObject({ swaps: { '3lunch': 3 } });
  await app.getByRole('link', { name: 'Today' }).click();
  await expect(app.getByRole('region', { name: 'Lunch' })).toContainText('Rice, cooked');
  await app.getByRole('link', { name: 'Eat' }).click();
  await app.getByRole('button', { name: 'Thursday' }).click();
  await expect(app.getByRole('button', { name: 'I ate this for lunch' })).toHaveCount(0);
});

test('logs exercise and remembers the weights lifted', async ({ app }) => {
  await app.getByRole('link', { name: 'Move' }).click();
  await app.getByRole('button', { name: 'Add activity' }).click();
  await app.getByLabel('Minutes', { exact: true }).fill('60');
  await expect(app.getByText('290 kcal burnt.')).toBeVisible();
  await app.getByRole('button', { name: 'Save' }).click();
  await expect(app.getByText('so 145 kcal was added to your food for the day')).toBeVisible();

  await app.getByRole('button', { name: 'Open workout A' }).click();
  await app.getByRole('group', { name: 'Goblet squat' }).getByLabel('Weight, kg').fill('12.5');
  await app.getByRole('group', { name: 'Goblet squat' }).getByLabel('Reps or seconds a set').fill('12, 11, 10');
  await app.getByRole('button', { name: 'Save workout' }).click();
  await expect(app.getByRole('heading', { name: 'Workout done. Rest up' })).toBeVisible();
  await app.getByRole('button', { name: 'Open workout B' }).click();
  await app.getByRole('button', { name: 'Workout A', exact: true }).click();
  await expect(app.getByText('Last time: 12.5 kg, 12, 11, 10')).toBeVisible();
  await app.getByRole('button', { name: 'Close' }).click();

  await app.getByRole('button', { name: 'Add activity' }).click();
  await app.getByRole('button', { name: 'Something else' }).click();
  await app.getByLabel('What was it?').fill('Kabaddi');
  await app.getByRole('button', { name: 'Save' }).click();
  await expect(app.getByText('Enter the calories it burnt.')).toBeVisible();
  await app.getByLabel('Calories burnt').fill('250');
  await app.getByRole('button', { name: 'Save' }).click();
  await app.getByRole('button', { name: 'Remove Kabaddi, Today' }).click();
  await expect(app.getByRole('listitem').filter({ hasText: 'Kabaddi' })).toHaveCount(0);
  await app.getByRole('button', { name: 'Undo' }).click();
  await expect(app.getByRole('listitem').filter({ hasText: 'Kabaddi' })).toBeVisible();
});

test('weighs in, and checks a reading that looks wrong', async ({ app, context }) => {
  await app.getByRole('link', { name: 'Progress' }).click();
  await app.getByRole('button', { name: 'Weigh in' }).click();
  await app.getByLabel('Weight, kg').fill('70');
  await app.getByRole('button', { name: 'Save' }).click();
  await expect(app.getByText('That is 18.0 kg away from your last weigh-in.')).toBeVisible();
  await app.getByLabel('Weight, kg').fill('88.6');
  await app.getByLabel('Waist, cm (optional)').fill('96');
  await app.getByRole('button', { name: 'Save' }).click();
  await expect(app.getByText('88.6 kg').first()).toBeVisible();
  await saved(app);
  // On the first day a better reading becomes the starting point, and the plan follows it
  expect((await pull(context)).find((r) => r.entity === 'profile')?.data).toMatchObject({
    startWeight: 88.6,
    kcal: 1950,
  });
});

test('reviews a month and corrects the target', async ({ app, context }) => {
  await push(context, [{ entity: 'profile', key: 'me', patch: { startDate: addDays(TODAY, -30) } }, ...month()]);
  await app.goto('/progress');
  await expect(app.getByRole('heading', { name: /Trim a little: 1,\d{3} kcal/ })).toBeVisible();
  await expect(app.getByRole('img', { name: /Weight from 23 Nov to 23 Dec/ })).toBeVisible();
  const use = app.getByRole('button', { name: /^Use 1,/ });
  const target = (await use.textContent())!.replace('Use ', '');
  await use.click();
  await expect(app.getByRole('heading', { name: 'Checked in, all set' })).toBeVisible();
  await app.getByRole('link', { name: 'Today' }).click();
  await expect(app.getByRole('img', { name: new RegExp(`${target} calories left`) })).toBeVisible();
});

test('imports the file from the Claude version, once', async ({ app, context }) => {
  await app.goto('/settings');
  await app.getByLabel('File to import').setInputFiles('tests/fixtures/thali-artifact.csv');
  await expect(app.getByText('This file has 4 foods, 1 activities and 1 days')).toBeVisible();
  await app.getByRole('button', { name: 'Import', exact: true }).click();
  await saved(app);
  const count = async () => (await pull(context)).filter((r) => r.entity === 'entry').length;
  expect(await count()).toBe(4);
  await app.getByLabel('File to import').setInputFiles('tests/fixtures/thali-artifact.csv');
  await app.getByRole('button', { name: 'Import', exact: true }).click();
  await saved(app);
  expect(await count()).toBe(4);
  await app
    .getByLabel('File to import')
    .setInputFiles({ name: 'other.csv', mimeType: 'text/csv', buffer: Buffer.from('a,b\n1,2') });
  await expect(app.getByText('This does not look like a Thali file.')).toBeVisible();
  await app.goto('/today');
  await expect(app.getByRole('region', { name: 'Dinner' })).toContainText('Soya chunk curry');
});

test('downloads a backup that restores everything into a new account', async ({ app, context, browser }) => {
  await push(context, month().slice(0, 20));
  await app.goto('/settings');
  await expect(app.getByText(/Everything is saved to your account/)).toBeVisible();
  const [download] = await Promise.all([
    app.waitForEvent('download'),
    app.getByRole('button', { name: 'Download backup' }).click(),
  ]);
  const file = JSON.parse(readFileSync(await download.path(), 'utf8'));
  expect(Object.keys(file.entries)).toHaveLength(13);
  const [sheet] = await Promise.all([
    app.waitForEvent('download'),
    app.getByRole('button', { name: 'Download spreadsheet' }).click(),
  ]);
  expect(readFileSync(await sheet.path(), 'utf8')).toContain('Everything');

  const { createAccount } = await import('./helpers');
  const fresh = await browser.newContext({ baseURL: 'http://localhost:3210' });
  await createAccount(fresh);
  const page = await fresh.newPage();
  await page.goto('/setup');
  await page.getByRole('link', { name: 'restore a backup' }).click();
  await page
    .getByLabel('File to import')
    .setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) });
  await expect(page.getByText('It also has a plan')).toBeVisible();
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Your plan' })).toBeVisible();
  await saved(page);
  const strip = (rows: Awaited<ReturnType<typeof pull>>) =>
    rows.map(({ entity, key, data }) => JSON.stringify([entity, key, data])).sort();
  expect(strip(await pull(fresh))).toEqual(strip(await pull(context)));
  await fresh.close();
});

test('changes the plan and the theme in settings', async ({ app }) => {
  await app.goto('/settings');
  await app.getByLabel('Pace').selectOption({ label: 'Gentle, about 0.3 kg a week' });
  await app.getByRole('button', { name: 'Save plan' }).click();
  await expect(app.getByText(/Plan saved. Your target is 2,\d{3} kcal/)).toBeVisible();
  await app.getByRole('button', { name: 'Dark' }).click();
  await app.reload();
  await expect(app.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(app.getByLabel('Pace')).toHaveValue('0.3');
  await expect(app.locator('body')).toHaveCSS('background-color', 'rgb(15, 22, 18)');
});

test('says so when a page does not exist', async ({ page }) => {
  const response = await page.goto('/nowhere');
  expect(response?.status()).toBe(404);
  await expect(page.getByRole('heading', { name: 'There is no page here' })).toBeVisible();
  expect(plan.kcal).toBe(1940);
});
