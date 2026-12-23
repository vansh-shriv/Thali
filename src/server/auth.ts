import 'server-only';
import { betterAuth } from 'better-auth';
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
    user: {
      deleteUser: { enabled: true },
      validateUserInfo: ({ user, source }) => {
        if (source.action !== 'create-user') return;
        const allowed = env.allowedEmails;
        if (allowed.length && !allowed.includes(String(user.email).toLowerCase()))
          return { error: 'signups_closed', errorDescription: 'This server only accepts invited email addresses.' };
        // The app sends a short name and no picture. Nothing else would stop someone from storing megabytes here.
        if ([user.name, user.email, user.image].some((v) => String(v ?? '').length > 320))
          return { error: 'details_too_long', errorDescription: 'The name or email address is too long.' };
      },
    },
    // Not used by the app, and it would accept a name of any length
    disabledPaths: ['/update-user'],
    rateLimit: {
      enabled: process.env.AUTH_RATE_LIMIT !== 'off' && process.env.NODE_ENV === 'production',
      storage: 'database',
      customRules: {
        '/sign-in/email': { window: 60, max: 10 },
        '/sign-up/email': { window: 60, max: 5 },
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
