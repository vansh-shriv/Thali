import type { Metadata } from 'next';
import { Arrival } from '../../../components/account/google';

export const metadata: Metadata = { title: 'Welcome', robots: { index: false } };

export default function Page() {
  return <Arrival />;
}
