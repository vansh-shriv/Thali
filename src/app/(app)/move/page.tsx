import type { Metadata } from 'next';
import { MoveView } from '../../../components/move/view';

export const metadata: Metadata = { title: 'Move' };
// The view waits for the log on this device, so there is nothing for Next to prerender and check
export const instant = false;

export default function Page() {
  return <MoveView />;
}
