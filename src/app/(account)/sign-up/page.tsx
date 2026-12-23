import type { Metadata } from 'next';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { SignUpForm } from '../../../components/account/forms';
import { AccountFrame } from '../../../components/account/frame';
import { env } from '../../../server/env';

export const metadata: Metadata = {
  title: 'Create an account',
  description: 'Start a weight loss plan built around Indian vegetarian food.',
};

export default function Page() {
  return (
    <AccountFrame
      title="Create an account"
      intro="Your log is saved to it, so your phone and computer always show the same thing."
    >
      <SignUpForm
        note={
          <Suspense>
            <NoResetYet />
          </Suspense>
        }
      />
    </AccountFrame>
  );
}

/** Says so before someone relies on it. Asks the running server, not the build, whether it can send email. */
async function NoResetYet() {
  await connection();
  if (env.email || process.env.NODE_ENV !== 'production') return null;
  return <p>Save your password somewhere safe. Thali cannot send reset links by email yet.</p>;
}
