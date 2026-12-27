# Thali

A weight loss tracker for Indian vegetarian food. It turns your height, weight and goal into a daily calorie and protein plan, counts food in roti and katoris, tells you what to eat next, and corrects the plan every week from your own scale.

It runs in the browser on a phone or a computer, installs like an app, and keeps working without a connection.

![Thali on a computer and a phone](docs/screenshot.png)

## Run it on your computer

You need [Node.js](https://nodejs.org) 22.12 or newer. Nothing else: no database, no keys.

```bash
npm install
npm run dev
```

Open http://localhost:3000 and create an account. Your data is saved in the `.data` folder.

## Put it online

[docs/DEPLOY.md](docs/DEPLOY.md) has the steps for Vercel with a free Neon database, and for your own server with Docker.

## What is in it

- **Today**: calories left, protein, fibre, carbs and fat on one plate, the next thing to do, five meals, water, steps, sleep and ten nutrients.
- **Adding food**: 238 Indian foods in everyday portions, saved meals, "repeat yesterday", packet barcodes, your own foods, and photo or text estimates (needs a free Groq key or a Claude API key).
- **Coach**: answers questions with your own numbers in mind. Type them, say them, or send a photo of a plate, a menu or a packet (needs the same key).
- **Eat**: a week of vegetarian meals that fit your calories, each of which you can swap.
- **Move**: activities and two full-body workouts that remember your weights. Half of what you burn is added back.
- **Progress**: a trend line that ignores daily noise, a forecast with a range, and a weekly check-in that adjusts your target.
- **Progress photos**: front, back and both sides, on your own. The camera finds you, draws a line around you and says what to do until your upper body is in the picture. A timer or "Auto" takes the photo, a voice says when to turn, and all photos are lined up by themselves. Photos from the gallery and a video of you turning work too. Compare two days with a slider, or play them all as a film and save it as a video. They stay on the device and are never uploaded.
- **Yours**: accounts with a password or Google, sync between devices, offline use, spreadsheet and backup downloads, import, light and dark, and account deletion.

## Commands

| Command                               | What it does                                                                                                                         |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `npm run dev`                         | Runs the app for development at http://localhost:3000                                                                                |
| `npm run build`, `npm start`          | Builds and runs the production version. It needs the settings in `.env.example`                                                      |
| `npm run lint`, `npm run format`      | Checks the code, or formats it                                                                                                       |
| `npm run typecheck`                   | Checks the types                                                                                                                     |
| `npm test`                            | Unit tests: calculations, sync, import, limits                                                                                       |
| `npm run test:e2e`                    | Browser tests against the production build, so run `npm run build` first. The first time, also run `npx playwright install chromium` |
| `npm run db:generate`                 | Writes a migration after you change `src/server/schema.ts`                                                                           |
| `npm run db:migrate`                  | Applies migrations to `DATABASE_URL`                                                                                                 |
| `npm run password -- you@example.com` | Sets a new password for an account                                                                                                   |

## Where things are

```
src/core/         Calculations, food list, meal ideas, validation. No React and no network.
src/client/       What runs in the browser: the store, sync, import, camera
src/server/       Database, accounts, sync, AI
src/components/   Screens and shared pieces
src/app/          Pages and API routes
drizzle/          Database migrations
tests/            unit/ and e2e/
```

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains how it fits together and why.

## About the numbers

Food values are approximate. They were put together by hand from typical Indian and USDA food-table figures, which is good enough for a diary and not for clinical use. Calorie needs come from the Mifflin-St Jeor formula at first, and from your own logged food and weight after about two weeks.

The app never sets a target below 1,500 kcal for men or 1,200 for women, refuses goals that are underweight, and is for adults only. It gives general guidance, not medical advice.

## Credits

- [Figtree](https://github.com/erikdkennedy/figtree) by Erik Kennedy, under the SIL Open Font License (`src/app/fonts/OFL.txt`)
- Packet data from [Open Food Facts](https://world.openfoodfacts.org), under the Open Database License
- Barcode reading by [ZXing-C++](https://github.com/zxing-cpp/zxing-cpp) (Apache 2.0) through [zxing-wasm](https://github.com/Sec-ant/zxing-wasm) (MIT)
