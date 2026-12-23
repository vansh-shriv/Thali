import type { Metadata } from 'next';
import Link from 'next/link';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { ForgotPasswordForm } from '../../../components/account/forms';
import { AccountFrame } from '../../../components/account/frame';
import { GoogleButton } from '../../../components/account/google';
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
      {env.google && (
        <div className="mb-6 space-y-4">
          <p>
            If your email is a Gmail address, or your work or college runs its email on Google, use this instead. It
            opens the same account, and Google takes the place of your password.
          </p>
          <GoogleButton />
        </div>
      )}
      <p>
        Thali cannot send reset links by email yet.{' '}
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
