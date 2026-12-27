'use client';

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type ReactNode,
  type Ref,
} from 'react';
import { down, HIPS, poseOf, SHOULDERS, WINDOW, type Part, type PoseId } from '../../client/body/poses';
import { photoSettings } from '../../client/body/settings';
import { useApp } from '../app-provider';
import { cx } from '../style';
import { IconButton } from '../ui';

/** Short names for where there is little room */
export const SIDE: Record<PoseId, string> = { front: 'Front', left: 'Left', back: 'Back', right: 'Right' };
export const WITH_YEAR: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' };
export const SHORT: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' };
export const count = (n: number, one: string) => `${n.toLocaleString('en-IN')} ${one}${n === 1 ? '' : 's'}`;
export const megabytes = (bytes: number) =>
  `${Math.max(0.1, bytes / 1048576).toLocaleString('en-IN', { maximumFractionDigits: bytes < 1e7 ? 1 : 0 })} MB`;
export const isPhone = () => window.matchMedia('(pointer: coarse)').matches;

export const usePhotoSettings = () =>
  useSyncExternalStore(photoSettings.subscribe, photoSettings.get, photoSettings.get);

/** The figure of a side. As a guide for lining up, everything around it is darker. */
export function Outline({ pose, guide, part = 'upper' }: { pose: PoseId; guide?: boolean; part?: Part }) {
  const { body, inside, flip } = poseOf(pose);
  const { x, y, w, h } = WINDOW[part];
  return (
    <svg
      viewBox={`${x} ${y} ${w} ${h}`}
      aria-hidden="true"
      className="absolute inset-0 size-full fill-none stroke-current stroke-[1.1]"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <g transform={flip ? 'matrix(-1 0 0 1 90 0)' : undefined}>
        {guide && (
          <path d={`M0 0H90V160H0Z${body}`} fillRule="evenodd" className="fill-[#08120d] stroke-none opacity-50" />
        )}
        <path d={body} />
        {inside && <path d={inside} strokeOpacity={0.5} />}
      </g>
    </svg>
  );
}
/** Where the shoulders and the hips belong */
export const Lines = ({ part }: { part: Part }) =>
  [
    { at: SHOULDERS, label: 'Shoulders' },
    { at: HIPS, label: 'Hips' },
  ].map(({ at, label }) => (
    <span
      key={label}
      style={{ top: `${down(at, part) * 100}%` }}
      className="photo-mark pointer-events-none absolute inset-x-0 border-t-[1.5px] border-dashed border-white/55 px-2.5 py-1 text-xs leading-tight font-medium"
    >
      {label}
    </span>
  ));

type PictureProps = { alt: string; className?: string; style?: CSSProperties };

/** A photo that is in memory. Its address is given back when it leaves the screen. */
export function BlobPhoto({ blob, alt, className, style }: PictureProps & { blob: Blob }) {
  const image = useRef<HTMLImageElement>(null);
  useLayoutEffect(() => {
    const url = URL.createObjectURL(blob);
    image.current!.src = url;
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  // eslint-disable-next-line @next/next/no-img-element -- it is on this device, so there is nothing to optimise
  return <img ref={image} alt={alt} draggable={false} className={className} style={style} />;
}
/** A photo from the library, read when it comes on the screen */
export function StoredPhoto({ date, pose, ...props }: PictureProps & { date: string; pose: PoseId }) {
  const { photos } = useApp();
  const [blob, setBlob] = useState<Blob>();
  useEffect(() => {
    let gone = false;
    photos.get(date, pose).then(
      (photo) => !gone && setBlob(photo),
      () => {},
    );
    return () => {
      gone = true;
    };
  }, [photos, date, pose]);
  return blob && <BlobPhoto blob={blob} {...props} />;
}

/**
 * Fills the screen, above the panel that opened it. Like the panels it is a native dialog, so Escape and the Android back
 * gesture close it. With `full` the picture fills it as well, and everything else lies on top.
 */
export function Stage({
  label,
  full,
  onClose,
  children,
}: {
  label: string;
  full?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
    // Without this the close button has the focus, and some phones draw a ring around it
    dialog.focus({ preventScroll: true });
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={label}
      tabIndex={-1}
      data-full={full || undefined}
      onCancel={(e) => {
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        onClose();
      }}
      className="photo-stage on-field"
    >
      {children}
    </dialog>
  );
}

/**
 * What a camera sees, or a photo, with the boundary of the body drawn over it. Both have the same shape, so they are cut in
 * the same way when they fill the screen.
 */
export const Lens = ({
  shape,
  mirrored,
  over,
  picture,
  children,
}: {
  /** How wide the picture is for its height */
  shape: number;
  mirrored?: boolean;
  over: Ref<HTMLCanvasElement>;
  picture: ReactNode;
  children?: ReactNode;
}) => (
  <div className="photo-stage-middle">
    <div className="photo-frame" style={{ '--shape': shape } as CSSProperties}>
      <div className={cx('photo-lens', mirrored && '-scale-x-100')}>
        {picture}
        <canvas ref={over} aria-hidden="true" />
      </div>
      {children}
    </div>
  </div>
);

/** The top of a full screen: a way out, and the sides or a title */
export const StageTop = ({ close, onClose, children }: { close: string; onClose: () => void; children: ReactNode }) => (
  <div className="flex items-center gap-2">
    <IconButton icon="close" label={close} onClick={onClose} />
    {children}
  </div>
);
export const StageTitle = ({ children }: { children: ReactNode }) => (
  <h2 className="flex-1 text-xl font-semibold">{children}</h2>
);
export const Sides = ({ label, children }: { label: string; children: ReactNode }) => (
  <div role="group" aria-label={label} className="flex flex-1 justify-center gap-1.5 pr-[clamp(0px,100vw-340px,52px)]">
    {children}
  </div>
);
const SIDE_LOOK = {
  now: 'bg-[#9df0c4] font-semibold text-[#0f1612]',
  on: 'bg-white/18',
  done: 'bg-white/18 text-[#9df0c4]',
  off: 'text-white/60 line-through',
};
export const Side = ({
  look,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { look: keyof typeof SIDE_LOOK }) => (
  <button
    type="button"
    className={cx(
      'flex min-h-10 flex-none touch-manipulation items-center gap-1 rounded-full px-[clamp(8px,2.8vw,12px)] text-sm font-medium',
      SIDE_LOOK[look],
    )}
    {...props}
  />
);
/** What to do, with one row of controls below it. It keeps its height, or the picture above would jump. */
export const StageFoot = ({ children }: { children: ReactNode }) => (
  <div className="photo-stage-foot grid min-h-27 content-center gap-2.5">{children}</div>
);
export const StageWords = ({ large, children }: { large?: boolean; children: ReactNode }) => (
  <p
    role="status"
    className={cx('mx-auto max-w-[44ch] text-center text-balance', large ? 'text-[19px] leading-snug' : 'min-h-12')}
  >
    {children}
  </p>
);
/** The main button in the middle, within reach of a thumb */
export const StageBottom = ({ children }: { children?: ReactNode }) => (
  <div className="mx-auto grid min-h-13 w-full max-w-105 grid-cols-[1fr_auto_1fr] items-center justify-items-center gap-3">
    {children}
  </div>
);
/** Two buttons next to each other instead */
export const StagePair = ({ children }: { children: ReactNode }) => (
  <div className="flex min-h-13 justify-center gap-3">{children}</div>
);
export const STAGE_BUTTON = 'col-start-2 min-h-13 min-w-34 rounded-full';
export const ROUND = 'size-12 rounded-full bg-white/18';
