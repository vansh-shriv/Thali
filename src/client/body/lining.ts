import { closer, develop, hold, MIDDLE, placeShot, type NewShots, type Place } from './booth';
import { drawBoundary, type Finder } from './finder';
import { seek } from './moments';
import { inCommon, type PoseId } from './poses';
import { placeOf } from './session';

/** A picture that has to be lined up: a photo, or a moment of a video */
export type Step = {
  pose: PoseId;
  photo?: { source: Blob; picture: HTMLImageElement };
  /** In seconds */
  time?: number;
  /** Missing while nobody knows where the body is. Then it starts where the picture before it was put. */
  place?: Place;
  /** The upper body was found in it, so there is nothing to do by hand */
  sure?: boolean;
  /** The moment that was looked at. Another one has to be looked at again. */
  seen?: number;
};
export const sizeOf = (picture: HTMLImageElement | HTMLVideoElement): [width: number, height: number] =>
  picture instanceof HTMLVideoElement
    ? [picture.videoWidth, picture.videoHeight]
    : [picture.naturalWidth, picture.naturalHeight];

/** Finds the body in one picture */
export async function lineUp(finder: Finder, step: Step, picture: HTMLImageElement | HTMLVideoElement): Promise<Step> {
  const size = sizeOf(picture);
  const person = await finder.measure(picture, ...size);
  return {
    ...step,
    place: placeOf(person, step.pose, ...size) ?? step.place,
    sure: person.advice === 'good',
    seen: step.time,
  };
}
/** Pictures of one day show equally much of the body, see `matchShots` */
export function match(steps: Step[]): Step[] {
  if (inCommon(steps.map(({ place }) => place?.part)) === 'whole') return steps;
  return steps.map((step) => (step.place?.part === 'whole' ? { ...step, place: closer(step.place.view) } : step));
}

/** Makes the photos, the way they were lined up. `show` makes the video show a moment. */
export async function photosOf(
  steps: Step[],
  video: HTMLVideoElement | null,
  show: (time: number) => Promise<unknown> = (time) => seek(video!, time),
): Promise<NewShots> {
  const shots: NewShots = {};
  let last: Place = MIDDLE;
  for (const { pose, photo, time, place } of steps) {
    last = place ?? last;
    if (photo) shots[pose] = await placeShot(photo.source, last, photo.picture);
    else {
      await show(time!);
      shots[pose] = await develop(hold(video!), last);
    }
  }
  return shots;
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Finds the body in each picture, and shows the pictures one after another with the boundary around it. Gives the
 * pictures back as they are if there is no finder, or null when it was stopped.
 */
export async function lineUpAll(
  steps: Step[],
  video: HTMLVideoElement | null,
  find: () => Promise<Finder>,
  { picture, over }: { picture: HTMLCanvasElement; over: HTMLCanvasElement },
  onShape: (widthByHeight: number) => void,
  onProgress: (done: number) => void,
  signal: AbortSignal,
): Promise<Step[] | null> {
  const show = async (step: Step) => {
    if (video) await seek(video, step.time!);
    const from = video ?? step.photo!.picture;
    const [w, h] = sizeOf(from);
    const k = 960 / Math.max(w, h);
    if (signal.aborted) return null;
    onShape(w / h);
    for (const canvas of [picture, over]) [canvas.width, canvas.height] = [Math.round(w * k), Math.round(h * k)];
    picture.getContext('2d')!.drawImage(from, 0, 0, picture.width, picture.height);
    return from;
  };
  await show(steps[0]);
  const finder = await Promise.race([find().catch(() => null), wait(25_000)]);
  if (signal.aborted) return null;
  if (!finder) return steps;

  const found: Step[] = [];
  for (const step of steps) {
    const from = await show(step);
    if (!from) return null;
    try {
      const { lines, person } = await finder.see(from, ...sizeOf(from), true);
      if (signal.aborted) return null;
      if (lines.length) drawBoundary(over, lines, step.pose, person.advice === 'good');
      found.push(await lineUp(finder, step, from));
    } catch (error) {
      console.warn('The body finder stopped:', error);
      return match([...found, ...steps.slice(found.length)]);
    }
    onProgress(found.length / steps.length);
    // Long enough to see that it worked
    await wait(450);
    if (signal.aborted) return null;
  }
  return match(found);
}
