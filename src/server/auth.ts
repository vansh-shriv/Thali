import 'server-only';
import { betterAuth, type GenericEndpointContext } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { after } from 'next/server';
import { getDb, type Db } from './db';
import { sendEmail } from './email';
import { env } from './env';
import * as schema from './schema';
import { ownSecret } from './secret';

export const MIN_PASSWORD = 10;
const DAY = 60 * 60 * 24;

function create(db: Db, secret: string) {
  return betterAuth({
    appName: 'Thali',
    baseURL: env.appUrl,
    secret,
    trustedOrigins: env.trustedOrigins,
    telemetry: { enabled: false },
    database: drizzleAdapter(db, { provider: 'pg', schema, transaction: true }),
    session: { expiresIn: 60 * DAY, updateAge: DAY },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: MIN_PASSWORD,
      maxPasswordLength: 128,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: ({ user, url }) =>
        sendEmail({
          to: user.email,
          subject: 'Reset your Thali password',
          text: `Open this link to choose a new password. It works for one hour.\n\n${url}\n\nIf you did not ask for this, ignore this email. Your password has not changed.`,
        }),
    },
    emailVerification: env.email
      ? {
          sendOnSignUp: true,
          sendVerificationEmail: ({ user, url }) =>
            sendEmail({
              to: user.email,
              subject: 'Confirm your email for Thali',
              text: `Open this link to confirm your email address. It works for one hour.\n\n${url}`,
            }),
        }
      : undefined,
    socialProviders: env.google
      ? {
          google: {
            ...env.google,
            // Shows whose account is about to be used, which matters on a shared computer
            prompt: 'select_account',
            disableIdTokenSignIn: true,
            // Google also sends a name and a picture. The app has no use for them, so they are not kept.
            mapProfileToUser: ({ email }) => ({ name: email.split('@')[0], image: undefined }),
          },
        }
      : undefined,
    account: {
      updateAccountOnSignIn: false,
      // An email address and a Google login with the same address are one account. `joinGoogle` is what makes that safe.
      accountLinking: { requireLocalEmailVerified: false },
    },
    databaseHooks: {
      account: {
        create: {
          before: async (account, ctx) => {
            if (account.providerId === 'google' && ctx) await joinGoogle(ctx, account.userId);
            // Tokens would let the app ask Google for more later. It never does, so it does not keep them.
            return {
              data: {
                ...account,
                accessToken: null,
                accessTokenExpiresAt: null,
                refreshToken: null,
                refreshTokenExpiresAt: null,
                idToken: null,
              },
            };
          },
        },
      },
    },
    onAPIError: { errorURL: `${env.appUrl}/sign-in?google=failed` },
    user: {
      deleteUser: { enabled: true },
      validateUserInfo: ({ user, source }) => {
        if (source.action === 'link-account' && !googleRunsMailbox(source.oauth?.profile))
          return {
            error: 'email_has_password',
            errorDescription: 'This email address already has an account with a password.',
          };
        if (source.action !== 'create-user') return;
        const allowed = env.allowedEmails;
        if (allowed.length && !allowed.includes(String(user.email).toLowerCase()))
          return { error: 'signups_closed', errorDescription: 'This server only accepts invited email addresses.' };
        // The app sends a short name and no picture. Nothing else would stop someone from storing megabytes here.
        if ([user.name, user.email, user.image].some((v) => String(v ?? '').length > 320))
          return { error: 'details_too_long', errorDescription: 'The name or email address is too long.' };
      },
    },
    // Not used by the app. The first would accept a name of any length.
    disabledPaths: ['/update-user', '/link-social', '/unlink-account'],
    rateLimit: {
      enabled: process.env.AUTH_RATE_LIMIT !== 'off' && process.env.NODE_ENV === 'production',
      storage: 'database',
      customRules: {
        '/sign-in/email': { window: 60, max: 10 },
        '/sign-up/email': { window: 60, max: 5 },
        '/sign-in/social': { window: 60, max: 10 },
        '/request-password-reset': { window: 300, max: 5 },
        '/change-password': { window: 60, max: 5 },
        '/delete-user': { window: 60, max: 5 },
      },
    },
    advanced: {
      cookiePrefix: 'thali',
      ipAddress: { ipAddressHeaders: env.clientIpHeaders },
      // Emails go out after the response, so the time it takes does not reveal whether an account exists
      backgroundTasks: { handler: (task) => after(() => task) },
    },
  });
}

/**
 * Someone arrives with Google, and there is already an account with their address. Google vouches for the address, but
 * nobody checked it when that account got its password, so a stranger may have made it and be waiting. From here on it
 * belongs to the owner of the mailbox alone: the password and every open session end before Google is added.
 */
async function joinGoogle({ context: { internalAdapter } }: GenericEndpointContext, userId: string) {
  const owner = await internalAdapter.findUserById(userId);
  if (!owner || owner.emailVerified) return;
  for (const { id } of await internalAdapter.findAccounts(userId)) await internalAdapter.deleteAccount(id);
  await internalAdapter.deleteUserSessions(userId);
}

/**
 * Whether Google itself runs the mailbox: Gmail, or a Workspace domain (`hd`). A Google account can also be made with an
 * address from elsewhere, and Google advises asking for the password then, because that address may have changed hands.
 */
const googleRunsMailbox = (profile: Record<string, unknown> | undefined) =>
  profile?.email_verified === true && (Boolean(profile.hd) || /@(gmail|googlemail)\.com$/i.test(String(profile.email)));

type Auth = ReturnType<typeof create>;
const shared = globalThis as typeof globalThis & { thaliAuth?: Promise<Auth> };

export function getAuth(): Promise<Auth> {
  shared.thaliAuth ??= getDb()
    .then(async (db) => create(db, env.authSecret ?? (await ownSecret(db))))
    .catch((error) => {
      shared.thaliAuth = undefined;
      throw error;
    });
  return shared.thaliAuth;
}
