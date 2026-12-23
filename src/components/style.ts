/** Joins class names, leaving out the empty ones */
export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ');

const TONES = {
  main: 'bg-act text-on-act px-4.5',
  soft: 'bg-soft text-ink px-4.5',
  sun: 'bg-sun text-steel-ink px-4.5',
  plain: 'text-act px-1.5',
  'plain-on-field': 'text-on-field px-1.5',
  bad: 'bg-soft text-bad px-4.5',
  google: 'border border-google-line bg-google text-on-google px-4.5',
} as const;
export type ButtonTone = keyof typeof TONES;

/** The look of a button, also for links. It is outside ui.tsx so that server components can use it. */
export const buttonClass = (tone: ButtonTone = 'main', className?: string) =>
  cx(
    'inline-flex min-h-11 touch-manipulation items-center justify-center rounded-[10px] text-center font-semibold select-none disabled:opacity-50',
    TONES[tone],
    className,
  );
