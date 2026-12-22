import type { Metadata } from 'next';
import { Notice } from '../components/notice';
import { buttonClass } from '../components/style';
import Link from 'next/link';

export const metadata: Metadata = { title: 'Page not found' };

export default function NotFound() {
  return (
    <Notice title="There is no page here" text="The address may be mistyped, or the page may have moved.">
      <Link href="/" className={buttonClass()}>
        Go to Thali
      </Link>
    </Notice>
  );
}
