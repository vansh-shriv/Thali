import { createAccount, emailedLink, expect, newEmail, PASSWORD, plan, pull, push, signIn, test } from './helpers';

test('someone new signs up, answers the questions and gets a plan', async ({ page, context }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Paneer' }).click();
  await expect(page.getByRole('img', { name: /calories left/ })).toHaveAccessibleName(/1,484 calories left/);
  await page.getByRole('link', { name: 'Create an account' }).first().click();

  await page.getByLabel('Email').fill('not an email');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'email address' })).toBeVisible();
  await page.getByLabel('Email').fill(newEmail());
  await page.getByLabel('Password', { exact: true }).fill('short');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText('Use at least 10 characters for the password.')).toBeVisible();
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();

  await expect(page.getByRole('heading', { name: 'Set up your plan' })).toBeVisible();
  await page.getByLabel('Birth year').fill('1996');
  await page.getByLabel('Height, ft').fill('5');
  await page.getByLabel('inches').fill('10');
  await page.getByLabel('Weight today, kg').fill('88,4');
  await page.getByLabel('Goal weight from, kg').fill('50');
  await page.getByLabel('to, kg', { exact: true }).fill('74');
  await expect(page.getByText('a goal below 59 kg is underweight')).toBeVisible();
  await page.getByLabel('Goal weight from, kg').fill('70');
  await expect(page.getByText(/1,9\d0 kcal a day/)).toBeVisible();
  await page.getByRole('button', { name: 'Start my plan' }).click();

  await expect(page).toHaveURL('/today');
  await expect(page.getByRole('img', { name: /calories left/ })).toBeVisible();
  await expect(async () => {
    const rows = await pull(context);
    expect(rows.find((r) => r.entity === 'profile')?.data).toMatchObject({
      startWeight: 88.4,
      goalLow: 70,
      eggs: false,
    });
    expect(rows.find((r) => r.entity === 'day')?.data).toMatchObject({ weight: 88.4 });
  }).toPass();
});

test('signing in before there is an account leads to creating one', async ({ page }) => {
  const email = newEmail();
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  const answer = page.getByRole('alert').filter({ hasText: 'do not match an account' });
  await answer.getByRole('link', { name: 'create an account' }).click();

  await expect(page).toHaveURL('/sign-up');
  // The page before this one is kept, hidden, so that going back is instant
  await expect(page.getByLabel('Email').filter({ visible: true })).toHaveValue(email);
  await page.getByLabel('Password', { exact: true }).filter({ visible: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Set up your plan' })).toBeVisible();
});

test('refuses to plan for a minor', async ({ page, context }) => {
  await createAccount(context);
  await page.goto('/setup');
  await page.getByLabel('Birth year').fill(String(new Date().getFullYear() - 15));
  await page.getByRole('button', { name: 'cm' }).click();
  await page.getByLabel('Height, cm').fill('170');
  await page.getByLabel('Weight today, kg').fill('80');
  await page.getByLabel('Goal weight from, kg').fill('60');
  await page.getByLabel('to, kg', { exact: true }).fill('65');
  await expect(page.getByText('Under 18, weight loss should be guided by a doctor.')).toBeVisible();
  await page.getByRole('button', { name: 'Start my plan' }).click();
  await expect(page).toHaveURL('/setup');
});

test('signs out, clears the device, and signs back in', async ({ app, email }) => {
  await app.getByRole('link', { name: 'Settings' }).filter({ visible: true }).first().click();
  await expect(app.getByText(email)).toBeVisible();
  await app.getByRole('button', { name: 'Sign out' }).click();
  await expect(app).toHaveURL('/');
  expect(
    await app.evaluate(async () => (await indexedDB.databases()).filter((d) => d.name?.startsWith('thali-')).length),
  ).toBe(0);

  await app.goto('/progress');
  await expect(app).toHaveURL('/sign-in');
  await app.getByLabel('Email').fill(email);
  await app.getByLabel('Password', { exact: true }).fill('wrong password here');
  await app.getByRole('button', { name: 'Sign in' }).click();
  await expect(app.getByText('That email and password do not match an account.')).toBeVisible();
  await app.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await app.getByRole('button', { name: 'Sign in' }).click();
  await expect(app.getByRole('heading', { name: 'Today' })).toBeVisible();
});

test('changes the password and ends other sessions', async ({ app, email, browser }) => {
  const other = await browser.newContext({ baseURL: 'http://localhost:3210' });
  await signIn(other, email);
  await app.goto('/settings');
  await app.getByRole('button', { name: 'Change password' }).click();
  await app.getByLabel('Current password').fill(PASSWORD);
  await app.getByLabel('New password').fill('a different long one');
  await app
    .locator('form')
    .filter({ hasText: 'New password' })
    .getByRole('button', { name: 'Change password' })
    .click();
  await expect(app.getByText('Password changed.')).toBeVisible();
  expect(
    (
      await other.request.post('/api/sync', {
        data: { cursor: 0, mutations: [] },
        headers: { origin: 'http://localhost:3210' },
      })
    ).status(),
  ).toBe(401);
  expect((await signIn(other, email)).status()).toBe(401);
  expect((await signIn(other, email, 'a different long one')).status()).toBe(200);
  await other.close();
});

test('resets a forgotten password by email', async ({ page, context, email, browser }) => {
  const elsewhere = await browser.newContext({ baseURL: 'http://localhost:3210' });
  await signIn(elsewhere, email);
  await context.clearCookies();
  await page.goto('/sign-in');
  await page.getByRole('link', { name: 'Forgot your password?' }).click();
  await expect(page.getByRole('heading', { name: 'Reset your password' })).toBeVisible();
  // Next keeps the page just left in the document, hidden, so there are two email boxes
  await page.getByLabel('Email').filter({ visible: true }).fill(email);
  await page.getByRole('button', { name: 'Send me a link' }).click();
  await expect(page.getByText('a link is on its way')).toBeVisible();

  const link = await emailedLink(context, email, 'Reset your Thali password');
  await page.goto(link);
  await page.getByLabel('New password', { exact: true }).fill('short');
  await page.getByRole('button', { name: 'Save new password' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'at least 10' })).toBeVisible();
  await page.getByLabel('New password', { exact: true }).fill('brand new password');
  await page.getByRole('button', { name: 'Save new password' }).click();
  await expect(page.getByText('Your password is changed, and every device has been signed out.')).toBeVisible();

  expect((await signIn(context, email)).status()).toBe(401);
  expect((await signIn(context, email, 'brand new password')).status()).toBe(200);
  const old = await elsewhere.request.post('/api/sync', {
    data: { cursor: 0, mutations: [] },
    headers: { origin: 'http://localhost:3210' },
  });
  expect(old.status()).toBe(401);
  await elsewhere.close();

  // The link works once
  await context.clearCookies();
  await page.goto(link);
  await expect(page.getByText('This link has expired or was already used.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ask for a new link' })).toBeVisible();
});

test('does not say whether an account exists', async ({ page, context }) => {
  const nobody = newEmail();
  await page.goto('/forgot-password');
  await page.getByLabel('Email').fill(nobody);
  await page.getByRole('button', { name: 'Send me a link' }).click();
  await expect(page.getByText('a link is on its way')).toBeVisible();
  expect(await (await context.request.get(`http://localhost:3211/inbox/${nobody}`)).json()).toEqual([]);
});

test('confirms an email address from the link', async ({ page, context, email }) => {
  await page.goto(await emailedLink(context, email, 'Confirm your email for Thali'));
  await expect(page).toHaveURL(/\/(today|setup)$/);
  const session = await (await context.request.get('/api/auth/get-session')).json();
  expect(session.user).toMatchObject({ email, emailVerified: true });
});

test('does not pretend to sign out without a connection', async ({ app, context }) => {
  await app.goto('/settings');
  await expect(app.getByText(/Everything is saved to your account/)).toBeVisible();
  await context.setOffline(true);
  await app.getByRole('button', { name: 'Sign out' }).click();
  await expect(app.getByText('You seem to be offline.')).toBeVisible();
  await expect(app).toHaveURL('/settings');
  await context.setOffline(false);
  await app.getByRole('button', { name: 'Sign out' }).click();
  await expect(app).toHaveURL('/');
});

test('deletes the account only with the right password', async ({ app, email, context }) => {
  await app.goto('/settings');
  await app.getByRole('button', { name: 'Delete account' }).click();
  await app.getByLabel('Your password').fill('not my password');
  await app.getByRole('button', { name: 'Delete my account and data' }).click();
  await expect(app.getByText('That password is not right.')).toBeVisible();
  await app.getByLabel('Your password').fill(PASSWORD);
  await app.getByRole('button', { name: 'Delete my account and data' }).click();
  await expect(app).toHaveURL(/\/\?deleted=1$/);
  expect((await signIn(context, email)).status()).toBe(401);
});

test('an ended session keeps unsent entries and offers to sign in again', async ({ app, context, email }) => {
  await context.clearCookies();
  await app.getByRole('button', { name: 'Add to lunch' }).click();
  await app.getByRole('button', { name: 'Add one Curd, toned milk' }).click();
  await app.getByRole('button', { name: 'Close' }).click();
  await expect(app.getByText('1 change on this device will be saved once you')).toBeVisible();
  await app.getByRole('link', { name: 'sign in again' }).click();
  await app.getByLabel('Email').fill(email);
  await app.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await app.getByRole('button', { name: 'Sign in' }).click();
  await expect(app.getByRole('button', { name: /Curd, toned milk/ })).toBeVisible();
  await expect(async () => expect((await pull(context)).filter((r) => r.entity === 'entry')).toHaveLength(1)).toPass();
});

test('switching accounts on one browser never shows the other person’s log', async ({ app, context }) => {
  await push(context, [{ entity: 'day', key: '2026-12-23', patch: { weight: 81.1 } }]);
  await context.clearCookies();
  await createAccount(context);
  await push(context, [{ entity: 'profile', key: 'me', patch: { ...plan, kcal: 2500 } }]);
  await app.goto('/today');
  await expect(app.getByRole('img', { name: /2,500 calories left/ })).toBeVisible();
  await app.goto('/progress');
  await expect(app.getByText('Your trend starts after a few weigh-ins.')).toBeVisible();
  await expect(app.getByText('All weigh-ins')).toHaveCount(0);
});
