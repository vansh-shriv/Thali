import type { Metadata } from 'next';
import { ResetPasswordForm } from '../../../components/account/forms';
import { AccountFrame } from '../../../components/account/frame';

// The address holds a one-time token, so it must not travel to other sites or into search results
export const metadata: Metadata = { title: 'Choose a new password', robots: { index: false }, referrer: 'no-referrer' };

export default function Page() {
  return (
    <AccountFrame title="Choose a new password">
      <ResetPasswordForm />
    </AccountFrame>
  );
}
