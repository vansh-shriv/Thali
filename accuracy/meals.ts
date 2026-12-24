/**
 * Meals and what they should come to, written down before any model was asked. The photos have no weighed truth: the
 * figure is a hand count of what is visible times standard portions, and the range is what a careful person could defend.
 * [file, must be found, low, expected, high kcal, protein g]
 */
export const PHOTOS: [string, RegExp[], number, number, number, number][] = [
  ['dosa', [/dosa/i, /sambar|sambhar/i, /chutney/i], 430, 550, 680, 12],
  ['idli13', [/idli|idly/i, /sambar|sambhar/i, /chutney/i], 880, 1160, 1400, 38],
  ['poha', [/poha/i], 220, 290, 400, 6],
  ['rajma', [/rajma|kidney/i, /rice|chawal/i], 430, 565, 700, 19],
  ['chole', [/chole|chana|chickpea/i, /bhatur|puri|poori/i], 620, 780, 950, 20],
  ['paratha', [/paratha|parantha/i, /curd|dahi|yog|raita/i, /pickle|achar|chutney/i], 370, 460, 600, 11],
  ['roti-dal', [/roti|chapati|phulka/i, /dal|daal|lentil/i, /bhindi|okra/i], 420, 525, 650, 17],
  ['north', [/naan|kulcha|paratha|roti/i, /raita/i, /curry|sabz|veg|dal|makhani|paneer|masala/i], 580, 750, 950, 23],
  ['pavbhaji', [/pav|bun|bread/i, /bhaji/i], 650, 820, 1000, 22],
  ['samosa', [/samosa/i, /chutney|sauce/i], 440, 545, 680, 9],
  ['khichdi', [/khich/i, /salad|cucumber|onion/i], 520, 745, 950, 22],
  ['dhokla', [/dhokla|khaman/i], 300, 400, 500, 16],
  ['gulab', [/gulab|jamun/i], 270, 330, 420, 4],
  ['dalchawal', [/dal|daal|lentil|kadhi/i, /rice|chawal/i, /curd|dahi|yog|raita/i], 500, 655, 820, 24],
  ['idli1', [/idli|idly/i, /sambar|sambhar/i, /chutney/i], 210, 290, 400, 8],
  ['vadapav', [/vada|bonda|pakor|bhaji|fritter/i, /pav|bread|bun/i], 300, 390, 500, 9],
];

/** Descriptions with clear amounts, from everyday Indian portions: [text, kcal, protein g] */
export const TEXTS: [string, number, number][] = [
  ['2 roti, 1 katori dal tadka, 1 katori aloo gobi, 1 katori rice', 678, 21.7],
  ['3 idli with 1 katori sambar and 2 tbsp coconut chutney', 365, 12.3],
  ['1 plate poha with peanuts and 1 cup chai with sugar', 340, 7.5],
  ['rajma chawal: 1 katori rajma and 200 g cooked rice', 438, 13.8],
  ['2 aloo paratha with 1 katori curd and a little pickle', 711, 18.2],
  ['1 katori paneer bhurji with 3 roti', 595, 25.8],
  ['1 samosa and 1 glass sweet lassi', 480, 10.5],
  ['2 boiled eggs, 2 slices brown bread with 1 tsp butter, 1 banana', 432, 20.9],
  ['1 scoop whey in 250 ml toned milk', 266, 32],
  ['mess dinner: 3 roti, 1 katori soya chunk curry, 1 katori jeera rice, salad', 775, 33.1],
  ['1 masala dosa, 1 katori sambar, 2 tbsp coconut chutney', 470, 12.2],
  ['1 plate chole bhature', 750, 19],
  ['subah 2 ande ki bhurji aur 2 roti, ek cup chai bina cheeni', 484, 22.7],
];
