'use client';

import Link from 'next/link';
import { useData } from './app-provider';

const count = (n: number) => (n === 1 ? '1 change' : `${n} changes`);

/** Says something only when it matters: work that is not in the account yet, or a session that has ended */
export function SyncLine() {
  const { sync } = useData();
  const box = 'gutter bg-soft py-2.5 text-sm';
  if (sync.status === 'signed-out')
    return (
      <p role="status" className={box}>
        You have been signed out.{' '}
        {sync.waiting ? `${count(sync.waiting)} on this device will be saved once you ` : 'To save new entries, '}
        <Link href="/sign-in?again=1" className="font-semibold underline underline-offset-2">
          sign in again
        </Link>
        .
      </p>
    );
  if (sync.status === 'offline')
    return (
      <p role="status" className={box}>
        You are offline.{' '}
        {sync.waiting
          ? `${count(sync.waiting)} saved on this device and will sync later.`
          : 'You can keep logging; it will sync later.'}
      </p>
    );
  if (sync.status === 'error' && sync.waiting)
    return (
      <p role="status" className={box}>
        The server is not answering. {count(sync.waiting)} saved on this device and will be sent again soon.
      </p>
    );
  return null;
}
