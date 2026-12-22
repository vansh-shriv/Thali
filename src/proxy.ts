import { getSessionCookie } from 'better-auth/cookies';
import { NextResponse, type NextRequest } from 'next/server';

/**
 * Sends people to the right door: the app if they carry a session cookie, the sign-in page if not. This only looks at
 * whether a cookie exists, so it is a convenience and not a lock. Every API route checks the session itself.
 */
export function proxy(request: NextRequest) {
  const signedIn = getSessionCookie(request, { cookiePrefix: 'thali' }) !== null;
  const home = request.nextUrl.pathname === '/';
  if (home === signedIn) {
    const url = request.nextUrl.clone();
    url.pathname = signedIn ? '/today' : '/sign-in';
    url.search = '';
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ['/', '/today', '/eat', '/move', '/progress', '/settings', '/setup'] };
