# How Thali is built

Next.js 16 with React 19 and TypeScript, Tailwind 4, Postgres through Drizzle, and Better Auth for accounts. One web app and one database; there are no other services to run.

## The idea behind it

People log food in a mess, on a train, or in a kitchen with poor signal, and look at the result later on a computer. So every tap has to work at once, with or without a network, and two devices have to agree afterwards. Most of the design follows from that.

```mermaid
flowchart LR
  screens[Screens] <--> store[Store in memory]
  store <--> idb[(IndexedDB: records and queued changes)]
  store <-->|POST /api/sync| server[Server]
  server <--> pg[(Postgres)]
```

- **Pages are the same static files for everybody.** They hold no personal data, so they open from a cache and offline. `public/sw.js` keeps copies.
- **Screens read and write the `Store`** (`src/client/store.ts`) and never wait for the network. An edit is applied on screen, then saved to IndexedDB with a queued change.
- **`sync()` delivers the queue** after an edit, once a minute while the app is open, and when the connection or the tab comes back.

## Sync

There is one endpoint. The browser sends the last revision number it has seen, called the cursor, and up to 200 changes. The server answers with every record that changed since.

- A change holds only the fields that were touched, or `null` to delete. A phone that sets water and a computer that sets steps on the same day therefore both win. If both set the same field, the later arrival wins.
- Every saved record gets the person's next revision number, under a lock on their `sync_state` row. Two devices take turns, and "everything after revision N" is never missing something.
- Sending the same change twice is harmless, so a lost answer is simply sent again.
- Deleted records stay in the database as markers, so that other devices hear about the deletion.
- If a cursor is ahead of the server, the database was restored from a backup. The browser then forgets its copy and starts again, keeping its unsent changes.
- A change that fails validation comes back as rejected, with the record as the server has it, and the screen returns to that.

The unit tests in `tests/unit/store.test.ts` and `sync-server.test.ts` cover these cases, and run against real Postgres when `TEST_DATABASE_URL` is set.

## Calculations

Everything in `src/core` is plain functions with no React and no network, shared by the browser and the server.

- `nutrition.ts`: calorie needs (Mifflin-St Jeor), the plan with its safety limits, and nutrient targets.
- `progress.ts`: the trend line, which moves a fifth of the way to each new day's weight, the weekly review, and the forecast.
- `coach.ts`: which single next step to show on Today.
- `ideas.ts`: the week of meals, and how roti and rice are scaled to fit a target.
- `records.ts`: what may be saved. The server checks every write with it, and the browser checks imported backups.

The limits that protect people are enforced on the server as well as in the forms: adults only, no underweight goals, and no target under 1,500 kcal for men or 1,200 for women.

## Security

- Every API route checks the session itself. `src/proxy.ts` only sends people to the right page and protects nothing.
- Requests that change something must come from the app's own address.
- Every query is filtered by the signed-in person's id, which is also part of the primary keys.
- Sessions are signed with a key that the server makes on its first start and keeps in the database, or with `BETTER_AUTH_SECRET` if that is set.
- Passwords are hashed by Better Auth (scrypt). Sign-in tries are limited per network address, and counted in the database so that limits hold across servers.
- "Continue with Google" is a plain redirect: no Google script runs in the app, and the name, picture and tokens that Google offers are not stored. A Google login joins an existing account with the same address only if Google runs that mailbox. If nobody ever confirmed the address, the account's password and sessions end first (`joinGoogle` in `src/server/auth.ts`), because whoever set that password may be a stranger who was waiting for the owner.
- A strict content security policy means no other site can run code in the page, receive data from it, or frame it.
- Text from AI models, Open Food Facts and imported files is validated and shown as text, never as HTML.
- Logs never contain what people send. Photos are shrunk in the browser, which removes their location, and are not stored.

## Progress photos

Photos of someone's body are the most private thing in the app, so there is no place for them on the server and no request that could carry them. Everything is in `src/client/body/` and works without a network:

- `library.ts` keeps one library per account in IndexedDB, apart from the log, because the log is erased on every sign-out. Signing out asks what to do with the photos. The backup is a plain ZIP with names like `2026-12-27 front upper.jpg`, written by `zip.ts`, which is of use without the app.
- `poses.ts` has the outlines as paths in a box of 90 by 160. A photo shows either all of that box or the window from the head to the thighs, which is enough and fits into a small room. When a photo of each kind meet in a film or a comparison, the whole one is cut to that window, so shoulders and hips are always in the same place.
- `finder.ts` sees where a body is. TensorFlow.js runs two small public models on the graphics card: MoveNet Lightning for the joints and MediaPipe Selfie Segmentation for the shape (`public/models`). `person.ts` makes sense of the answers without a browser: what someone has to do to get into the picture, the line around them, and where to put a photo so that shoulders and hips land on the outline. The distance between the two does not change when someone loses weight, so photos from any distance come out equally large. The library and the models are only loaded when someone opens their photos, and the service worker keeps them. Where they do not run, there is an outline to stand in and everything else works the same.
- `lining.ts` does this for photos from the gallery and the moments of a video. A picture in which nobody was found is lined up by hand.
- `session.ts` runs the countdown, the spoken instructions and the turns while nobody touches the phone. After the countdown it waits up to 20 seconds for someone who is not in the picture yet, and takes the photo anyway after that. `booth.ts` has the camera, the tilt of the phone and the sounds. A photo is saved the way the camera sees it, not mirrored, so both cameras of a phone give the same.
- `moments.ts` finds the photos in a video of someone who turns around, for browsers that give a page no camera. It compares about 90 tiny grey pictures of the video, tries every border between still and moving, and keeps the pauses that look most like four sides one after another. The person can correct each of them. This part is plain arithmetic, without a model, and takes a few seconds.
- `film.ts` draws the time-lapse on a canvas. It keeps only the next few photos open, waits for a late one rather than skipping it, and shows at most 110 days. A video is the same canvas, recorded while it plays.

Browsers can throw this storage away, and an iPhone does so after a week without a visit unless the app is on the home screen. The page therefore says where the photos are, asks for a backup every month, and tells iPhone users to install the app first. An installed iPhone app cannot download files, so there a backup or a video goes through the share sheet (`handOver` in `transfer.ts`).

## AI

Two routes use it, both optional. `/api/coach` streams an answer. What the coach knows about the person is read from the database, so nobody can change its limits from the browser.

A question can be typed, spoken, or come with a photo. `speech.ts` has Whisper, which Groq runs, turn a recording into words. A photo is described by a model that sees, and the coach gets the description. After either, the first line of the response says what was heard and seen. The page shows the words, and sends the description along with later questions in place of the photo. The server stores none of it.

`/api/estimate` turns a photo or a sentence into foods. Models name and count food well, but remember its nutrients badly, so `meal-reader.ts` gives the model Thali's food list and takes names and amounts back. The nutrients come from the list. Only foods that are not on it get values from the model, and those are forced into the range the database accepts.

`ai-service.ts` says what the app needs from a service. `groq.ts` and `claude.ts` provide it, and the key that is set decides which one is used. Claude reads a photo by itself. On Groq, a small model that can see says what is in the photo, and a larger one that cannot matches those words to the food list. In December 2026 this was tried on eight photos of Indian meals that nothing had been tuned on: it found 12 of 16 foods, and half of the meals came within the range that a person had estimated by eye. The usual error was a quarter, mostly too low. Written descriptions with amounts came out right 12 times out of 13, so the panel asks for a few words with the photo. When the larger model's allowance for the day is used up, a smaller one with an allowance of its own takes over.

## Look

Off-white and one deep green, with marigold only for the one thing to do next. The four katori colours always mean protein, fibre, carbs and fat. All colours are in `src/app/globals.css`, with a dark set. Figtree is served from the app itself.

The bottom bar becomes a sidebar at 52rem (`desk`). Inside a page, columns depend on the space available (`@container`) and not on the screen, because the sidebar takes some of it.

## Common changes

- **A food**: add a line to `src/core/foods.ts`. Never change an existing id, because logs refer to it.
- **A meal idea**: add it at the end of its list in `src/core/ideas.ts`, because saved swaps refer to positions.
- **A new field on a record**: add it to `types.ts`, `records.ts` (with a default, so that older data stays valid) and `src/server/schema.ts`, then run `npm run db:generate`.
- **Barcode reader**: after updating `barcode-detector`, copy its file again: `cp node_modules/zxing-wasm/dist/reader/zxing_reader.wasm public/`. A test fails if you forget.
- **Body finder**: a new model goes into `public/models/2`, with the address in `models.ts` and a new cache name in `public/sw.js`.
- **Next.js**: read the notes in `node_modules/next/dist/docs` first. Several things differ from older versions.

## Tests

`npm test` covers calculations, sync, import, limits, barcodes, the backup file for photos and what the body finder's answers mean. `npm run test:e2e` drives the production build in Chrome at phone and computer sizes: accounts, logging, sync between two devices, offline use, import and backup, the camera (with a recorded barcode), progress photos from the first shot to a saved video, the microphone (with beeps), accessibility in both themes, and layout from 320 to 1600 pixels. The body finder has a project of its own that runs last (`npx playwright test --project=finder --no-deps` runs only that). Groq, Open Food Facts and email are replaced by `tests/e2e/fake-services.mjs`.
