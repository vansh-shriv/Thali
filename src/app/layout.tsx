import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import type { ReactNode } from 'react';
import { themeScript } from '../client/theme';
import { Toaster } from '../components/toaster';
import { env } from '../server/env';
import './globals.css';

const figtree = localFont({
  src: './fonts/figtree.woff2',
  weight: '300 900',
  variable: '--font-figtree',
  display: 'swap',
});

export const metadata: Metadata = {
  metadataBase: new URL(env.appUrl),
  title: { default: 'Thali: weight loss on Indian food', template: '%s | Thali' },
  description:
    'A calorie and protein tracker for Indian vegetarian food. It plans your meals, counts roti and katoris, and corrects your target from your own scale every week.',
  applicationName: 'Thali',
  appleWebApp: { capable: true, title: 'Thali', statusBarStyle: 'default' },
  formatDetection: { telephone: false },
  openGraph: { type: 'website', siteName: 'Thali' },
  twitter: { card: 'summary_large_image' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f7f6f1' },
    { media: '(prefers-color-scheme: dark)', color: '#0f1612' },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // The theme script changes this element before React starts, which is expected
    <html lang="en" className={figtree.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <Toaster>{children}</Toaster>
      </body>
    </html>
  );
}
