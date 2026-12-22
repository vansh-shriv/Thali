import type { Metadata } from 'next';
import { ProgressView } from '../../../components/progress/view';

export const metadata: Metadata = { title: 'Progress' };
// The view waits for the log on this device, so there is nothing for Next to prerender and check
export const instant = false;

export default function Page() {
  return <ProgressView />;
}
