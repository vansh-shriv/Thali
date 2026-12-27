'use client';

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type WheelEvent } from 'react';
import { drawView, MIDDLE, type NewShots, type View } from '../../client/body/booth';
import { lineUp, match, photosOf, sizeOf, type Step } from '../../client/body/lining';
import { findBody } from '../../client/body/models';
import { makeReel } from '../../client/body/moments';
import { moveTo } from '../../client/body/person';
import type { PoseId } from '../../client/body/poses';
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
const [SMALLEST, LARGEST] = [0.3, 6];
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
type HandStep = Step & { byHand?: boolean };
/** The picture of one side, taken over by another. If the body was lined up in it, it stays lined up. */
const asPose = ({ place, sure, byHand, ...step }: HandStep, pose: PoseId): HandStep => ({
  ...step,
  pose,
  sure,
  byHand,
  place: place && (sure || byHand) ? { ...place, view: moveTo(place.view, step.pose, pose, place.part) } : place,
});

/**
 * Moves and zooms pictures by hand until the shoulders and the hips are where the outline has them, for those in which
 * they were not found, or not well. In a video each side can also have another moment.
 */
export function Aligner({
  steps: given,
  video = null,
  start = 0,
  onDone,
  onClose,
}: {
  steps: Step[];
  video?: HTMLVideoElement | null;
  /** The first one to look at */
  start?: number;
  onDone: (shots: NewShots) => void;
  onClose: () => void;
}) {
  const [phone] = useState(isPhone);
  const [steps, setSteps] = useState<HandStep[]>(given);
  const [at, setAt] = useState(start);
  const [busy, setBusy] = useState(false);
  /** Goes up whenever the video shows another moment */
  const [shown, setShown] = useState(0);
  const [show] = useState(() => video && makeReel(video, () => setShown((n) => n + 1)));
  const canvas = useRef<HTMLCanvasElement>(null);
  const fingers = useRef(new Map<number, Point>());
  const several = steps.length > 1;

  const { pose, photo, time, seen, sure, byHand, place = MIDDLE } = steps[at];
  const { view, part } = place;
  useEffect(() => {
    if (time !== undefined) void show?.(time);
  }, [show, time]);
  const picture = photo?.picture ?? video!;
  useEffect(() => {
    const size = sizeOf(picture);
    if (size[0]) drawView(canvas.current!, picture, ...size, view);
  }, [picture, view, shown]);
  // Another moment: the body has moved a little, so it is looked for again
  useEffect(() => {
    if (!video || !show || byHand || busy || time === seen) return;
    let gone = false;
    const look = async () => {
      const finder = await findBody();
      if (gone) return;
      await show(time!);
      const now = await lineUp(finder, { pose, time }, video);
      if (gone || !now.place) return;
      setSteps((all) => match(all.map((step, i) => (i === at ? { ...step, ...now } : step))));
    };
    const settled = setTimeout(() => void look().catch(() => {}), 250);
    return () => {
      gone = true;
      clearTimeout(settled);
    };
  }, [video, show, at, pose, time, seen, byHand, busy]);

  const change = (by: (view: View) => View) =>
    !busy &&
    setSteps((all) =>
      all.map((step, i) => {
        if (i !== at) return step;
        const old = step.place ?? MIDDLE;
        return { ...step, place: { ...old, view: by(old.view) }, byHand: true };
      }),
    );
  const setTime = (next: number) =>
    !busy &&
    setSteps((all) => all.map((step, i) => (i === at ? { ...step, time: clamp(next, 0, video!.duration) } : step)));
  const go = (to: number) => {
    if (busy) return;
    setSteps((all) => all.map((step, i) => (i === to ? { ...step, place: step.place ?? place } : step)));
    setAt(to);
  };
  // Someone turned to the left instead, or the phone saved a mirror image
  const [left, right] = (['left', 'right'] as const).map((id) => steps.findIndex((step) => step.pose === id));
  const swap = () =>
    !busy &&
    setSteps((all) =>
      all.map((step, i) => (i === left ? asPose(all[right], 'left') : i === right ? asPose(all[left], 'right') : step)),
    );
  const finish = async () => {
    setBusy(true);
    onDone(await photosOf(steps, video, show ?? undefined));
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
            {steps.map((step, i) => (
              <Side key={step.pose} look={i === at ? 'now' : 'on'} aria-current={i === at} onClick={() => go(i)}>
                {SIDE[step.pose]}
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
            {/* Someone who was found does not need the outline until they move the picture */}
            {(!sure || byHand) && (
              <>
                <div className="opacity-40">
                  <Outline pose={pose} part={part} guide />
                </div>
                <Lines part={part} />
              </>
            )}
          </div>
          {video && (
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
          {!sure
            ? `${phone ? 'Drag or pinch' : 'Drag and zoom'} until shoulders and hips touch the lines.`
            : video
              ? 'Slide if another moment is better.'
              : 'You were found and lined up.'}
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
          {video ? (
            <>
              <IconButton icon="back" label="A little earlier" className={ROUND} onClick={() => setTime(time! - 0.2)} />
              <input
                type="range"
                aria-label="Moment in the video"
                min={0}
                max={video.duration}
                step={0.05}
                value={time}
                onChange={(e) => setTime(Number(e.target.value))}
                className="h-11 min-w-0 flex-1 accent-sun"
              />
              <IconButton
                icon="forward"
                label="A little later"
                className={ROUND}
                onClick={() => setTime(time! + 0.2)}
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
                min={-1.7}
                max={2.5}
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
