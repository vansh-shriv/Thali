'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useApp, useData } from '../app-provider';
import { useToast } from '../toaster';
import { PlanForm } from './plan-form';

export function SetupView() {
  const { store, today } = useApp();
  const { log } = useData();
  const router = useRouter();
  const toast = useToast();
  return (
    <div className="mx-auto max-w-xl gutter pt-[calc(2rem+env(safe-area-inset-top))] pb-16">
      <h1 className="text-4xl leading-[1.05] font-semibold tracking-tight">Set up your plan</h1>
      <p className="mt-2 mb-6 text-mute">
        Your calories and protein are worked out as you type. You can change any of this later, or{' '}
        <Link href="/settings#data" className="underline underline-offset-2">
          restore a backup
        </Link>
        .
      </p>
      <PlanForm
        profile={null}
        today={today}
        submit="Start my plan"
        onSubmit={(plan) => {
          void store.change([
            { entity: 'profile', key: 'me', patch: { ...plan, startDate: today, checkedOn: null, swaps: {} } },
            ...(log[today]?.weight
              ? []
              : [{ entity: 'day' as const, key: today, patch: { weight: plan.startWeight } }]),
          ]);
          toast('Your plan is ready');
          router.replace('/today');
        }}
      />
      <p className="mt-6 text-sm text-mute">
        General guidance for healthy adults, not medical advice. If you are pregnant or breastfeeding, take medicine for
        diabetes, or have had an eating disorder, see a doctor before using a calorie target.
      </p>
    </div>
  );
}
