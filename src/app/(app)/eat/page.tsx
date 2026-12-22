import type { Metadata } from 'next';
import { EatView } from '../../../components/eat/view';

export const metadata: Metadata = { title: 'What to eat' };
// The view waits for the log on this device, so there is nothing for Next to prerender and check
export const instant = false;

export default function Page() {
  return <EatView />;
}
