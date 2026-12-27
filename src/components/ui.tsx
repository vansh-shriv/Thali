'use client';

import { useId, useLayoutEffect, useRef, type ButtonHTMLAttributes, type ComponentProps, type ReactNode } from 'react';
import { buttonClass, cx, type ButtonTone } from './style';
import { useDialogHost } from './toaster';

export { buttonClass, cx };

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { tone?: ButtonTone; busy?: boolean };

export function Button({ tone = 'main', busy, className, disabled, children, ...props }: ButtonProps) {
  return (
    <button
      type="button"
      className={buttonClass(tone, className)}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      {...props}
    >
      {children}
    </button>
  );
}

const ICONS = {
  back: 'M15 5l-7 7 7 7',
  forward: 'M9 5l7 7-7 7',
  close: 'M6 6l12 12M18 6L6 18',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  calendar: 'M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM4 10h16M8 3v4M16 3v4',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M17 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM11 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0z',
  today: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zM16.5 12a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0z',
  eat: 'M7 3v7a2.5 2.5 0 0 1-5 0V3M4.5 12.5V21M17 3c-2.5 1.5-3.5 4.5-3.5 7.5H17m0-7.5v18',
  move: 'M7 7v10M3.5 9.5v5M17 7v10M20.5 9.5v5M7 12h10',
  progress: 'M3 6l6 6 4-3 8 9M21 12.5V18h-5.5',
  camera:
    'M4 8h3.5L9 5.5h6L16.5 8H20a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
  picture:
    'M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM3.5 16.5l5-5 4 4 2.5-2.5 5.5 5M15.5 9.5h.01',
  film: 'M4 7h10a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1zM15 11l6-3.5v9L15 13',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  play: 'M8 5v14l11-7z',
  pause: 'M8.5 6v12M15.5 6v12',
  eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  flip: 'M4 11a8 8 0 0 1 13.6-4.6L20 8.8M20 4v4.8h-4.8M20 13a8 8 0 0 1-13.6 4.6L4 15.2M4 20v-4.8h4.8',
  turn: 'M19.4 13.5A7.6 7.6 0 1 1 17.5 6.7l3 2.8M20.5 4.5v5h-5',
  level: 'M2.5 12h5M16.5 12h5M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z',
  mic: 'M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21',
} as const;
export type IconName = keyof typeof ICONS;

export function Icon({ name, className }: { name: IconName; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={cx('size-5.5 flex-none fill-none stroke-current stroke-[1.8]', className)}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={ICONS[name]} />
    </svg>
  );
}

export function IconButton({
  icon,
  label,
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { icon: IconName; label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      className={cx(
        'grid size-11 flex-none touch-manipulation place-items-center rounded-[10px] disabled:opacity-30',
        className,
      )}
      {...props}
    >
      <Icon name={icon} />
    </button>
  );
}

export function PlusButton({ label, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      className="grid size-11 flex-none touch-manipulation place-items-center rounded-full bg-soft"
      {...props}
    >
      <Icon name="plus" className="size-5" />
    </button>
  );
}

export function Chip({ on, className, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { on?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      className={cx(
        'min-h-11 touch-manipulation rounded-full px-3.5 text-[15px] font-medium',
        on ? 'bg-act text-on-act' : 'bg-soft',
        className,
      )}
      {...props}
    />
  );
}

export function Segmented<T extends string | number>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex gap-1 rounded-xl bg-soft p-[3px]">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={cx(
            'min-h-10.5 flex-1 touch-manipulation rounded-[9px] px-1 text-[15px] leading-tight',
            o.value === value ? 'bg-thumb font-semibold' : 'font-medium',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

type FieldProps = Omit<ComponentProps<'input'>, 'onChange' | 'value'> & {
  label: string;
  hint?: string;
  value: string;
  onValue: (value: string) => void;
  invalid?: boolean;
};

export function Field({ label, hint, onValue, invalid, className, ...props }: FieldProps) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">
        {label}
      </label>
      <input
        id={id}
        className="field-input"
        aria-invalid={invalid || undefined}
        aria-describedby={hint ? `${id}-hint` : undefined}
        onChange={(e) => onValue(e.target.value)}
        {...props}
      />
      {hint && (
        <p id={`${id}-hint`} className="mt-1.5 text-sm text-mute">
          {hint}
        </p>
      )}
    </div>
  );
}

/** A number typed on a phone keypad. Text rather than type="number", so that "84,5" works and scrolling never changes it. */
export const NumberField = (props: FieldProps & { whole?: boolean }) => {
  const { whole, ...rest } = props;
  return <Field type="text" inputMode={whole ? 'numeric' : 'decimal'} autoComplete="off" {...rest} />;
};
/** Reads a typed number. An empty or unreadable box is NaN. */
export const readNumber = (text: string) => (text.trim() === '' ? NaN : Number(text.trim().replace(',', '.')));

export function SelectField<T extends string | number>({
  label,
  value,
  options,
  onValue,
  className,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onValue: (value: T) => void;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">
        {label}
      </label>
      <select
        id={id}
        className="field-input"
        value={String(value)}
        onChange={(e) => onValue(options.find((o) => String(o.value) === e.target.value)!.value)}
      >
        {options.map((o) => (
          <option key={o.value} value={String(o.value)}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export function Bar({
  value,
  tone = 'act',
  className,
}: {
  value: number;
  tone?: 'act' | 'mute' | 'bad' | 'sun';
  className?: string;
}) {
  const color = { act: 'bg-act', mute: 'bg-mute', bad: 'bg-bad', sun: 'bg-sun' }[tone];
  return (
    <div aria-hidden="true" className={cx('h-1.5 overflow-hidden rounded-full', className ?? 'bg-soft')}>
      <div
        className={cx('h-full rounded-full transition-[width] duration-500', color)}
        style={{ width: `${Math.max(0, Math.min(100, value * 100))}%` }}
      />
    </div>
  );
}

export const ErrorText = ({ children }: { children?: ReactNode }) => (
  <p role="alert" className={cx('font-medium text-bad', !children && 'hidden')}>
    {children}
  </p>
);

/**
 * A panel over the page: from the bottom on a phone, centred on a larger screen. It is a native dialog, so focus stays
 * inside, Escape and the Android back gesture close it, and the page behind cannot be reached.
 */
export function Sheet({
  title,
  onClose,
  footer,
  tall,
  wide,
  children,
}: {
  title: string;
  onClose: () => void;
  footer?: ReactNode;
  tall?: boolean;
  /** Room for two columns on a computer */
  wide?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const setHost = useDialogHost();

  // A layout effect, because its cleanup runs while the dialog is still in the page. Closing it then hands focus back to
  // the button that opened it; once React has removed the dialog, the browser no longer does that.
  useLayoutEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
    setHost(dialog);
    // Typing straight away is right with a mouse and keyboard; on a phone it would cover the list with a keyboard
    if (window.matchMedia('(hover: hover) and (pointer: fine)').matches)
      dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    const page = document.documentElement;
    const before = page.style.overflow;
    page.style.overflow = 'hidden';
    return () => {
      page.style.overflow = before;
      setHost(null);
      dialog.close();
    };
  }, [setHost]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        // It also arrives here from a dialog on top of this one, and from a file box when no file was chosen
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className={cx(
        'fixed m-0 max-h-[92dvh] w-full max-w-none flex-col overflow-hidden bg-paper p-0 text-ink open:flex',
        'inset-x-0 top-auto bottom-0 rounded-t-[18px] sm:inset-0 sm:m-auto sm:rounded-[18px]',
        wide ? 'sm:w-[min(51rem,100vw)]' : 'sm:w-[35rem]',
        tall ? 'h-[92dvh] sm:h-[min(47rem,92dvh)]' : 'sm:h-fit',
      )}
    >
      <div className="flex flex-none items-center gap-2 pt-3 pr-2 pb-2 pl-5">
        <h2 id={titleId} className="flex-1 text-xl leading-tight font-semibold tracking-tight">
          {title}
        </h2>
        <IconButton icon="close" label="Close" onClick={onClose} />
      </div>
      <div className="flex-1 overflow-y-auto overscroll-contain px-5 pt-1 pb-6">{children}</div>
      {footer && (
        <div className="flex flex-none gap-2.5 border-t border-line px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          {footer}
        </div>
      )}
    </dialog>
  );
}
