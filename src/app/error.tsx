'use client';

import { useEffect } from 'react';
import { Notice } from '../components/notice';
import { Button } from '../components/ui';

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <Notice
      title="This page stopped working"
      text="Your log is safe: it is saved on this device and in your account. Try the page again, and reload it if that does not help."
    >
      <Button onClick={reset}>Try again</Button>
    </Notice>
  );
}
