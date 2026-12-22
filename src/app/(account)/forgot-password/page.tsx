import type { Metadata } from 'next';
import Link from 'next/link';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { ForgotPasswordForm } from '../../../components/account/forms';
import { AccountFrame } from '../../../components/account/frame';
import { env } from '../../../server/env';

export const metadata: Metadata = { title: 'Reset your password', robots: { index: false } };

export default function Page() {
  return (
    <AccountFrame title="Reset your password">
      <Suspense fallback={<div className="h-48" />}>
        <Reset />
      </Suspense>
    </AccountFrame>
  );
}

/** Asks the running server, not the build, whether it can send email */
async function Reset() {
  await connection();
  if (env.email || process.env.NODE_ENV !== 'production') return <ForgotPasswordForm />;
  return (
    <>
      <p>
        This server cannot send email yet, so it cannot send a reset link.{' '}
        {env.contactEmail ? (
          <>
            Write to{' '}
            <a href={`mailto:${env.contactEmail}`} className="underline underline-offset-2">
              {env.contactEmail}
            </a>{' '}
            for help.
          </>
        ) : (
          'Ask the person who runs it for help.'
        )}
      </p>
      <Link href="/sign-in" className="mt-5 inline-block font-semibold underline underline-offset-2">
        Back to sign in
      </Link>
    </>
  );
}
