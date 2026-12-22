import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { ZXING_WASM_SHA256 } from 'barcode-detector/ponyfill';
import { describe, expect, it } from 'vitest';
import { isBarcode, readProduct } from '@/core/barcode';
import { recordSchemas } from '@/core/records';

const CODE = '8901491101837';
/** A product in the format Open Food Facts has used since API 3.5 */
const current = (nutrients: object, more: object = {}, set: object = {}) => ({
  product: { product_name: 'Chips', nutrition: { aggregated_set: { per: '100g', nutrients, ...set } }, ...more },
});
const g = (value: number) => ({ value, unit: 'g' });
const label = { 'energy-kcal': { value: 500, unit: 'kcal' }, proteins: g(6), carbohydrates: g(50), fat: g(30) };

describe('check digits', () => {
  it('accepts the lengths printed on packets', () => {
    for (const code of [CODE, '4006381333931', '96385074', '036000291452', '10012345678902'])
      expect(isBarcode(code), code).toBe(true);
  });
  it('refuses a wrong digit, a wrong length and anything else', () => {
    for (const code of ['8901491101838', '890149110183', '', 'abc', '89014911018371', '8901491101837 '])
      expect(isBarcode(code), code).toBe(false);
  });
});

describe('products from Open Food Facts', () => {
  it('reads the current format and works out one serving', () => {
    const food = readProduct(
      current(
        {
          ...label,
          sodium: { value: 700, unit: 'mg' },
          iron: { value: 0.002, unit: 'g' },
          'vitamin-b12': { value: 2, unit: 'µg' },
        },
        { brands: ['Lays'], serving_quantity: '30' },
      ),
      CODE,
    )!;
    expect(food).toMatchObject({ name: 'Lays Chips', unit: '30 g serving', grams: 30, barcode: CODE });
    expect(food.per).toMatchObject({ kcal: 150, protein: 1.8, carbs: 15, fat: 9, sodium: 210, iron: 0.6, b12: 0.6 });
  });

  it('reads the older format', () => {
    const nutriments = { 'energy-kcal_100g': 61, proteins_100g: 3.1, sodium_100g: 0.044, calcium_100g: 0.12 };
    const food = readProduct(
      {
        product: {
          product_name: 'Milk',
          brands: 'Amul, GCMMF',
          nutriments,
          serving_quantity: 200,
          serving_quantity_unit: 'ml',
        },
      },
      CODE,
    )!;
    expect(food).toMatchObject({ name: 'Amul Milk', unit: '200 ml serving' });
    expect(food.per).toMatchObject({ kcal: 122, protein: 6.2, sodium: 88, calcium: 240 });
  });

  it('works out calories from kilojoules, or from protein, carbs and fat', () => {
    const rest = { proteins: label.proteins, carbohydrates: label.carbohydrates, fat: label.fat };
    expect(readProduct(current({ ...rest, 'energy-kj': { value: 2092, unit: 'kJ' } }), CODE)!.per.kcal).toBe(500);
    expect(readProduct(current(rest), CODE)!.per.kcal).toBe(494);
    expect(readProduct(current({ proteins: g(6) }), CODE)).toBeNull();
  });

  it('prefers added sugar to total sugar', () => {
    expect(readProduct(current({ ...label, sugars: g(20) }), CODE)!.per.sugar).toBe(20);
    expect(readProduct(current({ ...label, sugars: g(20), 'added-sugars': g(5) }), CODE)!.per.sugar).toBe(5);
  });

  it('gives nothing for a product without a name or a possible label', () => {
    for (const body of [null, [], 'text', {}, { product: null }, { product: { product_name: ' ' } }, current({})])
      expect(readProduct(body, CODE)).toBeNull();
    expect(readProduct(current({ ...label, 'energy-kcal': { value: 2100, unit: 'kcal' } }), CODE)).toBeNull();
  });

  it('only returns foods the database accepts', () => {
    const odd = current(
      { ...label, sodium: g(-3), iron: { value: 'lots', unit: 'mg' }, calcium: { value: 5, unit: 'IU' } },
      { product_name: 'x'.repeat(400), serving_quantity: 99999 },
    );
    const food = readProduct(odd, CODE)!;
    expect(food.per).toMatchObject({ sodium: 0, iron: 0, calcium: 0 });
    expect(recordSchemas.food.safeParse({ ...food, createdAt: 1 }).success).toBe(true);
  });
});

it('serves the reader file that belongs to the installed library', () => {
  // After updating barcode-detector: cp node_modules/zxing-wasm/dist/reader/zxing_reader.wasm public/
  const served = createHash('sha256').update(readFileSync('public/zxing_reader.wasm')).digest('hex');
  expect(served).toBe(ZXING_WASM_SHA256);
});
