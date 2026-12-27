/**
 * A video of someone who turns around in front of the phone. It is for people who are alone where a page may not use the
 * camera, so that there is no timer: they film themselves once, and the photos are picked out of the video. All of it
 * happens on the device.
 */

/** Phones do not always say what a file is, so its name counts as well */
export const isVideo = (file: File) => file.type.startsWith('video/') || /\.(mp4|m4v|mov|webm|3gp)$/i.test(file.name);

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const within = (ms: number, work: Promise<unknown>) => Promise.race([work, wait(ms)]);

/** Opens a video far enough to show any moment of it. Fails if the browser cannot read it. */
export async function openVideo(file: Blob): Promise<HTMLVideoElement> {
  const video = document.createElement('video');
  Object.assign(video, { muted: true, playsInline: true, preload: 'auto' });
  await new Promise<void>((resolve, reject) => {
    const fail = () => reject(new Error('This video cannot be read'));
    video.onloadedmetadata = () => (video.videoWidth && Number.isFinite(video.duration) ? resolve() : fail());
    video.onerror = fail;
    setTimeout(fail, 20_000);
    video.src = URL.createObjectURL(file);
  });
  // An iPhone only reads the pictures once the video has been played for a moment
  await within(
    2000,
    video.play().catch(() => {}),
  );
  video.pause();
  return video;
}
export function closeVideo(video: HTMLVideoElement) {
  URL.revokeObjectURL(video.src);
  video.removeAttribute('src');
  video.load();
}

/** Goes to a moment and waits for its picture. `rough` does not wait for the last bit of it, which is quicker. */
export async function seek(video: HTMLVideoElement, time: number, rough = false): Promise<void> {
  const to = Math.max(0, Math.min(video.duration - 0.05, time));
  if (Math.abs(video.currentTime - to) < 0.001 && video.readyState >= 2) return;
  // Safari says that it has arrived a little before the picture has
  const shown =
    rough || !video.requestVideoFrameCallback ? null : new Promise((r) => video.requestVideoFrameCallback(r));
  await within(
    4000,
    new Promise((resolve) => {
      video.addEventListener('seeked', resolve, { once: true });
      video.currentTime = to;
    }),
  );
  if (shown) await within(120, shown);
}

/**
 * Shows one moment of a video after another. While a slider is dragged, moments that are over already are skipped.
 * Everything that wants another moment goes through here, or two of them would pull the video in different directions.
 */
export function makeReel(video: HTMLVideoElement, onShown: () => void) {
  let goal: number | null = null;
  let running: Promise<void> | null = null;
  const run = async () => {
    while (goal !== null) {
      const next = goal;
      goal = null;
      await seek(video, next);
      onShown();
    }
    running = null;
  };
  /** Resolves when the last moment that was asked for is on the screen */
  return (time: number): Promise<void> => {
    goal = time;
    return (running ??= run());
  };
}

/** A small grey picture, from which its average has been taken away: a camera that gets brighter does not count */
type Picture = Float32Array;
/** How different two pictures are. A few large changes count for more than the noise of a camera all over it. */
function apart(a: Picture, b: Picture) {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += (a[i] - b[i]) ** 2;
  return Math.sqrt(sum / a.length);
}

/** A stretch of pictures in which nobody moves */
type Rest = { from: number; to: number };
const middle = ({ from, to }: Rest) => (from + to) / 2;
const length = ({ from, to }: Rest) => to - from;
const longest = (rests: Rest[]) => rests.reduce((best, rest, i) => (length(rest) > length(rests[best]) ? i : best), 0);
const typical = (values: number[]) => values.toSorted((a, b) => a - b)[Math.floor((values.length - 1) / 2)];

/** Every way to pick `count` things out of `n`, in their order */
function* picks(n: number, count: number, from = 0): Generator<number[]> {
  if (!count) yield [];
  else for (let i = from; i <= n - count; i++) for (const others of picks(n, count - 1, i + 1)) yield [i, ...others];
}

/**
 * Finds the times when someone stood still to show one side after another, given small pictures taken every `step`
 * seconds. Gives as many as asked for, in order, as positions in the list. When it cannot tell, it spreads them out, and
 * the person corrects them.
 *
 * How much moves in a turn is different in every video: someone far away fills little of the picture. So this tries every
 * border between still and moving. Among the rests that each of them gives, it weighs all ways to pick the sides, and
 * keeps the pick that looks most like someone who walks up, turns from side to side and leaves.
 */
export function stillMoments(pictures: Picture[], count: number, step: number): number[] {
  const spread = Array.from({ length: count }, (_, i) => ((i + 1) * (pictures.length - 1)) / (count + 1));
  const motion = pictures.slice(1).map((picture, i) => apart(picture, pictures[i]));
  if (motion.length < count * 2) return spread;

  // How much has moved up to each picture, without the noise that is always there
  const borders = motion.toSorted((a, b) => a - b);
  const noise = borders[Math.floor(borders.length * 0.3)] * 1.5;
  const moved = [0];
  for (const value of motion) moved.push(moved.at(-1)! + Math.max(0, value - noise));
  const between = (a: Rest, b: Rest) => moved[Math.round(middle(b))] - moved[Math.round(middle(a))];

  const looks = new Map<string, Picture>();
  /** The average of some pictures, which has little noise left */
  const look = ({ from, to }: Rest): Picture => {
    const key = `${from} ${to}`;
    let average = looks.get(key);
    if (!average) {
      average = new Float32Array(pictures[0].length);
      for (const picture of pictures.slice(from, to + 1))
        for (let i = 0; i < average.length; i++) average[i] += picture[i] / (to - from + 1);
      looks.set(key, average);
    }
    return average;
  };

  const restsUnder = (border: number) => {
    const rests: Rest[] = [];
    for (let i = 0; i < motion.length; i++) {
      const from = i;
      while (i < motion.length && motion[i] <= border) i++;
      if (i - from < 2) continue;
      const [rest, last] = [{ from, to: i }, rests.at(-1)];
      // The same picture as before a short disturbance: the camera looked for its focus, or an arm moved
      if (last && moved[from] - moved[last.to] <= border * 5 && apart(look(last), look(rest)) <= border)
        rests[rests.length - 1] = { from: last.from, to: i };
      else rests.push(rest);
    }
    return rests;
  };

  /** How likely someone shows a side for this long, and how likely they stop for this long on the way */
  const showing = (rest: Rest) => Math.min(1, ((length(rest) * step) / 2) ** 2);
  const passing = (rest: Rest) => Math.exp((-length(rest) * step) / 0.5);
  const second = Math.max(2, Math.round(1 / step));

  /** How much a pick looks like the sides of someone who turns, from 0 to 1. Gives up once it is below `least`. */
  const weigh = (rests: Rest[], pick: number[], least: number) => {
    const [first, last] = [pick[0], pick.at(-1)!];
    const sides = pick.map((i) => rests[i]);
    let score = sides.reduce((product, side) => product * showing(side), 1);
    for (let i = first; i < last; i++) if (!pick.includes(i)) score *= passing(rests[i]);
    if (score <= least) return 0;

    // Every turn moves about as much as the others. Walking moves more.
    const turns = sides.slice(1).map((side, i) => between(sides[i], side));
    const turn = typical(turns) + 0.01;
    for (const one of turns) score *= Math.min(1, ((2 * turn) / (one + 0.01)) ** 2);
    // The front is more like the back than like a side, and the sides are more like each other. An empty room is not.
    const views = sides.map(look);
    const change = typical(views.slice(1).map((view, i) => apart(view, views[i])));
    for (const [i, view] of views.slice(2).entries()) score *= Math.min(1, (change / apart(view, views[i])) ** 3);
    // It is the same side from the first second to the last
    for (const { from, to } of sides) {
      const start = look({ from, to: Math.min(to, from + second) });
      for (let at = from + second; at + second <= to; at += second)
        if (apart(start, look({ from: at, to: at + second })) > change * 0.6) {
          score *= 0.1;
          break;
        }
    }
    for (const [i, rest] of rests.entries()) {
      if (i >= first && i <= last) continue;
      const end = i < first ? sides[0] : sides.at(-1)!;
      const walked = Math.abs(between(rest, end)) > turn * 1.7;
      if (i < first) {
        // Nobody shows a side before the first one. It is the empty room, or they stopped on the way.
        const likest = Math.min(...views.map((view) => apart(view, look(rest)))) / change;
        score *= likest < 0.5 ? 0.05 : walked || likest > 0.9 ? 0.8 : passing(rest);
      } else {
        // People like to finish at the front, where they began
        const again = apart(views[0], look(rest)) < change * 0.6;
        score *= walked ? 0.8 : again ? 0.5 : passing(rest);
      }
    }
    return score;
  };

  let [found, highest]: [Rest[], number] = [[], 0];
  for (const border of borders) {
    const rests = restsUnder(border);
    // With so many, the border is still inside the noise
    if (rests.length > 14) continue;
    const some = Math.min(count, rests.length);
    const missing = 0.05 ** (count - some);
    for (const pick of picks(rests.length, some)) {
      const score = missing * weigh(rests, pick, highest / missing);
      if (score > highest) [found, highest] = [pick.map((i) => rests[i]), score];
    }
  }
  // Someone who hardly ever stood still. Moments from all over the video are a better guess than the same one again.
  if (found.length < count / 2) return spread;
  while (found.length < count) {
    // A turn was too quick to notice, so the longest rest is probably two
    const at = longest(found);
    const half = middle(found[at]);
    found = found.toSpliced(at, 1, { from: found[at].from, to: half }, { from: half, to: found[at].to });
  }
  return found.map(middle);
}

/** The best moments of a video, in seconds. Calls back with each picture it looks at, from 0 to 1 of the way. */
export async function findMoments(
  video: HTMLVideoElement,
  count: number,
  onLook: (done: number) => void,
  signal: AbortSignal,
): Promise<number[] | null> {
  const step = Math.max(0.25, Math.min(1.5, video.duration / 90));
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [32, 56];
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  // Averages all of the video's points instead of picking a few, which takes the noise out
  context.imageSmoothingQuality = 'high';
  const pictures: Picture[] = [];
  for (let time = step / 2; time < video.duration; time += step) {
    await seek(video, time, true);
    if (signal.aborted) return null;
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    const grey = new Float32Array(data.length / 4);
    for (let i = 0; i < grey.length; i++) grey[i] = data[i * 4] * 0.3 + data[i * 4 + 1] * 0.59 + data[i * 4 + 2] * 0.11;
    const light = grey.reduce((a, b) => a + b, 0) / grey.length;
    pictures.push(grey.map((value) => value - light));
    onLook(time / video.duration);
  }
  return stillMoments(pictures, count, step).map((at) => step / 2 + at * step);
}
