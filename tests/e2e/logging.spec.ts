import { expect, pull, push, saved, test, TODAY } from './helpers';
import { zeroNutrients } from '../../src/core/nutrition';

const roti = {
  date: '2026-12-22',
  meal: 'lunch',
  name: 'Roti, plain',
  unit: 'roti',
  grams: 40,
  qty: 3,
  per: { ...zeroNutrients(), kcal: 110, protein: 3.6 },
  foodId: 'roti',
  loggedAt: 1,
} as const;

test('adds, changes, removes and restores food', async ({ app, context }) => {
  await app.getByRole('button', { name: 'Add to lunch' }).click();
  const sheet = app.getByRole('dialog', { name: 'Add food' });
  await sheet.getByLabel('Search foods').fill('dal');
  await sheet.getByRole('button', { name: 'Add one Dal tadka' }).click();
  await expect(app.getByText('Dal tadka added to lunch')).toBeVisible();

  await sheet.getByRole('button', { name: /^Dal makhani/ }).click();
  const picked = app.getByRole('dialog', { name: 'Dal makhani' });
  await picked.getByRole('button', { name: 'More' }).click();
  await expect(picked.getByLabel('grams')).toHaveValue('225');
  await picked.getByLabel('grams').fill('300');
  await expect(picked.getByLabel('Number of katori')).toHaveValue('2');
  await picked.getByRole('button', { name: 'Add to lunch' }).click();
  await app.getByRole('dialog').getByRole('button', { name: 'Close' }).click();

  const lunch = app.getByRole('region', { name: 'Lunch' });
  await expect(lunch).toContainText('568 kcal');
  await expect(app.getByRole('img', { name: /1,372 calories left/ })).toBeVisible();

  await lunch.getByRole('button', { name: /^Dal makhani/ }).click();
  await app.getByLabel('Number of katori').fill('1');
  await app.getByRole('group', { name: 'Meal' }).getByRole('button', { name: 'Dinner' }).click();
  await app.getByRole('button', { name: 'Save' }).click();
  await expect(app.getByRole('region', { name: 'Dinner' })).toContainText('210 kcal');

  await lunch.getByRole('button', { name: /^Dal tadka/ }).click();
  await app.getByRole('button', { name: 'Remove' }).click();
  await expect(lunch).not.toContainText('Dal tadka');
  await app.getByRole('button', { name: 'Undo' }).click();
  await expect(lunch).toContainText('Dal tadka');

  await saved(app);
  await app.reload();
  await expect(lunch).toContainText('148 kcal');
  const entries = (await pull(context)).filter((r) => r.entity === 'entry' && r.data);
  expect(entries.map((e) => [e.data!.name, e.data!.meal, e.data!.qty]).sort()).toEqual([
    ['Dal makhani', 'dinner', 1],
    ['Dal tadka', 'lunch', 1],
  ]);
});

test('follows the suggestion for the next meal', async ({ app }) => {
  await expect(app.getByRole('heading', { name: /^Lunch: / })).toBeVisible();
  const first = await app.getByRole('heading', { name: /^Lunch: / }).textContent();
  await app.getByRole('button', { name: 'Something else' }).click();
  await expect(app.getByRole('heading', { name: /^Lunch: / })).not.toHaveText(first!);
  await app.getByRole('button', { name: 'I ate this' }).click();
  await expect(app.getByRole('heading', { name: /^Evening: / })).toBeVisible();
  await app.getByRole('button', { name: 'Undo' }).click();
  await expect(app.getByRole('heading', { name: /^Lunch: / })).toBeVisible();
});

test('repeats yesterday and moves between days', async ({ app, context }) => {
  await push(context, [{ entity: 'entry', key: 'entry-0001', patch: roti }]);
  await app.reload();
  await app.getByRole('button', { name: 'Repeat yesterday' }).click();
  await expect(app.getByRole('region', { name: 'Lunch' })).toContainText('3 roti');
  await app.getByRole('button', { name: 'Previous day' }).click();
  await expect(app.getByRole('heading', { name: 'Yesterday' })).toBeVisible();
  await expect(app.getByRole('region', { name: 'Lunch' })).toContainText('330 kcal');
  await expect(app.getByRole('button', { name: 'Next day' })).toBeEnabled();
  await app.getByLabel('Pick a day').fill('2026-12-01');
  await expect(app.getByRole('heading', { name: 'Nothing logged for this day' })).toBeVisible();
});

test('saves a meal and adds it again in one tap', async ({ app }) => {
  await app.getByRole('button', { name: 'I ate this' }).click();
  await app.getByRole('button', { name: 'Add to lunch' }).click();
  await app.getByRole('button', { name: 'Save today’s lunch as a meal' }).click();
  await app.getByLabel('Name this meal').fill('Mess lunch');
  await app.getByRole('button', { name: 'Save meal' }).click();
  await app.getByRole('group', { name: 'Meal' }).getByRole('button', { name: 'Dinner' }).click();
  await app.getByRole('button', { name: 'Add Mess lunch' }).click();
  await app.getByRole('button', { name: 'Close' }).click();
  const total = async (meal: string) =>
    (await app.getByRole('region', { name: meal }).textContent())!.match(/[\d,]+ kcal/)![0];
  expect(await total('Dinner')).toBe(await total('Lunch'));
});

test('creates a food from its label, finds it and deletes it', async ({ app }) => {
  await app.getByRole('button', { name: 'Add to evening' }).click();
  await app.getByRole('button', { name: 'New food' }).click();
  await app.getByRole('button', { name: 'Save and add to evening' }).click();
  await expect(app.getByText('Give the food a name.')).toBeVisible();
  await app.getByLabel('Name', { exact: true }).fill('<i>Mess kheer</i>');
  await app.getByLabel('Calories, kcal').fill('220');
  await app.getByLabel('Protein, g').fill('5,5');
  await app.getByRole('button', { name: 'Save and add to evening' }).click();
  await app.getByLabel('Search foods').fill('kheer');
  const sheet = app.getByRole('dialog');
  await sheet.getByRole('button', { name: /^<i>Mess kheer<\/i>.*5.5 g protein/ }).click();
  await sheet.getByRole('button', { name: 'Delete this food' }).click();
  await expect(sheet.getByRole('button', { name: /^<i>Mess kheer/ })).toHaveCount(0);
  // Deleting a food leaves what was already logged alone, and it does not come back as a suggestion
  await sheet.getByLabel('Search foods').fill('');
  await expect(sheet.getByRole('button', { name: /^Roti, plain/ })).toBeVisible();
  await expect(sheet.getByRole('button', { name: /^<i>Mess kheer/ })).toHaveCount(0);
  await app.getByRole('button', { name: 'Close' }).click();
  await expect(app.getByRole('region', { name: 'Evening' })).toContainText('220 kcal');
});

test('counts water, steps and sleep', async ({ app, context }) => {
  const glass = app.getByRole('button', { name: /add a glass/ });
  for (let i = 0; i < 5; i++) await glass.click();
  await app.getByRole('button', { name: 'Remove a glass' }).click();
  await expect(glass).toContainText('1 L');
  await app.getByRole('button', { name: /^Steps/ }).click();
  await app.getByLabel('Steps for the day').fill('8200');
  await app.keyboard.press('Enter');
  await app.getByRole('button', { name: /^Sleep/ }).click();
  await app.getByLabel('Hours slept').fill('30');
  await app.getByRole('button', { name: 'Save' }).click();
  await expect(app.getByText('Enter a number from 0 to 24.')).toBeVisible();
  await app.getByLabel('Hours slept').fill('7.5');
  await app.getByRole('button', { name: 'Save' }).click();
  await expect(app.getByRole('button', { name: /^Sleep/ })).toContainText('7.5 h');
  await saved(app);
  expect((await pull(context)).find((r) => r.key === TODAY)?.data).toMatchObject({ water: 4, steps: 8200, sleep: 7.5 });
});

test('opens the right panel from a home screen shortcut', async ({ app }) => {
  await app.goto('/today?add=food');
  await expect(app.getByRole('dialog', { name: 'Add food' })).toBeVisible();
  await expect(app).toHaveURL('/today');
  await app.keyboard.press('Escape');
  await expect(app.getByRole('dialog')).toHaveCount(0);
});
