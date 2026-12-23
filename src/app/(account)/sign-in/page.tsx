import type { Metadata } from 'next';
import Link from 'next/link';
import { SignInForm } from '../../../components/account/forms';
import { AccountFrame } from '../../../components/account/frame';
import { GoogleButton } from '../../../components/account/google';
import { IfGoogle, Or } from '../../../components/account/if-google';

export const metadata: Metadata = { title: 'Sign in' };

export default function Page() {
  return (
    <AccountFrame title="Sign in">
      <IfGoogle>
        <GoogleButton />
        <p className="mt-3 text-sm text-mute">
          If you are new, this creates your account. You must be 18 or older, and you agree to the{' '}
          <Link href="/terms" className="underline underline-offset-2">
            terms
          </Link>{' '}
          and{' '}
          <Link href="/privacy" className="underline underline-offset-2">
            privacy notice
          </Link>
          .
        </p>
        <Or />
      </IfGoogle>
      <SignInForm googleHint={<IfGoogle> If you joined with Google, use the button above.</IfGoogle>} />
    </AccountFrame>
  );
}
