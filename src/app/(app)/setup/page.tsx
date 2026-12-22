import type { Metadata } from 'next';
import { SetupView } from '../../../components/settings/setup-view';

export const metadata: Metadata = { title: 'Set up your plan' };
// The view waits for the log on this device, so there is nothing for Next to prerender and check
export const instant = false;

export default function Page() {
  return <SetupView />;
}
