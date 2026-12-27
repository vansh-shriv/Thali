'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { auth, authError, rememberedUser } from '../../client/auth';
import { install, isAppleMobile, isInstalled } from '../../client/install';
import { openFresh } from '../../client/open-fresh';
import { theme, type Theme } from '../../client/theme';
import { downloadBackup, downloadCsv, readImport, type Import } from '../../client/transfer';
import { num } from '../../core/format';
import { currentWeight } from '../../core/progress';
import { GoogleButton } from '../account/google';
import { useApp, useData, usePhotos } from '../app-provider';
import { count } from '../photos/parts';
import { useToast } from '../toaster';
import { Button, ErrorText, Field, Segmented } from '../ui';
import { PlanForm } from './plan-form';

const THEMES: { value: Theme; label: string }[] = [
  { value: 'system', label: 'Match device' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

function Section({ title, id, children }: { title: string; id?: string; children: ReactNode }) {
  return (
    <section
      id={id}
      className="grid scroll-mt-4 gap-x-10 gap-y-3 border-t border-line py-7 first:border-0 first:pt-2 desk:grid-cols-[200px_minmax(0,1fr)]"
    >
      <h2 className="text-xl leading-tight font-semibold">{title}</h2>
      <div className="max-w-xl space-y-3">{children}</div>
    </section>
  );
}

export function SettingsView() {
  const { store, today } = useApp();
  const { profile, log } = useData();
  const toast = useToast();
  return (
    <>
      <header className="mx-auto flex min-h-19 max-w-[960px] items-center gutter py-4">
        <h1 className="flex-1 text-2xl font-semibold tracking-tight">Settings</h1>
        {!profile && (
          <Link href="/setup" className="font-semibold text-act">
            Back to setup
          </Link>
        )}
      </header>
      <div className="mx-auto max-w-[960px] gutter pb-6">
        {profile && (
          <Section title="Your plan">
            <PlanForm
              key={profile.kcal}
              profile={profile}
              weight={currentWeight(log, profile)}
              today={today}
              submit="Save plan"
              onSubmit={(plan) => {
                void store.put('profile', 'me', { ...plan, checkedOn: null });
                toast(`Plan saved. Your target is ${num(plan.kcal)} kcal`);
              }}
            />
            <p className="text-sm text-mute">
              Saving works out your calories from the formula again, and replaces any change a weekly check-in made.
            </p>
          </Section>
        )}
        <Section title="Appearance">
          <ThemePicker />
        </Section>
        <Section title="Install">
          <Install />
        </Section>
        <Section title="Your data" id="data">
          <Data />
        </Section>
        <Section title="Account">
          <Account />
        </Section>
        <Section title="About">
          <p className="text-mute">
            Thali gives general guidance for healthy adults. It is not medical advice and does not replace a doctor or
            dietitian. Food values are approximate. Packet lookups use{' '}
            <a href="https://world.openfoodfacts.org" className="underline underline-offset-2" rel="noreferrer">
              Open Food Facts
            </a>
            , available under the Open Database License.
          </p>
          <p className="flex gap-5">
            <Link href="/privacy" className="underline underline-offset-2">
              Privacy
            </Link>
            <Link href="/terms" className="underline underline-offset-2">
              Terms
            </Link>
          </p>
        </Section>
      </div>
    </>
  );
}

function ThemePicker() {
  const value = useSyncExternalStore(theme.subscribe, theme.get, () => 'system' as const);
  return <Segmented label="Theme" value={value} onChange={theme.set} options={THEMES} />;
}

function Install() {
  const available = useSyncExternalStore(install.subscribe, install.available, () => false);
  if (isInstalled()) return <p className="text-mute">You are using the installed app.</p>;
  if (available)
    return (
      <>
        <p>
          Install Thali to open it from your home screen or desktop, in its own window, with or without a connection.
        </p>
        <Button onClick={() => void install.ask()}>Install Thali</Button>
      </>
    );
  if (isAppleMobile())
    return <p>In Safari, tap the Share button, then “Add to Home Screen”. Thali then opens like any other app.</p>;
  return (
    <p className="text-mute">
      In Chrome or Edge, look for the install icon in the address bar, or “Install app” in the menu. On an iPhone, use
      Share, then “Add to Home Screen” in Safari.
    </p>
  );
}

function Data() {
  const { store } = useApp();
  const data = useData();
  const toast = useToast();
  const picker = useRef<HTMLInputElement>(null);
  const [found, setFound] = useState<Import | null>(null);
  const [error, setError] = useState('');

  const read = async (file: File) => {
    setError('');
    setFound(null);
    try {
      const result = await readImport(await file.text(), data);
      if (!result.changes.length) return setError('There is nothing to import in this file.');
      setFound(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'This file could not be read.');
    }
  };
  const apply = async () => {
    const { changes, foods } = found!;
    setFound(null);
    await store.change(changes);
    toast(`Imported ${num(foods)} foods and the rest of the file`);
  };

  return (
    <>
      <p>
        Download everything you have logged. The spreadsheet opens in Excel or Google Sheets; the backup can be restored
        here.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button tone="soft" onClick={() => void downloadCsv(data)}>
          Download spreadsheet
        </Button>
        <Button tone="soft" onClick={() => void downloadBackup(data)}>
          Download backup
        </Button>
      </div>
      <p className="text-mute">
        Progress photos are only on the device they were taken on, so they are not in these files. They have a backup of
        their own on the Progress page.
      </p>
      <p className="pt-3">
        Import a backup or spreadsheet from Thali, including the file from “Download my data” in the Claude version.
        Importing the same file twice does not add anything twice.
      </p>
      <input
        ref={picker}
        type="file"
        accept=".csv,.json,text/csv,application/json"
        aria-label="File to import"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void read(file);
        }}
      />
      {!found && (
        <Button tone="soft" onClick={() => picker.current!.click()}>
          Choose a file
        </Button>
      )}
      <ErrorText>{error}</ErrorText>
      {found && (
        <div className="rounded-2xl bg-soft p-4.5" role="status">
          <p>
            This file has {num(found.foods)} foods, {num(found.activities)} activities and {num(found.days)} days of
            weight, water, steps or sleep.
            {found.plan && ' It also has a plan, which will replace the current one.'}
            {found.skipped > 0 && ` ${num(found.skipped)} rows could not be read and will be left out.`}
          </p>
          <div className="mt-3 flex gap-2">
            <Button onClick={() => void apply()}>Import</Button>
            <Button tone="plain" onClick={() => setFound(null)}>
              Cancel
            </Button>
          </div>
        </div>
      )}
    </>
  );
}

const ago = (at: number, now: number) => {
  const minutes = Math.round((now - at) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return minutes === 1 ? '1 minute ago' : `${minutes} minutes ago`;
  return new Date(at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
};

type Panel = 'password' | 'delete' | 'leave' | null;

/** Someone who joined with Google has no password. Null until the server has answered; it is asked again with each panel. */
function useHasPassword(panel: Panel) {
  const [has, setHas] = useState<boolean | null>(null);
  useEffect(() => {
    void auth.listAccounts().then(
      ({ data }) => data && setHas(data.some((login) => login.providerId === 'credential')),
      () => {},
    );
  }, [panel]);
  return has;
}

function Account() {
  const { store, photos } = useApp();
  const { user, sync } = useData();
  const { list } = usePhotos();
  const [panel, setPanel] = useState<Panel>(null);
  const hasPassword = useHasPassword(panel);
  const [problem, setProblem] = useState('');
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 20_000);
    return () => clearInterval(timer);
  }, []);

  const leave = async (withPhotos = false) => {
    // Only the server can end the session. Clearing this device first would look signed out without being so.
    const { error } = await auth.signOut().catch(() => ({ error: {} }));
    if (error) return setProblem(authError(error));
    rememberedUser.set(null);
    // An empty library goes as well, so that nothing about this person is left behind
    if (withPhotos || !photos.getSnapshot().list.length) await photos.forget();
    await store.close(true);
    openFresh('/');
  };
  const signOut = async () => {
    setProblem('');
    await store.sync();
    // Neither unsent changes nor photos exist anywhere else, so what happens to them is not decided here
    if (store.getSnapshot().sync.waiting > 0 || photos.getSnapshot().list.length) return setPanel('leave');
    await leave();
  };

  return (
    <>
      <p>
        {user ? (
          <>
            Signed in as <b className="font-semibold wrap-anywhere">{user.email}</b>
            {hasPassword === false && ' with Google'}.
          </>
        ) : (
          'Signed in.'
        )}{' '}
        <span className="text-mute">
          {sync.waiting
            ? `${num(sync.waiting)} ${sync.waiting === 1 ? 'change is' : 'changes are'} waiting to be saved to your account.`
            : sync.at
              ? `Everything is saved to your account, checked ${ago(sync.at, now)}.`
              : ''}
        </span>
      </p>
      <div className="flex flex-wrap gap-2">
        <Button tone="soft" onClick={() => void signOut()}>
          Sign out
        </Button>
        {hasPassword && (
          <Button
            tone="soft"
            aria-expanded={panel === 'password'}
            onClick={() => setPanel(panel === 'password' ? null : 'password')}
          >
            Change password
          </Button>
        )}
        <Button
          tone="bad"
          aria-expanded={panel === 'delete'}
          onClick={() => setPanel(panel === 'delete' ? null : 'delete')}
        >
          Delete account
        </Button>
      </div>
      <ErrorText>{problem}</ErrorText>
      {panel === 'leave' && (
        <div role="alert" className="space-y-3 rounded-2xl bg-soft p-4.5">
          {sync.waiting > 0 && (
            <p>
              {num(sync.waiting)} {sync.waiting === 1 ? 'change has' : 'changes have'} not reached your account yet.
              Signing out now removes {sync.waiting === 1 ? 'it' : 'them'} from this device for good.
            </p>
          )}
          {list.length > 0 && (
            <p>
              {count(list.length, 'progress photo')} {list.length === 1 ? 'is' : 'are'} on this device only, not in your
              account. They can stay here until you sign in again. If other people use this device, back them up on the
              Progress page and delete them.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setPanel(null)}>Stay signed in</Button>
            <Button tone="bad" onClick={() => void leave()}>
              {list.length ? 'Sign out, keep photos' : 'Sign out anyway'}
            </Button>
            {list.length > 0 && (
              <Button tone="bad" onClick={() => void leave(true)}>
                Sign out, delete photos
              </Button>
            )}
          </div>
        </div>
      )}
      {panel === 'password' && <ChangePassword onDone={() => setPanel(null)} />}
      {panel === 'delete' && <DeleteAccount hasPassword={hasPassword !== false} />}
    </>
  );
}

function ChangePassword({ onDone }: { onDone: () => void }) {
  const toast = useToast();
  const { user } = useData();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (next.length < 10) return setError('Use at least 10 characters for the new password.');
    setBusy(true);
    const { error: problem } = await auth
      .changePassword({ currentPassword: current, newPassword: next, revokeOtherSessions: true })
      .catch(() => ({ error: {} }));
    setBusy(false);
    if (problem) return setError(authError(problem));
    toast('Password changed. Other devices have been signed out');
    onDone();
  };
  return (
    <form
      className="space-y-3 rounded-2xl bg-soft p-4.5"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <input type="email" autoComplete="username" value={user?.email ?? ''} readOnly hidden />
      <Field
        label="Current password"
        type="password"
        autoComplete="current-password"
        required
        value={current}
        onValue={setCurrent}
      />
      <Field
        label="New password"
        type="password"
        autoComplete="new-password"
        required
        minLength={10}
        hint="At least 10 characters. A few random words work well."
        value={next}
        onValue={setNext}
      />
      <ErrorText>{error}</ErrorText>
      <Button type="submit" busy={busy}>
        Change password
      </Button>
    </form>
  );
}

function DeleteAccount({ hasPassword }: { hasPassword: boolean }) {
  const { store, photos } = useApp();
  const { list } = usePhotos();
  const [proof, setProof] = useState('');
  const [error, setError] = useState('');
  const [tooLongAgo, setTooLongAgo] = useState(false);
  const [busy, setBusy] = useState(false);

  const remove = async () => {
    if (!hasPassword && proof.trim().toLowerCase() !== 'delete') return setError('Type the word delete to confirm.');
    setBusy(true);
    const { error: problem } = await auth
      .deleteUser(hasPassword ? { password: proof } : {})
      .catch(() => ({ error: {} }));
    if (problem) {
      setBusy(false);
      // Without a password to check, the server only accepts a sign-in from the last 24 hours
      if ('code' in problem && problem.code === 'SESSION_EXPIRED') return setTooLongAgo(true);
      return setError(authError(problem));
    }
    rememberedUser.set(null);
    await photos.forget();
    await store.close(true);
    openFresh('/?deleted=1');
  };
  if (tooLongAgo)
    return (
      <div className="space-y-3 rounded-2xl bg-soft p-4.5">
        <p role="alert">
          You signed in more than a day ago. To make sure it is you, continue with Google once more, then delete your
          account.
        </p>
        <GoogleButton then="settings" />
      </div>
    );
  return (
    <form
      className="space-y-3 rounded-2xl bg-soft p-4.5"
      onSubmit={(e) => {
        e.preventDefault();
        void remove();
      }}
    >
      <p>
        This deletes your account and everything you have logged, on every device. It cannot be undone, so download a
        backup first if you may want it.
      </p>
      {list.length > 0 && (
        <p>
          It also deletes the {count(list.length, 'progress photo')} on this device. They have a backup of their own on
          the Progress page.
        </p>
      )}
      {hasPassword ? (
        <Field
          label="Your password"
          type="password"
          autoComplete="current-password"
          required
          value={proof}
          onValue={setProof}
        />
      ) : (
        <Field
          label="Type delete to confirm"
          autoComplete="off"
          autoCapitalize="none"
          required
          value={proof}
          onValue={setProof}
        />
      )}
      <ErrorText>{error}</ErrorText>
      <Button type="submit" tone="bad" className="border border-bad" busy={busy}>
        Delete my account and data
      </Button>
    </form>
  );
}
