'use client';

import Link from 'next/link';
import { useEffect, useState, useSyncExternalStore, type FormEvent, type ReactNode } from 'react';
import { auth, authError, rememberedUser } from '../../client/auth';
import { openFresh } from '../../client/open-fresh';
import { Button, buttonClass, ErrorText, Field } from '../ui';

const MIN = 10;
const looksLikeEmail = (v: string) => /^\S+@\S+\.\S+$/.test(v.trim());
const parameter = (name: string) => new URLSearchParams(window.location.search).get(name);
const link = 'font-semibold underline underline-offset-2';

/** A value from the page's address. The server renders these pages without it, so it is undefined for a moment. */
const useParameter = (name: string) =>
  useSyncExternalStore(
    () => () => {},
    () => parameter(name),
    () => undefined,
  );

/**
 * One email address for all of these pages, so that nobody types it twice on the way from "Sign in" to "Create an
 * account". It lives in memory only, and never in the page's address.
 */
let typedEmail = '';
const watchers = new Set<() => void>();
function useEmail() {
  const email = useSyncExternalStore(
    (onChange) => {
      watchers.add(onChange);
      return () => watchers.delete(onChange);
    },
    () => typedEmail,
    () => '',
  );
  const setEmail = (v: string) => {
    typedEmail = v;
    watchers.forEach((tell) => tell());
  };
  return [email, setEmail] as const;
}

function enter(userId: string) {
  rememberedUser.set(userId);
  openFresh('/today');
}

function PasswordField({
  label,
  value,
  onValue,
  isNew,
}: {
  label: string;
  value: string;
  onValue: (v: string) => void;
  isNew?: boolean;
}) {
  const [shown, setShown] = useState(false);
  return (
    <div className="relative">
      <Field
        label={label}
        type={shown ? 'text' : 'password'}
        autoComplete={isNew ? 'new-password' : 'current-password'}
        autoCapitalize="none"
        spellCheck={false}
        value={value}
        onValue={onValue}
        hint={isNew ? `At least ${MIN} characters. A few random words work well.` : undefined}
      />
      <button
        type="button"
        aria-pressed={shown}
        onClick={() => setShown(!shown)}
        className="absolute top-0 right-0 text-sm font-semibold text-act"
      >
        {shown ? 'Hide' : 'Show'}
        <span className="sr-only"> password</span>
      </button>
    </div>
  );
}

function Form({ onSubmit, children }: { onSubmit: () => void; children: ReactNode }) {
  return (
    <form
      noValidate
      className="space-y-4.5"
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      {children}
    </form>
  );
}

const EmailField = ({ value, onValue }: { value: string; onValue: (v: string) => void }) => (
  <Field
    label="Email"
    type="email"
    inputMode="email"
    autoComplete="email"
    autoCapitalize="none"
    spellCheck={false}
    value={value}
    onValue={onValue}
  />
);

export function SignInForm() {
  const [email, setEmail] = useEmail();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<ReactNode>('');
  const [busy, setBusy] = useState(false);

  // Someone who is still signed in and lands here by an old link goes straight to the app
  useEffect(() => {
    if (parameter('again')) return;
    void auth.getSession().then(
      ({ data }) => data && enter(data.user.id),
      () => {},
    );
  }, []);

  const submit = async () => {
    if (!looksLikeEmail(email) || !password) return setError('Enter your email and password.');
    setBusy(true);
    setError('');
    const { data, error: problem } = await auth.signIn
      .email({ email: email.trim(), password })
      .catch(() => ({ data: null, error: {} }));
    if (data) return enter(data.user.id);
    setBusy(false);
    const message = authError(problem);
    // The server does not say which of the two is wrong, or anyone could find out who has an account
    if (problem && 'code' in problem && problem.code === 'INVALID_EMAIL_OR_PASSWORD')
      return setError(
        <>
          {message} If you are new here,{' '}
          <Link href="/sign-up" className="underline underline-offset-2">
            create an account
          </Link>{' '}
          first.
        </>,
      );
    setError(message);
  };
  return (
    <Form onSubmit={() => void submit()}>
      <EmailField value={email} onValue={setEmail} />
      <PasswordField label="Password" value={password} onValue={setPassword} />
      <ErrorText>{error}</ErrorText>
      <Button type="submit" className="w-full" busy={busy}>
        {busy ? 'Signing in' : 'Sign in'}
      </Button>
      <p>
        New to Thali?{' '}
        <Link href="/sign-up" className={link}>
          Create an account
        </Link>
      </p>
      <p>
        <Link href="/forgot-password" className={link}>
          Forgot your password?
        </Link>
      </p>
    </Form>
  );
}

export function SignUpForm({ note }: { note?: ReactNode }) {
  const [email, setEmail] = useEmail();
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!looksLikeEmail(email)) return setError('Check the email address.');
    if (password.length < MIN) return setError(`Use at least ${MIN} characters for the password.`);
    setBusy(true);
    setError('');
    const address = email.trim();
    const { data, error: problem } = await auth.signUp
      .email({ email: address, password, name: address.split('@')[0] })
      .catch(() => ({ data: null, error: {} }));
    if (data) return enter(data.user.id);
    setBusy(false);
    setError(authError(problem));
  };
  return (
    <Form onSubmit={() => void submit()}>
      <EmailField value={email} onValue={setEmail} />
      <PasswordField label="Password" isNew value={password} onValue={setPassword} />
      <ErrorText>{error}</ErrorText>
      <Button type="submit" className="w-full" busy={busy}>
        {busy ? 'Creating your account' : 'Create account'}
      </Button>
      {note}
      <p className="text-sm text-mute">
        You must be 18 or older. By creating an account you agree to the{' '}
        <Link href="/terms" className="underline underline-offset-2">
          terms
        </Link>{' '}
        and{' '}
        <Link href="/privacy" className="underline underline-offset-2">
          privacy notice
        </Link>
        .
      </p>
      <p>
        Already have an account?{' '}
        <Link href="/sign-in" className={link}>
          Sign in
        </Link>
      </p>
    </Form>
  );
}

export function ForgotPasswordForm() {
  const [email, setEmail] = useEmail();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  const submit = async () => {
    if (!looksLikeEmail(email)) return setError('Check the email address.');
    setBusy(true);
    setError('');
    const { error: problem } = await auth
      .requestPasswordReset({ email: email.trim(), redirectTo: '/reset-password' })
      .catch(() => ({ error: {} }));
    setBusy(false);
    if (problem) return setError(authError(problem));
    setSent(true);
  };
  if (sent)
    return (
      <p role="status">
        If there is an account for <b className="font-semibold wrap-anywhere">{email.trim()}</b>, a link is on its way.
        It works for one hour. Check your spam folder if it does not show up.
      </p>
    );
  return (
    <Form onSubmit={() => void submit()}>
      <p className="text-mute">Enter the email you signed up with, and we will send you a link.</p>
      <EmailField value={email} onValue={setEmail} />
      <ErrorText>{error}</ErrorText>
      <Button type="submit" className="w-full" busy={busy}>
        Send me a link
      </Button>
      <Link href="/sign-in" className={link}>
        Back to sign in
      </Link>
    </Form>
  );
}

export function ResetPasswordForm() {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const token = useParameter('token');

  const submit = async () => {
    if (!token) return;
    if (password.length < MIN) return setError(`Use at least ${MIN} characters.`);
    setBusy(true);
    setError('');
    const { error: problem } = await auth.resetPassword({ newPassword: password, token }).catch(() => ({ error: {} }));
    setBusy(false);
    if (problem) return setError(authError(problem));
    window.history.replaceState(null, '', '/reset-password');
    setDone(true);
  };
  if (done)
    return (
      <div className="space-y-4" role="status">
        <p>Your password is changed, and every device has been signed out.</p>
        <Link href="/sign-in" className={buttonClass()}>
          Sign in
        </Link>
      </div>
    );
  // The emailed link checks itself first, and arrives here without a token if it no longer works
  if (token === null)
    return (
      <div className="space-y-4">
        <p>This link has expired or was already used.</p>
        <Link href="/forgot-password" className={buttonClass()}>
          Ask for a new link
        </Link>
      </div>
    );
  return (
    <Form onSubmit={() => void submit()}>
      <PasswordField label="New password" isNew value={password} onValue={setPassword} />
      <ErrorText>{error}</ErrorText>
      <Button type="submit" className="w-full" busy={busy}>
        Save new password
      </Button>
    </Form>
  );
}
