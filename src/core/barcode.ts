import { zeroNutrients } from './nutrition';
import type { FoodRecord, NutrientKey } from './types';

/** Reads a product from Open Food Facts. It understands both their current format (API 3.5 and later) and the older one. */

/** Our nutrient -> their names for it, in order of preference */
const NAMES: Record<NutrientKey, string[]> = {
  kcal: ['energy-kcal'],
  protein: ['proteins'],
  carbs: ['carbohydrates'],
  fat: ['fat'],
  fibre: ['fiber'],
  // Many packets print only total sugar. For packaged food that is close to the added sugar.
  sugar: ['added-sugars', 'sugars'],
  satFat: ['saturated-fat'],
  sodium: ['sodium'],
  iron: ['iron'],
  calcium: ['calcium'],
  b12: ['vitamin-b12'],
};
const IN_GRAMS: Record<string, number> = { kg: 1000, g: 1, mg: 1e-3, µg: 1e-6, μg: 1e-6, mcg: 1e-6, ug: 1e-6 };
/** From grams to the unit we store */
const FROM_GRAMS: Partial<Record<NutrientKey, number>> = { sodium: 1e3, iron: 1e3, calcium: 1e3, b12: 1e6 };

type Bag = Record<string, unknown>;
const bag = (v: unknown): Bag => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Bag) : {});
const positive = (v: unknown) => {
  const n = typeof v === 'string' && v.trim() ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : null;
};

/** Amount per 100 g: grams for weights, kcal for energy */
function per100(product: Bag, name: string): number | null {
  const current = bag(bag(bag(bag(product.nutrition).aggregated_set).nutrients)[name]);
  const value = positive(current.value) ?? positive(current.value_computed);
  if (value !== null) {
    if (name.startsWith('energy')) return value;
    const unit = IN_GRAMS[String(current.unit ?? 'g').toLowerCase()];
    return unit === undefined ? null : value * unit;
  }
  return positive(bag(product.nutriments)[`${name}_100g`]);
}

export type ScannedFood = Omit<FoodRecord, 'createdAt'>;

export function readProduct(body: unknown, code: string): ScannedFood | null {
  const product = bag(bag(body).product);
  const name = [product.product_name, product.generic_name]
    .find((v): v is string => typeof v === 'string' && v.trim() !== '')
    ?.trim();
  if (!name) return null;

  const hundred = zeroNutrients();
  const found = new Set<NutrientKey>();
  for (const key of Object.keys(NAMES) as NutrientKey[]) {
    const value = NAMES[key].map((n) => per100(product, n)).find((v) => v !== null);
    if (value === undefined || value === null) continue;
    found.add(key);
    hundred[key] = value * (FROM_GRAMS[key] ?? 1);
  }
  if (!found.has('kcal')) {
    const kj = per100(product, 'energy-kj') ?? per100(product, 'energy');
    if (kj !== null) hundred.kcal = kj / 4.184;
    else if (found.has('protein') && found.has('carbs') && found.has('fat'))
      hundred.kcal = hundred.protein * 4 + hundred.carbs * 4 + hundred.fat * 9;
    else return null;
  }
  if (hundred.kcal > 950) return null;

  const servingSize = positive(product.serving_quantity);
  const grams = servingSize && servingSize >= 1 && servingSize <= 1000 ? Math.round(servingSize) : 100;
  const liquid =
    String(product.serving_quantity_unit ?? '').toLowerCase() === 'ml' ||
    bag(bag(product.nutrition).aggregated_set).per === '100ml';
  const per = zeroNutrients();
  for (const key of Object.keys(per) as NutrientKey[]) per[key] = +((hundred[key] * grams) / 100).toFixed(2);

  const brand = (Array.isArray(product.brands) ? product.brands[0] : String(product.brands ?? '').split(',')[0])
    ?.toString()
    .trim();
  const full = brand && !name.toLowerCase().includes(brand.toLowerCase()) ? `${brand} ${name}` : name;
  return {
    name: full.slice(0, 120),
    unit: `${grams} ${liquid ? 'ml' : 'g'}${grams === 100 ? '' : ' serving'}`,
    grams,
    per,
    barcode: code,
  };
}

/** True for the 8, 12, 13 and 14 digit codes on packets, including the check digit */
export function isBarcode(code: string) {
  if (!/^(\d{8}|\d{12,14})$/.test(code)) return false;
  const digits = [...code].map(Number);
  const check = digits.pop()!;
  const total = digits.reverse().reduce((t, d, i) => t + d * (i % 2 ? 1 : 3), 0);
  return (10 - (total % 10)) % 10 === check;
}
