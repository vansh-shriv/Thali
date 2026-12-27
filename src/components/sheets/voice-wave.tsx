import { cx } from '../style';

/** Minutes and seconds, as on a voice message */
export const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

/** How loud a voice was, as bars. `whole` spreads all of it over the width; without that, the newest come in on the right. */
export function VoiceWave({
  levels,
  bars,
  whole,
  className,
}: {
  levels: number[];
  bars: number;
  whole?: boolean;
  className?: string;
}) {
  const step = levels.length / bars;
  const shown = Array.from({ length: bars }, (_, i) =>
    whole
      ? Math.max(
          0,
          ...levels.slice(Math.floor(i * step), Math.max(Math.floor((i + 1) * step), Math.floor(i * step) + 1)),
        )
      : (levels[levels.length - bars + i] ?? 0),
  );
  return (
    <span
      aria-hidden="true"
      className={cx(
        'flex h-7 items-center overflow-hidden',
        whole ? 'justify-between' : 'justify-end gap-[3px]',
        className,
      )}
    >
      {shown.map((level, i) => (
        <span
          key={i}
          className="w-[3px] flex-none rounded-full bg-current"
          style={{ height: `${Math.round(11 + 89 * level)}%` }}
        />
      ))}
    </span>
  );
}
