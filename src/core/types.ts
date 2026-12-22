/** Shared shapes. Everything in src/core is plain TypeScript with no browser, server or React code. */

export type Nutrients = {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fibre: number;
  /** Added sugar, not the sugar that is naturally in fruit or milk */
  sugar: number;
  satFat: number;
  sodium: number;
  iron: number;
  calcium: number;
  b12: number;
};
export type NutrientKey = keyof Nutrients;

export type NutrientInfo = { key: NutrientKey; label: string; unit: string; kind: 'budget' | 'minimum' | 'limit' };

export const NUTRIENTS: readonly NutrientInfo[] = [
  { key: 'kcal', label: 'Calories', unit: 'kcal', kind: 'budget' },
  { key: 'protein', label: 'Protein', unit: 'g', kind: 'minimum' },
  { key: 'carbs', label: 'Carbs', unit: 'g', kind: 'minimum' },
  { key: 'fat', label: 'Fat', unit: 'g', kind: 'minimum' },
  { key: 'fibre', label: 'Fibre', unit: 'g', kind: 'minimum' },
  { key: 'sugar', label: 'Added sugar', unit: 'g', kind: 'limit' },
  { key: 'satFat', label: 'Saturated fat', unit: 'g', kind: 'limit' },
  { key: 'sodium', label: 'Sodium', unit: 'mg', kind: 'limit' },
  { key: 'iron', label: 'Iron', unit: 'mg', kind: 'minimum' },
  { key: 'calcium', label: 'Calcium', unit: 'mg', kind: 'minimum' },
  { key: 'b12', label: 'Vitamin B12', unit: 'mcg', kind: 'minimum' },
];

export const MEALS = [
  { key: 'breakfast', label: 'Breakfast' },
  { key: 'midmorning', label: 'Mid-morning' },
  { key: 'lunch', label: 'Lunch' },
  { key: 'evening', label: 'Evening' },
  { key: 'dinner', label: 'Dinner' },
] as const;
export type MealKey = (typeof MEALS)[number]['key'];
export const mealLabel = (key: MealKey) => MEALS.find((m) => m.key === key)!.label;

/** A food you can add. `per` holds the values for one `unit`. */
export type Food = { id: string; name: string; unit: string; grams: number; per: Nutrients; words?: string };

/** Something counted towards a total: `qty` units of `per`. */
export type Portion = { per: Nutrients; qty: number };

/* ---- Records a person saves. Dates are local calendar days, written YYYY-MM-DD. ---- */

export type Profile = {
  birthMonth: number;
  birthYear: number;
  heightCm: number;
  sex: 'm' | 'f';
  goalLow: number;
  goalHigh: number;
  /** Multiplier on resting energy for a normal day, without logged exercise */
  activity: number;
  /** Planned loss in kg a week. 0 means maintain. */
  pace: number;
  eggs: boolean;
  startDate: string;
  startWeight: number;
  kcal: number;
  checkedOn: string | null;
  /** Meal swaps on the Eat page: "3lunch" -> idea number */
  swaps: Record<string, number>;
};

export type DayRecord = {
  water: number | null;
  steps: number | null;
  sleep: number | null;
  weight: number | null;
  waist: number | null;
};

export type EntryRecord = {
  date: string;
  meal: MealKey;
  name: string;
  unit: string;
  grams: number;
  qty: number;
  per: Nutrients;
  foodId: string | null;
  loggedAt: number;
};

export type RoutineKey = 'A' | 'B';
export type Lift = { kg: string; reps: string };

export type ActivityRecord = {
  date: string;
  name: string;
  minutes: number;
  kcal: number;
  strength: boolean;
  routine: RoutineKey | null;
  lifts: Record<string, Lift> | null;
  loggedAt: number;
};

export type FoodRecord = {
  name: string;
  unit: string;
  grams: number;
  per: Nutrients;
  barcode: string | null;
  createdAt: number;
};

export type MealItem = {
  name: string;
  unit: string;
  grams: number;
  qty: number;
  per: Nutrients;
  foodId: string | null;
};
export type MealRecord = { name: string; items: MealItem[]; createdAt: number };

export type Records = {
  profile: Profile;
  day: DayRecord;
  entry: EntryRecord;
  activity: ActivityRecord;
  food: FoodRecord;
  meal: MealRecord;
};
export type EntityName = keyof Records;

export type WithId<T> = T & { id: string };
export type Entry = WithId<EntryRecord>;
export type Activity = WithId<ActivityRecord>;

/** One calendar day, assembled from the records above */
export type DayLog = DayRecord & { date: string; entries: Entry[]; activities: Activity[] };
export type Log = Record<string, DayLog>;

export const emptyDay = (date: string): DayLog => ({
  date,
  water: null,
  steps: null,
  sleep: null,
  weight: null,
  waist: null,
  entries: [],
  activities: [],
});
