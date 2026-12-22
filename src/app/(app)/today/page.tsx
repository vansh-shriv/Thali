import type { Metadata } from 'next';
import { TodayView } from '../../../components/today/view';

export const metadata: Metadata = { title: 'Today' };
// The view waits for the log on this device, so there is nothing for Next to prerender and check
export const instant = false;

export default function Page() {
  return <TodayView />;
}
