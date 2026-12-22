import type { Metadata } from 'next';
import { SignUpForm } from '../../../components/account/forms';
import { AccountFrame } from '../../../components/account/frame';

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
      <SignUpForm />
    </AccountFrame>
  );
}
