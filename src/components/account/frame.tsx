import Link from 'next/link';
import type { ReactNode } from 'react';
import { SamplePlate } from '../sample-plate';

export function AccountFrame({ title, intro, children }: { title: string; intro?: ReactNode; children: ReactNode }) {
  return (
    <div className="min-h-dvh desk:grid desk:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <header className="relative bg-field gutter pt-[calc(1.25rem+env(safe-area-inset-top))] pb-5 text-on-field desk:grid desk:place-items-center desk:p-11">
        <Link href="/" className="text-2xl font-bold tracking-tight desk:absolute desk:top-11 desk:left-11">
          Thali
        </Link>
        <div aria-hidden="true" className="hidden w-full max-w-[27rem] desk:block">
          <SamplePlate />
        </div>
      </header>
      <main className="gutter py-9 desk:flex desk:flex-col desk:justify-center desk:px-[clamp(3rem,8vw,7rem)]">
        <div className="w-full max-w-md">
          <h1 className="text-4xl leading-[1.05] font-semibold tracking-tight">{title}</h1>
          {intro && <p className="mt-2 text-mute">{intro}</p>}
          <div className="mt-6">{children}</div>
        </div>
      </main>
    </div>
  );
}
