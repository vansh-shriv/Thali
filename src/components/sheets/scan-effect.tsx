import type { CSSProperties } from 'react';
import type { PhotoReading } from '../../client/photo-reading';
import { cx } from '../style';

const MEAL = ['Finding each food', 'Judging the portions', 'Adding up the nutrients'];
/** How long the line takes from top to bottom, in milliseconds. The same number is in globals.css. */
export const SWEEP = 1500;

/**
 * Plays over a photo while it is being read. A line sweeps up and down and lights the photo's own outlines; rings close
 * in on the food as the line reaches it. `over` fades it out, and `onGone` says when it can be removed.
 */
export function ScanEffect({
  reading,
  steps = MEAL,
  over,
  onGone,
}: {
  reading: PhotoReading;
  /** Three things it says it is doing, one after the other */
  steps?: string[];
  over: boolean;
  onGone: () => void;
}) {
  const { width, height, outlines, spots } = reading;
  const lines = (
    <span className="scan-trail">
      <canvas width={width} height={height} ref={(canvas) => canvas?.getContext('2d')!.putImageData(outlines, 0, 0)} />
    </span>
  );
  return (
    <div
      aria-hidden="true"
      className={cx('scan', over && 'scan-over')}
      onTransitionEnd={(e) => e.target === e.currentTarget && onGone()}
    >
      <span className="scan-line">{lines}</span>
      <span className="scan-line scan-back">{lines}</span>
      <svg viewBox={`0 0 ${width} ${height}`}>
        {spots.map(({ x, y, r }) => (
          // The line eases in and out, so it reaches height y after acos(1 - 2y) / pi of a sweep
          <g key={`${x},${y}`} style={{ '--at': Math.acos(1 - (2 * y) / height) / Math.PI } as CSSProperties}>
            <circle cx={x} cy={y} r={r} pathLength={100} />
            <circle cx={x} cy={y} r={2.5} />
          </g>
        ))}
      </svg>
      <p>
        {steps.map((step) => (
          <span key={step}>{step}</span>
        ))}
      </p>
      <i />
      <i />
      <i />
      <i />
    </div>
  );
}
