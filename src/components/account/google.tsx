'use client';

import { useEffect, useState } from 'react';
import { auth, authError, googleError, rememberedUser } from '../../client/auth';
import { openFresh } from '../../client/open-fresh';
import { parameter, useParameter } from '../../client/parameter';
import { Button, ErrorText } from '../ui';
import { AccountFrame } from './frame';

/**
 * Opens Google's own sign-in page, which sends the person back to /welcome. No script from Google runs on this site, so
 * Google learns nothing about people who do not press it.
 */
export function GoogleButton({ then }: { then?: 'settings' }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const failed = useParameter('google') === 'failed';
  const code = useParameter('error');

  // The Back button can bring this page back exactly as it was left: busy
  useEffect(() => {
    const wake = (e: PageTransitionEvent) => {
      if (e.persisted) setBusy(false);
    };
    window.addEventListener('pageshow', wake);
    return () => window.removeEventListener('pageshow', wake);
  }, []);

  const go = async () => {
    setBusy(true);
    setProblem('');
    const { error } = await auth.signIn
      .social({
        provider: 'google',
        callbackURL: then ? `/welcome?then=${then}` : '/welcome',
        errorCallbackURL: '/sign-in?google=failed',
      })
      .catch(() => ({ error: {} }));
    // Without an error, the browser is already on its way to Google
    if (!error) return;
    setBusy(false);
    setProblem(authError(error));
  };
  return (
    <div className="[&>p]:mt-3">
      <Button tone="google" className="w-full" busy={busy} onClick={() => void go()}>
        {busy ? 'Opening Google' : 'Continue with Google'}
      </Button>
      <ErrorText>{problem || (failed && !busy ? googleError(code) : '')}</ErrorText>
    </div>
  );
}

const time = (at: Date | string) => new Date(at).getTime();
const enter = () => openFresh(parameter('then') === 'settings' ? '/settings' : '/today', { replace: true });

/** Opens the app for whoever has arrived. Returns a reason instead if there is something they have to read first. */
async function arrive(): Promise<'password-gone' | 'unreachable' | null> {
  const [{ data, error }, { data: logins }] = await Promise.all([
    auth.getSession().catch(() => ({ data: null, error: {} })),
    auth.listAccounts().catch(() => ({ data: null })),
  ]);
  if (error) return 'unreachable';
  if (!data) {
    openFresh('/sign-in?google=failed', { replace: true });
    return null;
  }
  // This device now belongs to them, whoever used it before
  rememberedUser.set(data.user.id);
  const [login, ...others] = logins ?? [];
  // An older account whose only way in was added a moment ago had a password until then. See joinGoogle in server/auth.ts.
  if (
    login !== undefined &&
    !others.length &&
    time(login.createdAt) - time(data.user.createdAt) > 5_000 &&
    time(data.session.createdAt) - time(login.createdAt) < 10_000
  )
    return 'password-gone';
  enter();
  return null;
}

/** Where Google sends people back to */
export function Arrival() {
  const [reason, setReason] = useState<Awaited<ReturnType<typeof arrive>>>(null);
  useEffect(() => {
    void arrive().then(setReason);
  }, []);

  if (reason === 'password-gone')
    return (
      <AccountFrame title="You now sign in with Google">
        <div className="space-y-4">
          <p>
            Your account and everything in it are still here. Its old password no longer works, and your other devices
            have been signed out. Use “Continue with Google” on them too.
          </p>
          <Button className="w-full" onClick={enter}>
            Open Thali
          </Button>
        </div>
      </AccountFrame>
    );
  if (reason === 'unreachable')
    return (
      <AccountFrame title="Almost there">
        <div className="space-y-4">
          <p>You are signed in, but Thali could not be reached. Check your connection.</p>
          <Button className="w-full" onClick={() => void arrive().then(setReason)}>
            Try again
          </Button>
        </div>
      </AccountFrame>
    );
  return (
    <AccountFrame title="Signing you in">
      <p className="text-mute">This takes a moment.</p>
    </AccountFrame>
  );
}
