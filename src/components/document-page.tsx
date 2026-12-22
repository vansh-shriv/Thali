import Link from 'next/link';
import { connection } from 'next/server';
import { Suspense, type ReactNode } from 'react';
import { env } from '../server/env';

/** Frame for the privacy notice and the terms */
export function DocumentPage({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <>
      <header className="bg-field gutter pt-[calc(1.25rem+env(safe-area-inset-top))] pb-5 text-on-field">
        <Link href="/" className="text-2xl font-bold tracking-tight">
          Thali
        </Link>
      </header>
      <main className="mx-auto max-w-2xl gutter pt-10 pb-20 [&_h2]:mt-9 [&_h2]:mb-2 [&_h2]:text-xl [&_h2]:font-semibold [&_li]:mt-1.5 [&_p]:mt-3 [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:pl-5">
        <h1 className="text-4xl leading-tight font-semibold tracking-tight">{title}</h1>
        <p className="text-mute">Last changed {updated}</p>
        {children}
        <h2>Contact</h2>
        <Suspense fallback={<p>Write to whoever runs this copy of Thali.</p>}>
          <Contact />
        </Suspense>
      </main>
    </>
  );
}

async function Contact() {
  await connection();
  const email = env.contactEmail;
  if (!email) return <p>Write to whoever runs this copy of Thali.</p>;
  return (
    <p>
      Write to{' '}
      <a href={`mailto:${email}`} className="underline underline-offset-2">
        {email}
      </a>
      .
    </p>
  );
}
