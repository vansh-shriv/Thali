import { createAccount, expect, googleUser, newEmail, plan, push, signIn, test, TODAY } from './helpers';

const gmail = () => newEmail().replace('example.com', 'gmail.com');
const continueWithGoogle = { name: 'Continue with Google' };

test('someone new continues with Google, and comes back to the same plan', async ({ page, context }) => {
  const email = gmail();
  await googleUser(context, email);
  await page.goto('/');
  await page.getByRole('link', { name: 'Create an account' }).first().click();
  await page.getByRole('button', continueWithGoogle).click();
  await expect(page.getByRole('heading', { name: 'Set up your plan' })).toBeVisible();
  await push(context, [{ entity: 'profile', key: 'me', patch: plan }]);

  await page.goto('/settings');
  await expect(page.getByText(`Signed in as ${email} with Google.`)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Change password' })).toBeHidden();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL('/');

  await page.getByRole('link', { name: 'Sign in' }).click();
  await page.getByRole('button', continueWithGoogle).click();
  await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();
  // Going back must not start the sign-in again
  await page.goBack();
  await expect(page).not.toHaveURL(/welcome/);
});

test('joins an account that had a password, and says that the password has stopped working', async ({
  page,
  context,
}) => {
  const email = gmail();
  await createAccount(context, email);
  await push(context, [
    { entity: 'profile', key: 'me', patch: plan },
    { entity: 'day', key: TODAY, patch: { weight: 87.3 } },
  ]);
  await context.clearCookies();
  // Accounts younger than this count as new
  await page.waitForTimeout(5_500);

  await googleUser(context, email);
  await page.goto('/sign-in');
  await page.getByRole('button', continueWithGoogle).click();
  await expect(page.getByRole('heading', { name: 'You now sign in with Google' })).toBeVisible();
  await page.getByRole('button', { name: 'Open Thali' }).click();
  await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();
  await page.goto('/progress');
  await expect(page.getByText('87.3').first()).toBeVisible();
  expect((await signIn(context, email)).status()).toBe(401);
});

test('explains what went wrong, and lets people try again', async ({ page, context }) => {
  await googleUser(context, null);
  await page.goto('/sign-in');
  await page.getByRole('button', continueWithGoogle).click();
  await expect(page.getByText('You did not finish signing in with Google.')).toBeVisible();
  await expect(page.getByRole('button', continueWithGoogle)).toBeEnabled();

  // Google does not run this mailbox, so it cannot vouch for who owns the account today
  const email = await createAccount(context);
  await context.clearCookies();
  await googleUser(context, email);
  await page.getByRole('button', continueWithGoogle).click();
  await expect(page.getByText('There is already an account with this email.')).toBeVisible();
  expect((await signIn(context, email)).status()).toBe(200);
});

test('someone who joined with Google and types a password is pointed to the button', async ({ page, context }) => {
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill(gmail());
  await page.getByLabel('Password', { exact: true }).fill('something they made up');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('If you joined with Google, use the button above.')).toBeVisible();
  await googleUser(context, gmail());
  await page.getByRole('button', continueWithGoogle).click();
  await expect(page.getByRole('heading', { name: 'Set up your plan' })).toBeVisible();
});

test('deletes an account that has no password', async ({ page, context }) => {
  await googleUser(context, gmail());
  await page.goto('/sign-in');
  await page.getByRole('button', continueWithGoogle).click();
  await expect(page.getByRole('heading', { name: 'Set up your plan' })).toBeVisible();
  await push(context, [{ entity: 'profile', key: 'me', patch: plan }]);
  await page.goto('/settings');
  await expect(page.getByText('with Google.')).toBeVisible();
  await page.getByRole('button', { name: 'Delete account' }).click();
  const confirm = page.getByLabel('Type delete to confirm');
  const remove = page.getByRole('button', { name: 'Delete my account and data' });
  await confirm.fill('yes');
  await remove.click();
  await expect(page.getByText('Type the word delete to confirm.')).toBeVisible();

  // More than a day after signing in, the server asks for proof first
  await page.route('**/api/auth/delete-user', (route) =>
    route.fulfill({ status: 400, json: { code: 'SESSION_EXPIRED', message: 'Session expired' } }),
  );
  await confirm.fill('Delete');
  await remove.click();
  await expect(page.getByText('You signed in more than a day ago.')).toBeVisible();
  await page.unroute('**/api/auth/delete-user');
  // It starts and ends on the same page, so the address alone does not say that Google has answered
  await Promise.all([page.waitForURL(/\/welcome/), page.getByRole('button', continueWithGoogle).click()]);
  await expect(page).toHaveURL('/settings');

  await expect(page.getByText('with Google.')).toBeVisible();
  await page.getByRole('button', { name: 'Delete account' }).click();
  await confirm.fill('delete');
  await remove.click();
  await expect(page).toHaveURL(/\/\?deleted=1$/);
});

test('on a shared browser, a Google sign-in never shows the last person’s log', async ({ app, context }) => {
  await push(context, [{ entity: 'day', key: TODAY, patch: { weight: 91.7 } }]);
  await app.goto('/progress');
  await expect(app.getByText('91.7').first()).toBeVisible();
  // Their session ends without signing out, so a copy of their log is still on the device
  await context.clearCookies();
  await googleUser(context, gmail());
  const seen: string[] = [];
  app.on('framenavigated', (frame) => seen.push(new URL(frame.url()).pathname));
  await app.goto('/sign-in');
  await app.getByRole('button', continueWithGoogle).click();
  await expect(app.getByRole('heading', { name: 'Set up your plan' })).toBeVisible();
  await expect(app.getByText('91.7')).toHaveCount(0);
  expect(seen).toContain('/welcome');
});
