'use client';

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type WheelEvent } from 'react';
import { CENTRED, drawView, placeShot, takeShot, type View } from '../../client/body/booth';
import { makeReel } from '../../client/body/moments';
import type { PoseId } from '../../client/body/poses';
import type { NewShots } from '../../client/body/session';
import { photoSettings } from '../../client/body/settings';
import { Button, cx, IconButton } from '../ui';
import {
  isPhone,
  Lines,
  Outline,
  ROUND,
  Side,
  SIDE,
  Sides,
  STAGE_BUTTON,
  StageBottom,
  StageFoot,
  StageTitle,
  StageTop,
  StageWords,
} from './parts';

const CORNER = 'absolute bottom-[7.5%] rounded-full bg-[#0f1612]/70';
type Point = [x: number, y: number];
const clamp = (x: number, low: number, high: number) => Math.max(low, Math.min(high, x));
const [SMALLEST, LARGEST] = [0.5, 4];
const ARROWS: Record<string, Point> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

const move = (view: View, x: number, y: number): View => ({
  ...view,
  x: clamp(view.x + x, -2, 2),
  y: clamp(view.y + y, -2, 2),
});
/** Zooms around a point, which is given as parts of the frame from its middle */
function zoom(view: View, by: number, [x, y]: Point = [0, 0]): View {
  const next = clamp(view.zoom * by, SMALLEST, LARGEST);
  const k = next / view.zoom;
  return { zoom: next, x: clamp(x + (view.x - x) * k, -2, 2), y: clamp(y + (view.y - y) * k, -2, 2) };
}

/** A photo that is not in the outline yet. Without a `view` it starts where the one before it was put. */
export type NewPhoto = { pose: PoseId; source: Blob; picture: HTMLImageElement; view?: View };
/** A video, and for each side the moment that shows it */
export type NewFilm = { video: HTMLVideoElement; moments: { pose: PoseId; time: number }[] };
type Step = { photo?: NewPhoto; time?: number; view?: View };

/**
 * Moves and zooms pictures until the body fits the outline, so that photos from any camera line up with the others. For a
 * video, which is one picture that never moved, that is done once for all sides, and each side can have another moment.
 */
export function Aligner({
  photos = [],
  film,
  onDone,
  onClose,
}: {
  photos?: NewPhoto[];
  film?: NewFilm;
  onDone: (shots: NewShots) => void;
  onClose: () => void;
}) {
  const [phone] = useState(isPhone);
  const poses = (film?.moments ?? photos).map(({ pose }) => pose);
  const several = poses.length > 1;
  const [steps, setSteps] = useState<Step[]>(() => {
    const start = (several && photoSettings.get().fit) || CENTRED;
    return film
      ? film.moments.map(({ time }) => ({ time, view: start }))
      : photos.map((photo, i) => ({ photo, view: photo.view ?? (i ? undefined : start) }));
  });
  const [at, setAt] = useState(0);
  const [busy, setBusy] = useState(false);
  /** Goes up whenever the video shows another moment */
  const [shown, setShown] = useState(0);
  const [show] = useState(() => film && makeReel(film.video, () => setShown((n) => n + 1)));
  const canvas = useRef<HTMLCanvasElement>(null);
  const fingers = useRef(new Map<number, Point>());

  const { photo, time, view = CENTRED } = steps[at];
  useEffect(() => {
    if (time !== undefined) void show?.(time);
  }, [show, time]);
  const picture = photo?.picture ?? film!.video;
  useEffect(() => {
    const size =
      picture instanceof HTMLVideoElement
        ? ([picture.videoWidth, picture.videoHeight] as const)
        : ([picture.naturalWidth, picture.naturalHeight] as const);
    if (size[0]) drawView(canvas.current!, picture, ...size, view);
  }, [picture, view, shown]);

  const change = (by: (view: View) => View) =>
    setSteps((all) => all.map((step, i) => (film || i === at ? { ...step, view: by(step.view ?? CENTRED) } : step)));
  const setTime = (next: number) =>
    !busy &&
    setSteps((all) =>
      all.map((step, i) => (i === at ? { ...step, time: clamp(next, 0, film!.video.duration) } : step)),
    );
  const go = (to: number) => {
    if (busy) return;
    setSteps((all) => all.map((step, i) => (i === to ? { ...step, view: step.view ?? view } : step)));
    setAt(to);
  };
  // Someone turned to the left instead, or the phone saved a mirror image
  const [left, right] = [poses.indexOf('left'), poses.indexOf('right')];
  const swap = () =>
    !busy &&
    setSteps((all) =>
      all.map((step, i) => {
        const other = all[i === left ? right : i === right ? left : i];
        return i === at ? { ...other, view: other.view ?? view } : other;
      }),
    );
  const finish = async () => {
    setBusy(true);
    const shots: NewShots = {};
    let last = CENTRED;
    for (const [i, step] of steps.entries()) {
      last = step.view ?? last;
      if (step.photo) shots[poses[i]] = await placeShot(step.photo.source, last, step.photo.picture);
      else {
        await show!(step.time!);
        shots[poses[i]] = await takeShot(film!.video, last);
      }
    }
    if (several) photoSettings.set({ fit: steps[0].view });
    onDone(shots);
  };

  const inFrame = (frame: HTMLElement, [x, y]: Point): Point => {
    const box = frame.getBoundingClientRect();
    return [(x - box.left) / box.width - 0.5, (y - box.top) / box.height - 0.5];
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const from = fingers.current.get(e.pointerId);
    if (!from) return;
    const to: Point = [e.clientX, e.clientY];
    const other = [...fingers.current].find(([id]) => id !== e.pointerId)?.[1];
    fingers.current.set(e.pointerId, to);
    const { width, height } = e.currentTarget.getBoundingClientRect();
    // With two fingers down, each of them moves the photo by half
    const share = other ? 0.5 : 1;
    const [x, y] = [((to[0] - from[0]) / width) * share, ((to[1] - from[1]) / height) * share];
    if (!other) return change((v) => move(v, x, y));
    const apart = (p: Point) => Math.max(20, Math.hypot(p[0] - other[0], p[1] - other[1]));
    const middle = inFrame(e.currentTarget, [(to[0] + other[0]) / 2, (to[1] + other[1]) / 2]);
    change((v) => move(zoom(v, apart(to) / apart(from), middle), x, y));
  };
  const onWheel = (e: WheelEvent<HTMLDivElement>) => {
    const middle = inFrame(e.currentTarget, [e.clientX, e.clientY]);
    change((v) => zoom(v, Math.exp(-e.deltaY / 500), middle));
  };
  const onKey = (e: KeyboardEvent) => {
    const step = ARROWS[e.key];
    if (!step) return;
    e.preventDefault();
    change((v) => move(v, step[0] / 100, step[1] / 100));
  };
  const lift = (e: PointerEvent) => void fingers.current.delete(e.pointerId);

  const sideways = left >= 0 && right >= 0 && (at === left || at === right);
  return (
    <>
      <StageTop close="Cancel" onClose={onClose}>
        {several ? (
          <Sides label="Sides">
            {poses.map((pose, i) => (
              <Side key={pose} look={i === at ? 'now' : 'on'} aria-current={i === at} onClick={() => go(i)}>
                {SIDE[pose]}
              </Side>
            ))}
          </Sides>
        ) : (
          <StageTitle>Line it up</StageTitle>
        )}
      </StageTop>
      <div className="photo-stage-middle">
        <div className="photo-frame">
          <div
            role="group"
            tabIndex={0}
            aria-label="Your photo. The arrow keys move it"
            className="absolute inset-0 cursor-grab touch-none -outline-offset-2"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              fingers.current.set(e.pointerId, [e.clientX, e.clientY]);
            }}
            onPointerMove={onMove}
            onPointerUp={lift}
            onPointerCancel={lift}
            onWheel={onWheel}
            onKeyDown={onKey}
          >
            <canvas ref={canvas} width={540} height={960} className="absolute inset-0 size-full" />
            <Outline pose={poses[at]} guide />
            <Lines />
          </div>
          {film && (
            <>
              <IconButton
                icon="minus"
                label="Zoom out"
                className={cx(CORNER, 'left-2.5')}
                onClick={() => change((v) => zoom(v, 2 ** -0.1))}
              />
              <IconButton
                icon="plus"
                label="Zoom in"
                className={cx(CORNER, 'right-2.5')}
                onClick={() => change((v) => zoom(v, 2 ** 0.1))}
              />
            </>
          )}
        </div>
      </div>
      <StageFoot>
        <StageWords>
          {film && at > 0
            ? 'Slide if another moment is better.'
            : `${phone ? 'Drag or pinch' : 'Drag and zoom'} until head and feet touch the lines.`}
          {film && at === 0 && ' Slide for a better moment.'}
          {sideways && (
            <>
              {' Facing the wrong way? '}
              <button
                type="button"
                onClick={swap}
                className="-my-2 touch-manipulation py-2 font-semibold text-[#9df0c4] underline underline-offset-3"
              >
                Swap sides
              </button>
            </>
          )}
        </StageWords>
        <div className="mx-auto flex w-full max-w-105 items-center gap-3">
          {film ? (
            <>
              <IconButton
                icon="back"
                label="A little earlier"
                className={ROUND}
                onClick={() => setTime(steps[at].time! - 0.2)}
              />
              <input
                type="range"
                aria-label="Moment in the video"
                min={0}
                max={film.video.duration}
                step={0.05}
                value={steps[at].time}
                onChange={(e) => setTime(Number(e.target.value))}
                className="h-11 min-w-0 flex-1 accent-sun"
              />
              <IconButton
                icon="forward"
                label="A little later"
                className={ROUND}
                onClick={() => setTime(steps[at].time! + 0.2)}
              />
            </>
          ) : (
            <>
              <IconButton
                icon="minus"
                label="Zoom out"
                className={ROUND}
                onClick={() => change((v) => zoom(v, 2 ** -0.1))}
              />
              <input
                type="range"
                aria-label="Zoom"
                min={-1}
                max={2}
                step={0.01}
                value={Math.log2(view.zoom)}
                onChange={(e) => {
                  const wanted = 2 ** Number(e.target.value);
                  change((v) => zoom(v, wanted / v.zoom));
                }}
                className="h-11 min-w-0 flex-1 accent-sun"
              />
              <IconButton
                icon="plus"
                label="Zoom in"
                className={ROUND}
                onClick={() => change((v) => zoom(v, 2 ** 0.1))}
              />
            </>
          )}
        </div>
      </StageFoot>
      <StageBottom>
        <Button
          tone="sun"
          className={STAGE_BUTTON}
          busy={busy}
          onClick={() => (at < steps.length - 1 ? go(at + 1) : void finish())}
        >
          {at < steps.length - 1 ? 'Next' : 'Done'}
        </Button>
      </StageBottom>
    </>
  );
}
