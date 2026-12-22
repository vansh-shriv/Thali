import type { Metadata } from 'next';
import { SettingsView } from '../../../components/settings/view';

export const metadata: Metadata = { title: 'Settings' };
// The view waits for the log on this device, so there is nothing for Next to prerender and check
export const instant = false;

export default function Page() {
  return <SettingsView />;
}
