'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { useApp, useData } from './app-provider';
import { SyncLine } from './sync-line';
import { cx, Icon, type IconName } from './ui';

const PAGES: { href: string; label: string; icon: IconName }[] = [
  { href: '/today', label: 'Today', icon: 'today' },
  { href: '/eat', label: 'Eat', icon: 'eat' },
  { href: '/move', label: 'Move', icon: 'move' },
  { href: '/progress', label: 'Progress', icon: 'progress' },
];

const link =
  'flex touch-manipulation items-center font-medium text-mute aria-[current=page]:text-act desk:aria-[current=page]:bg-soft desk:aria-[current=page]:font-semibold desk:aria-[current=page]:text-ink';
const wide =
  'desk:min-h-11.5 desk:flex-none desk:flex-row desk:justify-start desk:gap-3 desk:rounded-[10px] desk:px-3 desk:text-base';
const tab = 'min-h-13 flex-1 flex-col justify-center gap-0.5 text-[13px]';

/** The frame around every signed-in page: a bottom bar on phones, a sidebar on wider screens */
export function Shell({ children }: { children: ReactNode }) {
  const { profile } = useData();
  const pathname = usePathname();
  const router = useRouter();
  const settingUp = pathname === '/setup';
  // Someone new goes to setup first. Settings stay open to them, so they can restore a backup or leave.
  const needsPlan = !profile && !settingUp && pathname !== '/settings';

  useEffect(() => {
    if (needsPlan) router.replace('/setup');
  }, [needsPlan, router]);

  if (needsPlan) return <Loading />;
  if (settingUp || !profile) return <main id="main">{children}</main>;
  return (
    <div className="min-h-dvh desk:grid desk:grid-cols-[220px_minmax(0,1fr)]">
      <a
        href="#main"
        className="sr-only z-50 rounded-lg bg-act p-3 text-on-act focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      <Nav pathname={pathname} />
      <main id="main" tabIndex={-1} className="pb-[calc(5.75rem+env(safe-area-inset-bottom))] outline-none desk:pb-16">
        <SyncLine />
        {children}
      </main>
    </div>
  );
}

function Nav({ pathname }: { pathname: string }) {
  const { open } = useApp();
  const page = (p: (typeof PAGES)[number]) => (
    <Link
      key={p.href}
      href={p.href}
      aria-current={pathname === p.href ? 'page' : undefined}
      className={cx(link, tab, wide)}
    >
      <Icon name={p.icon} />
      {p.label}
    </Link>
  );
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-10 flex border-t border-line bg-card px-2 pt-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom))] desk:sticky desk:top-0 desk:h-dvh desk:flex-col desk:gap-1 desk:border-t-0 desk:border-r desk:bg-transparent desk:px-3.5 desk:pt-6.5 desk:pb-6"
    >
      <Link href="/today" className="hidden px-3 pb-5 text-2xl font-bold tracking-tight desk:block">
        Thali
      </Link>
      {PAGES.slice(0, 2).map(page)}
      <button
        type="button"
        onClick={() => open({ type: 'food' })}
        aria-label="Add food"
        className="grid h-13 w-13.5 flex-none touch-manipulation place-items-center rounded-2xl bg-act font-semibold text-on-act desk:order-1 desk:mt-4 desk:flex desk:h-11.5 desk:w-auto desk:items-center desk:gap-3 desk:rounded-[10px] desk:px-3"
      >
        <Icon name="plus" />
        <span className="hidden desk:inline">Add food</span>
      </button>
      {PAGES.slice(2).map(page)}
      <Link
        href="/settings"
        aria-current={pathname === '/settings' ? 'page' : undefined}
        className={cx(link, wide, 'hidden desk:order-2 desk:mt-auto desk:flex')}
      >
        <Icon name="settings" />
        Settings
      </Link>
    </nav>
  );
}

/** Shown before this device knows what to show. It keeps the shape of the page so nothing jumps. */
export function Loading() {
  return (
    <div role="status" className="min-h-dvh desk:grid desk:grid-cols-[220px_minmax(0,1fr)]">
      <div className="hidden border-r border-line px-6.5 pt-6.5 text-2xl font-bold tracking-tight desk:block">
        Thali
      </div>
      <div>
        <div className="flex h-19 items-center gutter text-2xl font-semibold max-desk:bg-field max-desk:text-on-field">
          Thali
        </div>
        <div className="grid h-105 place-items-center bg-field text-on-field-mute">
          <span className="motion-safe:animate-pulse">Opening your log</span>
        </div>
      </div>
    </div>
  );
}

export function PageHead({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="mx-auto flex min-h-19 max-w-[1160px] items-center gap-2 gutter py-4">
      <h1 className="flex-1 text-2xl font-semibold tracking-tight">{title}</h1>
      {children}
      <SettingsLink />
    </header>
  );
}

/** On phones there is no room for settings in the bottom bar, so it sits in each page's header */
export const SettingsLink = () => (
  <Link
    href="/settings"
    aria-label="Settings"
    className="-mr-2.5 grid size-11 flex-none touch-manipulation place-items-center rounded-[10px] desk:hidden"
  >
    <Icon name="settings" />
  </Link>
);
