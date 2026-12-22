'use client';

import { Notice } from '../components/notice';
import './globals.css';

/** Replaces the whole document when even the layout fails, so it brings its own html and body */
export default function GlobalError() {
  return (
    <html lang="en">
      <body>
        <Notice title="Thali could not start" text="Your log is safe: it is saved on this device and in your account.">
          <button
            type="button"
            className="min-h-11 rounded-[10px] bg-act px-4.5 font-semibold text-on-act"
            onClick={() => window.location.reload()}
          >
            Reload
          </button>
        </Notice>
      </body>
    </html>
  );
}
