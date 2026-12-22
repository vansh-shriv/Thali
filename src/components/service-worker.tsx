'use client';

import { useEffect } from 'react';

/** Turns on offline use. Not in development, where a cached page would hide the change you just made. */
export function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    void (async () => {
      try {
        await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' });
        const { active } = await navigator.serviceWorker.ready;
        active?.postMessage('keep-pages');
        // Ask the browser not to clear the log when the device runs low on space
        await navigator.storage?.persist?.();
      } catch (error) {
        console.warn('Offline use is not available:', error);
      }
    })();
  }, []);
  return null;
}
