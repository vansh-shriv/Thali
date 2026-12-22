import { expect, test } from './helpers';

const open = async (app: import('@playwright/test').Page) => {
  await app.getByRole('button', { name: 'Add to evening' }).click();
  await app.getByRole('button', { name: 'Barcode' }).click();
};

test('looks up a typed barcode, saves the food and knows it next time', async ({ app }) => {
  await open(app);
  await expect(app.getByText('No camera was found.')).toBeVisible();
  await app.getByLabel('Barcode digits').fill('8901491101830');
  await app.getByRole('button', { name: 'Look up' }).click();
  await expect(app.getByText('That is not a complete barcode.')).toBeVisible();
  await app.getByLabel('Barcode digits').fill('8901491101837');
  await app.getByRole('button', { name: 'Look up' }).click();

  const sheet = app.getByRole('dialog', { name: 'Test Brand Classic Salted Chips' });
  await expect(sheet).toContainText('× 30 g serving');
  await expect(sheet).toContainText('161 kcal');
  await expect(sheet).toContainText('171 mg');
  await sheet.getByRole('button', { name: 'Add to evening' }).click();
  await app.getByRole('button', { name: 'Barcode' }).click();
  await app.getByLabel('Barcode digits').fill('8901491101837');
  await app.getByRole('button', { name: 'Look up' }).click();
  await expect(app.getByRole('button', { name: 'Delete this food' })).toBeVisible();
});

test('offers the label form when a packet is unknown', async ({ app }) => {
  await open(app);
  for (const code of ['8901063010031', '4006381333931']) {
    await app.getByLabel('Barcode digits').fill(code);
    await app.getByRole('button', { name: 'Look up' }).click();
    await expect(app.getByText('This packet is not in the database')).toBeVisible();
  }
  await app.getByRole('button', { name: 'Add it from the label' }).click();
  await expect(app.getByLabel('Calories, kcal')).toBeVisible();
});
