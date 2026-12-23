import { connection } from 'next/server';
import { Suspense, type ReactNode } from 'react';
import { env } from '../../server/env';

/**
 * Shows its content if this server offers Google sign-in. On Vercel the build already knows, so the content is part of
 * the page from the start and nothing moves. A Docker image is built without settings, so the running server decides.
 */
export function IfGoogle({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={env.google ? children : null}>
      <Ask>{children}</Ask>
    </Suspense>
  );
}

async function Ask({ children }: { children: ReactNode }) {
  await connection();
  return env.google ? children : null;
}

export const Or = () => (
  <div className="my-6 flex items-center gap-4 text-sm text-mute">
    <span className="h-px flex-1 bg-line" />
    or
    <span className="h-px flex-1 bg-line" />
  </div>
);
