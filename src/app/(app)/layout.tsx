import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AppProvider } from '../../components/app-provider';
import { ServiceWorker } from '../../components/service-worker';
import { Loading, Shell } from '../../components/shell';

export const metadata: Metadata = { robots: { index: false } };

/**
 * The signed-in app. These pages are the same static files for everybody: all personal data arrives in the browser,
 * from the copy on the device and from /api/sync. That is what lets them open instantly and without a connection.
 */
export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <AppProvider loading={<Loading />}>
      <ServiceWorker />
      <Shell>{children}</Shell>
    </AppProvider>
  );
}
