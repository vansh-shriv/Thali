/** Loaded into the server under test, so that what it sends to Google's token service goes to fake-services.mjs instead */
const real = globalThis.fetch;
globalThis.fetch = (input, init) =>
  String(input?.url ?? input) === 'https://oauth2.googleapis.com/token'
    ? real(`${process.env.FAKE_SERVICES}/google/token`, init)
    : real(input, init);
