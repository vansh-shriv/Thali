import { createAuthClient } from 'better-auth/client';

export const auth = createAuthClient();

const LAST_USER = 'thali:user';

/** Whose data this device opens before the network has answered */
export const rememberedUser = {
  get(): string | null {
    try {
      return localStorage.getItem(LAST_USER);
    } catch {
      return null;
    }
  },
  set(id: string | null) {
    try {
      if (id) localStorage.setItem(LAST_USER, id);
      else localStorage.removeItem(LAST_USER);
    } catch {
      // Storage is blocked. The app then asks the server who is signed in on every visit.
    }
  },
};

const MESSAGES: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: 'That email and password do not match an account.',
  INVALID_PASSWORD: 'That password is not right.',
  INVALID_EMAIL: 'Check the email address.',
  USER_ALREADY_EXISTS: 'There is already an account with this email. Sign in instead.',
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: 'There is already an account with this email. Sign in instead.',
  PASSWORD_TOO_SHORT: 'Use at least 10 characters.',
  PASSWORD_TOO_LONG: 'Use at most 128 characters.',
  INVALID_TOKEN: 'This link has expired or was already used. Ask for a new one.',
  TOKEN_EXPIRED: 'This link has expired. Ask for a new one.',
  SESSION_EXPIRED: 'Sign in again first, then try once more.',
  signups_closed: 'This server only accepts invited email addresses.',
  // From signing in with Google, which reports back through the page's address
  access_denied: 'You did not finish signing in with Google.',
  email_has_password: 'There is already an account with this email. Sign in with its password instead.',
};

export const googleError = (code: string | null | undefined) =>
  MESSAGES[code ?? ''] ?? 'Signing in with Google did not work. Try again.';

/** Turns an account error into a sentence for the person */
export function authError(error: { status?: number; code?: string; message?: string } | null | undefined): string {
  if (error?.status === 429) return 'Too many tries. Wait a minute, then try again.';
  const known = MESSAGES[error?.code ?? ''] ?? MESSAGES[error?.message ?? ''];
  if (known) return known;
  if (!error?.status) return 'You seem to be offline. Check your connection and try again.';
  return 'That did not work. Try again in a moment.';
}
