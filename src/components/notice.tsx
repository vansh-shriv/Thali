import type { ReactNode } from 'react';

/** A whole page with one message: not found, or something broke */
export function Notice({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col items-start justify-center gap-4 gutter py-16">
      <h1 className="text-4xl leading-tight font-semibold tracking-tight">{title}</h1>
      <p className="text-mute">{text}</p>
      {children}
    </main>
  );
}
