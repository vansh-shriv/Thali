import type { MathBackendWebGL } from '@tensorflow/tfjs-backend-webgl';
import type * as Core from '@tensorflow/tfjs-core';
import type { GraphModel } from '@tensorflow/tfjs-converter';
import { FINE, outline, readPerson, type Joint, type Person, type Shape } from './person';
import { poseOf, WINDOW, type PoseId } from './poses';

/** What it uses of TensorFlow.js, the library that runs the models on the graphics card */
export type Tensors = Pick<
  typeof Core,
  | 'setBackend'
  | 'findBackend'
  | 'removeBackend'
  | 'registerBackend'
  | 'tidy'
  | 'browser'
  | 'expandDims'
  | 'cast'
  | 'div'
  | 'zeros'
> & { MathBackendWebGL: new () => MathBackendWebGL };
type Picture = CanvasImageSource;
type Point = [x: number, y: number];

export type Finder = {
  /** It stopped working, so a new one is needed */
  readonly broken: boolean;
  /** A quick look, for the camera: the person, and the lines around the body. `alone` is for a picture of no video. */
  see: (
    picture: Picture,
    width: number,
    height: number,
    alone?: boolean,
  ) => Promise<{ person: Person; lines: Point[][] }>;
  /** Takes longer and is more exact, for a photo that is kept */
  measure: (picture: Picture, width: number, height: number) => Promise<Person>;
};

const JOINTS = 192;
const canvas = (size: number) => {
  const square = document.createElement('canvas');
  square.width = square.height = size;
  return square.getContext('2d', { willReadFrequently: true })!;
};
/** Gives up on a graphics card that no longer answers, as happens after a phone took it away in the background */
const soon = <T>(work: Promise<T>) =>
  Promise.race([work, new Promise<never>((_, no) => setTimeout(() => no(new Error('No answer')), 15_000))]);

/** Gets the two models ready. This takes a second or two, and fails where a browser cannot use the graphics card. */
export async function makeFinder(
  tf: Tensors,
  load: (name: 'joints' | 'shape') => Promise<GraphModel>,
): Promise<Finder> {
  // A phone may take the graphics card away from a page in the background. Then only a new connection to it helps.
  const old = tf.findBackend('webgl') as MathBackendWebGL | null;
  if (old?.gpgpu.gl.isContextLost()) {
    tf.removeBackend('webgl');
    tf.registerBackend('webgl', () => new tf.MathBackendWebGL(), 2);
  }
  if (!(await tf.setBackend('webgl'))) throw new Error('No WebGL');
  const { gl } = (tf.findBackend('webgl') as MathBackendWebGL).gpgpu;
  let failed = false;
  const [joints, shape] = await Promise.all([load('joints'), load('shape')]);
  const [small, square] = [canvas(JOINTS), canvas(FINE)];
  const run = async (model: GraphModel, from: CanvasRenderingContext2D | null, size: number) => {
    const answer = tf.tidy(() => {
      const pixels = tf.expandDims(from ? tf.browser.fromPixels(from.canvas) : tf.zeros([size, size, 3], 'int32'), 0);
      const input = model === joints ? tf.cast(pixels, 'int32') : tf.div(tf.cast(pixels, 'float32'), 255);
      return model.execute(input) as Core.Tensor;
    });
    try {
      return (await soon(answer.data())) as Float32Array;
    } finally {
      answer.dispose();
    }
  };
  // The first run of each prepares the graphics card, so it is better over before anybody waits for it
  await run(joints, null, JOINTS);
  await run(shape, null, FINE);

  /** Looks for joints in a square part of a picture, given in the picture's own points. Outside the picture is black. */
  const look = async (picture: Picture, width: number, height: number, [x, y, size]: number[]): Promise<Joint[]> => {
    const k = JOINTS / size;
    small.fillStyle = '#000';
    small.fillRect(0, 0, JOINTS, JOINTS);
    small.imageSmoothingQuality = 'high';
    small.drawImage(picture, -x * k, -y * k, width * k, height * k);
    const found = await run(joints, small, JOINTS);
    return Array.from({ length: 17 }, (_, i) => [
      (x + found[i * 3 + 1] * size) / width,
      (y + found[i * 3] * size) / height,
      found[i * 3 + 2],
    ]);
  };
  const all = (width: number, height: number) => {
    const size = Math.max(width, height);
    return [(width - size) / 2, (height - size) / 2, size];
  };

  // The camera and a photo that was just taken may ask at the same time, but the canvases can only do one thing
  let turn: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = turn
      .then(() => {
        // Without this it would wait for an answer that never comes
        if (gl.isContextLost()) throw new Error('The graphics card was taken away');
        return work();
      })
      .catch((error) => {
        failed = true;
        throw error;
      });
    turn = next.catch(() => {});
    return next;
  };

  let before: Shape | null = null;
  return {
    get broken() {
      return failed || gl.isContextLost();
    },
    see: (picture, width, height, alone) =>
      inTurn(async () => {
        const person = readPerson(await look(picture, width, height, all(width, height)), width, height);
        square.drawImage(picture, 0, 0, FINE, FINE);
        const now = await run(shape, square, FINE);
        // A little of the shape before takes the shivering out of its edge
        if (before && !alone) for (let i = 0; i < now.length; i++) now[i] = now[i] * 0.6 + before[i] * 0.4;
        before = now;
        const { shoulders, hips } = person;
        const around = shoulders ?? hips;
        return { person, lines: around && person.advice !== 'nobody' ? outline(now, around) : [] };
      }),
    measure: (picture, width, height) =>
      inTurn(async () => {
        const first = await look(picture, width, height, all(width, height));
        const sure = first.filter((joint) => joint[2] > 0.3);
        if (sure.length < 4) return readPerson(first, width, height);
        const [xs, ys] = [sure.map((joint) => joint[0] * width), sure.map((joint) => joint[1] * height)];
        const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
        // Closer looks at the person, each cut a little differently. Together they are more exact than any one of them.
        const looks: Joint[][] = [];
        for (const room of [1.35, 1.5, 1.7]) {
          const size = Math.max(right - left, bottom - top) * room;
          looks.push(await look(picture, width, height, [(left + right - size) / 2, (top + bottom - size) / 2, size]));
        }
        const mean = first.map((_, i) =>
          [0, 1, 2].map((k) => looks.reduce((sum, joints) => sum + joints[i][k] / 3, 0)),
        );
        return readPerson(mean as Joint[], width, height);
      }),
  };
}
/** Keeps one finder for the whole page, and gets a new one when it broke or could not be made */
export function keepFinder(make: () => Promise<Finder>): () => Promise<Finder> {
  let kept: Promise<Finder> | null = null;
  return async () => {
    if ((await kept?.catch(() => null))?.broken) kept = null;
    kept ??= make().catch((error) => {
      kept = null;
      throw error;
    });
    return kept;
  };
}

/** Where a body has to be when nobody finds it: in the middle, as large as in a photo of the upper body */
function standHere(pose: PoseId, wide: number): Path2D {
  const { body, flip } = poseOf(pose);
  const { x, y, w, h } = WINDOW.upper;
  // The box of the outlines, in a drawing that is 1 high and `wide` wide
  const place = new DOMMatrix().translate(wide / 2 - 9 / 32, 0).scale(9 / 16 / w, 1 / h);
  const path = new Path2D();
  path.addPath(
    new Path2D(body),
    place.translate(-x, -y).multiply(new DOMMatrix(flip ? [-1, 0, 0, 1, 90, 0] : undefined)),
  );
  return path;
}
/**
 * Draws the boundary over a picture: around the body if it was found, or else around the place where it should be.
 * Everything outside gets darker. The line turns green when the photo can be taken.
 */
export function drawBoundary(on: HTMLCanvasElement, lines: Point[][] | null, pose: PoseId, good: boolean) {
  const g = on.getContext('2d')!;
  const { width, height } = on;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, width, height);
  let path = new Path2D();
  if (lines)
    for (const line of lines) {
      line.forEach(([x, y], i) => (i ? path.lineTo(x * width, y * height) : path.moveTo(x * width, y * height)));
      path.closePath();
    }
  else {
    const stand = new Path2D();
    stand.addPath(standHere(pose, width / height), new DOMMatrix().scale(height));
    path = stand;
  }
  const outside = new Path2D();
  outside.rect(0, 0, width, height);
  outside.addPath(path);
  g.fillStyle = '#08120d80';
  g.fill(outside, 'evenodd');
  // The same thickness on every screen, however large the picture is shown
  const box = on.getBoundingClientRect();
  const shown = Math.max(box.width / width, box.height / height) || 1;
  g.lineJoin = 'round';
  g.lineWidth = 2.5 / shown;
  g.strokeStyle = good ? '#9df0c4' : '#fff';
  g.stroke(path);
}
/**
 * Looks at the camera several times a second and draws the boundary, until it is stopped. Without a finder it draws the
 * place to stand.
 */
export function watch(
  video: HTMLVideoElement,
  on: HTMLCanvasElement,
  finder: Finder | null,
  pose: () => PoseId,
  onPerson: (person: Person) => void,
  onBroken: () => void,
): () => void {
  let stopped = false;
  const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
  const size = () => {
    // The drawing has the shape of the camera's picture, so that both are cut in the same way when they fill a screen
    const [w, h] = [video.videoWidth || 9, video.videoHeight || 16];
    const k = 960 / Math.max(w, h);
    if (on.width !== Math.round(w * k) || on.height !== Math.round(h * k))
      [on.width, on.height] = [Math.round(w * k), Math.round(h * k)];
  };
  const go = async () => {
    let drawn = '';
    while (!stopped) {
      await frame();
      // A picture that stands still is a photo that was just taken
      if (video.readyState < 2 || video.paused) continue;
      size();
      if (!finder) {
        const now = `${pose()} ${on.width} ${on.getBoundingClientRect().height}`;
        if (now !== drawn) drawBoundary(on, null, pose(), false);
        drawn = now;
        continue;
      }
      const began = performance.now();
      const { person, lines } = await finder.see(video, video.videoWidth, video.videoHeight);
      if (stopped || video.paused) continue;
      onPerson(person);
      drawBoundary(on, lines.length ? lines : null, pose(), person.advice === 'good');
      // About twelve times a second is enough, and keeps a phone cool
      const left = 80 - (performance.now() - began);
      if (left > 0) await new Promise((resolve) => setTimeout(resolve, left));
    }
  };
  go().catch((error) => {
    console.warn('The body finder stopped:', error);
    if (!stopped) onBroken();
  });
  return () => void (stopped = true);
}
