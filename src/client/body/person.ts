import type { View } from './booth';
import { across, HIPS, SHOULDERS, WINDOW, type Part, type PoseId } from './poses';

/**
 * Finds a person in a picture, on this device: no picture leaves it. Two small public models do the seeing. MoveNet gives
 * the joints of a body, and Selfie Segmentation its shape. What to make of that is decided here.
 */

type Point = [x: number, y: number];
/** Where a joint is, in parts of the picture, and how sure that is, from 0 to 1 */
export type Joint = [x: number, y: number, sure: number];
/** The places of the joints in MoveNet's answer */
const [NOSE, LEFT_EAR, RIGHT_EAR] = [0, 3, 4];
const [LEFT_SHOULDER, RIGHT_SHOULDER, LEFT_HIP, RIGHT_HIP] = [5, 6, 11, 12];
const [LEFT_ANKLE, RIGHT_ANKLE] = [15, 16];
const SURE = 0.3;

/** What someone has to do so that at least their upper body is in the picture. `good` means nothing. */
export type Advice = 'nobody' | 'back' | 'down' | 'up' | 'middle' | 'closer' | 'good';
export type Person = {
  advice: Advice;
  /** The middle between the shoulders and between the hips, in parts of the picture. They are there when the advice is good. */
  shoulders: Point | null;
  hips: Point | null;
  /** How much of the body is in the picture */
  part: Part;
};

/** The middle of a left and a right joint, or the one that is seen when the other is hidden */
function middle(joints: Joint[], left: number, right: number): Point | null {
  const [a, b] = [joints[left], joints[right]];
  if (Math.max(a[2], b[2]) < SURE) return null;
  if (Math.min(a[2], b[2]) < SURE / 2) return a[2] > b[2] ? [a[0], a[1]] : [b[0], b[1]];
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
}

/** Makes sense of the joints in a picture of this width and height */
export function readPerson(joints: Joint[], width: number, height: number): Person {
  const seen = (at: number) => joints[at][2] >= SURE;
  const [shoulders, hips] = [middle(joints, LEFT_SHOULDER, RIGHT_SHOULDER), middle(joints, LEFT_HIP, RIGHT_HIP)];
  const heads = [NOSE, LEFT_EAR, RIGHT_EAR].filter(seen).map((at) => joints[at][1]);
  const head = heads.length ? Math.min(...heads) : null;
  const say = (advice: Advice, part: Part = 'upper'): Person => ({ advice, shoulders, hips, part });

  // A joint that is outside is often guessed to be right at the edge. Below the hips there has to be some more of the
  // body, since the photo goes on until the thighs.
  const [top, bottom] = [shoulders && shoulders[1] > 0.03, hips && hips[1] < 0.9];
  if (!top && !bottom) return say(head === null ? 'nobody' : 'back');
  // With room to spare on the other side, the phone only has to be tilted
  if (!bottom) return say(head !== null && head > 0.3 ? 'down' : 'back');
  if (!top) return say(hips![1] < 0.7 ? 'up' : 'back');
  const torso = Math.hypot((hips![0] - shoulders![0]) * width, (hips![1] - shoulders![1]) * height);
  const half = (torso * 0.32) / width;
  const centre = (shoulders![0] + hips![0]) / 2;
  if (centre - half < 0 || centre + half > 1) return say('middle');
  if (torso < Math.min(height, (width * 16) / 9) * 0.13) return say('closer');
  const feet = [LEFT_ANKLE, RIGHT_ANKLE].some((at) => seen(at) && joints[at][1] < 0.96);
  return say('good', feet && head !== null && head > 0.03 ? 'whole' : 'upper');
}

/**
 * Where to put a picture so that the shoulders and the hips are where the outline has them. The length of the back does
 * not change when someone loses weight, so photos from any distance come out equally large.
 */
export function placePerson(
  { shoulders, hips }: { shoulders: Point; hips: Point },
  pose: PoseId,
  part: Part,
  width: number,
  height: number,
): View {
  const { x, y, w, h } = WINDOW[part];
  const torso = Math.hypot((hips[0] - shoulders[0]) * width, (hips[1] - shoulders[1]) * height);
  // Everything below is in parts of the photo's height, which is 1, so its width is 9 / 16
  const scale = (HIPS - SHOULDERS) / h / torso;
  const wide = 9 / 16;
  const at = [(shoulders[0] + hips[0]) / 2, (shoulders[1] + hips[1]) / 2];
  const wanted = [((across(pose) - x) / w) * wide, ((SHOULDERS + HIPS) / 2 - y) / h];
  return {
    zoom: scale / Math.max(wide / width, 1 / height),
    x: (wanted[0] - wide / 2 - (at[0] - 0.5) * width * scale) / wide,
    y: wanted[1] - 0.5 - (at[1] - 0.5) * height * scale,
  };
}

/** The same for a photo of one side that turns out to be another one, where the body stands a little more to the left or right */
export const moveTo = (view: View, from: PoseId, to: PoseId, part: Part): View => ({
  ...view,
  x: view.x + (across(to) - across(from)) / WINDOW[part].w,
});

/** The shape of a body, as the model gives it: for each point of a small square, how likely it is part of a person */
export type Shape = Float32Array;
export const FINE = 256;

/**
 * Turns a shape into lines around it, in parts of the picture. Only what hangs together with the body in the middle of
 * `around` counts, so nobody in the background gets a line. Holes, such as between an arm and the waist, have their own.
 */
export function outline(shape: Shape, around: Point): Point[][] {
  const N = FINE + 2;
  // One empty row all around closes the lines where the body leaves the picture
  const inside = new Uint8Array(N * N);
  const start = nearest(shape, around);
  if (start < 0) return [];
  const open = [start];
  inside[at(start)] = 1;
  while (open.length) {
    const here = open.pop()!;
    const [x, y] = [here % FINE, Math.floor(here / FINE)];
    for (const next of [x > 0 && here - 1, x < FINE - 1 && here + 1, y > 0 && here - FINE, y < FINE - 1 && here + FINE])
      if (next !== false && shape[next] > 0.5 && !inside[at(next)]) {
        inside[at(next)] = 1;
        open.push(next);
      }
  }
  // How far inside a point is. Points of others are as good as empty.
  const value = (x: number, y: number) => {
    const i = y * N + x;
    if (x < 1 || y < 1 || x > FINE || y > FINE) return 0;
    const v = shape[(y - 1) * FINE + x - 1];
    return inside[i] ? v : Math.min(v, 0.49);
  };

  // Walks along the border between inside and outside, always with the inside on its right
  const lines: Point[][] = [];
  const passed = new Uint8Array(N * N);
  for (let y = 1; y <= FINE; y++)
    for (let x = 1; x <= FINE; x++) {
      const i = y * N + x;
      if (!inside[i] || inside[i - N] || passed[i]) continue;
      const line: Point[] = [];
      let [px, py, way] = [x, y, 0];
      do {
        // `way` is the side of the point that is outside: 0 above, 1 right, 2 below, 3 left
        if (way === 0) passed[py * N + px] = 1;
        const [ox, oy] = STEPS[way];
        const [v, o] = [value(px, py), value(px + ox, py + oy)];
        const cut = Math.max(0, Math.min(1, (v - 0.5) / Math.max(0.01, v - o)));
        line.push([(px - 0.5 + ox * cut) / FINE, (py - 0.5 + oy * cut) / FINE]);
        const [ax, ay] = STEPS[(way + 1) % 4];
        if (!inside[(py + ay) * N + px + ax]) way = (way + 1) % 4;
        else {
          px += ax;
          py += ay;
          if (inside[(py + oy) * N + px + ox]) {
            px += ox;
            py += oy;
            way = (way + 3) % 4;
          }
        }
      } while (px !== x || py !== y || way !== 0);
      if (line.length > 40) lines.push(calm(line));
    }
  return lines;
}
/** Up, right, down and left */
const STEPS = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];
/** From a place in the shape to the same place with an empty row around it */
const at = (i: number) => (Math.floor(i / FINE) + 1) * (FINE + 2) + (i % FINE) + 1;
/** The point inside the shape that is closest to this one, looking outward in rings */
function nearest(shape: Shape, [x, y]: Point): number {
  const [cx, cy] = [x, y].map((v) => Math.max(0, Math.min(FINE - 1, Math.round(v * FINE - 0.5))));
  for (let ring = 0; ring < FINE / 6; ring++)
    for (let dy = -ring; dy <= ring; dy++)
      for (let dx = -ring; dx <= ring; dx += Math.abs(dy) === ring ? 1 : 2 * ring || 1) {
        const [px, py] = [cx + dx, cy + dy];
        if (px >= 0 && py >= 0 && px < FINE && py < FINE && shape[py * FINE + px] > 0.5) return py * FINE + px;
      }
  return -1;
}
/** Takes the steps out of a line, and most of its points */
function calm(line: Point[]): Point[] {
  const out: Point[] = [];
  for (let i = 0; i < line.length; i += 3) {
    let [x, y] = [0, 0];
    for (let k = -4; k <= 4; k++) {
      const p = line[(i + k + line.length) % line.length];
      x += p[0] / 9;
      y += p[1] / 9;
    }
    out.push([x, y]);
  }
  return out;
}
