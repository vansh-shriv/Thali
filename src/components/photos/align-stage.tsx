'use client';

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type WheelEvent } from 'react';
import { drawView, type View } from '../../client/body/booth';
import type { PoseId } from '../../client/body/poses';
import { Button, IconButton } from '../ui';
import { isPhone, Lines, Outline, Stage } from './parts';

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

/** Moves and zooms a photo until the body fits the outline, so that photos from any camera line up with the others */
export function AlignStage({
  pose,
  picture,
  initial,
  onDone,
  onClose,
}: {
  pose: PoseId;
  picture: HTMLImageElement;
  initial: View;
  onDone: (view: View) => void;
  onClose: () => void;
}) {
  const [phone] = useState(isPhone);
  const [view, setView] = useState(initial);
  const canvas = useRef<HTMLCanvasElement>(null);
  const fingers = useRef(new Map<number, Point>());

  useEffect(() => {
    drawView(canvas.current!, picture, picture.naturalWidth, picture.naturalHeight, view);
  }, [picture, view]);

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
    if (!other) return setView((v) => move(v, x, y));
    const apart = (p: Point) => Math.max(20, Math.hypot(p[0] - other[0], p[1] - other[1]));
    const middle = inFrame(e.currentTarget, [(to[0] + other[0]) / 2, (to[1] + other[1]) / 2]);
    setView((v) => move(zoom(v, apart(to) / apart(from), middle), x, y));
  };
  const onWheel = (e: WheelEvent<HTMLDivElement>) => {
    const at = inFrame(e.currentTarget, [e.clientX, e.clientY]);
    setView((v) => zoom(v, Math.exp(-e.deltaY / 500), at));
  };
  const onKey = (e: KeyboardEvent) => {
    const step = ARROWS[e.key];
    if (!step) return;
    e.preventDefault();
    setView((v) => move(v, step[0] / 100, step[1] / 100));
  };
  const lift = (e: PointerEvent) => void fingers.current.delete(e.pointerId);

  return (
    <Stage label="Line it up" onClose={onClose}>
      <div className="flex items-center gap-2">
        <IconButton icon="close" label="Cancel" onClick={onClose} />
        <h2 className="flex-1 text-xl font-semibold">Line it up</h2>
        <Button tone="sun" className="rounded-full" onClick={() => onDone(view)}>
          Done
        </Button>
      </div>
      <div className="photo-stage-middle">
        <div
          role="group"
          tabIndex={0}
          aria-label="Your photo. The arrow keys move it"
          className="photo-frame cursor-grab touch-none"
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
          <Outline pose={pose} guide />
          <Lines />
        </div>
      </div>
      <p className="mx-auto min-h-12 max-w-[44ch] text-center text-balance">
        {phone
          ? 'Drag and pinch until the head and feet touch the lines.'
          : 'Drag it, and zoom with the slider, until the head and feet touch the lines.'}
      </p>
      <div className="mx-auto flex min-h-13 w-full max-w-105 items-center gap-2">
        <IconButton icon="minus" label="Zoom out" onClick={() => setView((v) => zoom(v, 2 ** -0.1))} />
        <input
          type="range"
          aria-label="Zoom"
          min={-1}
          max={2}
          step={0.01}
          value={Math.log2(view.zoom)}
          onChange={(e) => {
            const wanted = 2 ** Number(e.target.value);
            setView((v) => zoom(v, wanted / v.zoom));
          }}
          className="h-11 min-w-0 flex-1 accent-sun"
        />
        <IconButton icon="plus" label="Zoom in" onClick={() => setView((v) => zoom(v, 2 ** 0.1))} />
      </div>
    </Stage>
  );
}
