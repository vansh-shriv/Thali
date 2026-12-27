import { CHIN, down, inCommon, poseOf, UPPER, type Part, type PoseId } from './poses';

/** A day that has photos, with the weight to show for it */
export type FilmDay = { date: string; kg: number | null };
type Load = (date: string, pose: PoseId) => Promise<Blob | undefined>;
export type Look = { hideFace: boolean; hideWeight: boolean };
export type Film = {
  /** How long it runs, in seconds */
  seconds: number;
  /** Shows a moment of it. Gives false, and changes nothing, while a photo it needs is still being opened. */
  draw: (time: number) => boolean;
  look: Look;
  close: () => void;
};

/** Upright, like a photo and like a phone. Four poses fit in as two by two, each in the same shape. */
const [W, H] = [720, 1280];
const [MINT, MUTE] = ['#9df0c4', '#ffffffb8'];
const clamp = (x: number, low: number, high: number) => Math.max(low, Math.min(high, x));
const smooth = (x: number) => x * x * (3 - 2 * x);
const day = (date: string) => new Date(`${date}T12:00`);
const written = (date: string) =>
  day(date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const between = (from: string, to: string) => Math.round((day(to).getTime() - day(from).getTime()) / 864e5);

/** A few days take their time, a year goes by in about a quarter of a minute. All in seconds. */
export function timing(count: number) {
  const step = count < 2 ? 0 : clamp(13 / (count - 1), 0.13, 1.4);
  const run = 0.9 + step * (count - 1) + 0.9;
  return { step, run, total: count < 2 ? run : run + 3.6 };
}

/** At most this many days are shown. More would only make the photos flash by. */
const MOST = 110;
export function pickDays<T>(days: T[]): T[] {
  if (days.length <= MOST) return days;
  return Array.from({ length: MOST }, (_, i) => days[Math.round((i * (days.length - 1)) / (MOST - 1))]);
}

/** For each day the photo of a pose to show: of that day, or else the last one before it, or the first one there is */
export function standIns(days: string[], has: (date: string) => boolean): string[] {
  let latest = days.find(has) ?? '';
  return days.map((date) => (has(date) ? (latest = date) : latest));
}

const boxes = (count: number) =>
  count === 1
    ? [[0, 0, W, H]]
    : Array.from({ length: count }, (_, i) => [
        (i % 2) * (W / 2),
        count < 3 ? H / 4 : Math.floor(i / 2) * (H / 2),
        W / 2,
        H / 2,
      ]);

/** The page's own typeface. A canvas does not wait for it, so it has to be there before the first word is drawn. */
const pageFont = () => getComputedStyle(document.body).fontFamily;
export const loadFilmFont = () =>
  Promise.all([500, 600, 700].map((weight) => document.fonts.load(`${weight} 40px ${pageFont()}`))).catch(() => []);

/**
 * The photos of many days, one melting into the next, while the date and the weight move along. `partOf` says how much of
 * the body a photo shows, or gives null when there is none.
 */
export function makeFilm(
  canvas: HTMLCanvasElement,
  allDays: FilmDay[],
  poses: PoseId[],
  partOf: (date: string, pose: PoseId) => Part | null,
  load: Load,
): Film {
  const days = pickDays(allDays);
  const dates = days.map((d) => d.date);
  const { step, run, total } = timing(days.length);
  const photos = poses.map((pose) => standIns(dates, (date) => partOf(date, pose) !== null));
  const part = inCommon(photos.flatMap((days, p) => days.map((date) => partOf(date, poses[p]) ?? undefined)));
  const places = boxes(poses.length);
  const screen = canvas.getContext('2d')!;
  let g = screen;
  const font = pageFont();
  canvas.width = W;
  canvas.height = H;
  const look: Look = { hideFace: false, hideWeight: false };

  // Only the photos around the current moment are kept open, since a hundred of them would fill a phone's memory
  const open = new Map<string, { image?: ImageBitmap | null }>();
  const [, , wide, high] = places[0];
  const image = (date: string, pose: PoseId) => {
    const key = `${date} ${pose}`;
    let entry = open.get(key);
    if (!entry) {
      const fresh: { image?: ImageBitmap | null } = {};
      open.set(key, (entry = fresh));
      void load(date, pose)
        .then(async (photo) => {
          const size = { resizeWidth: wide, resizeHeight: high };
          if (!photo || part === partOf(date, pose)) return photo ? createImageBitmap(photo, size) : null;
          const whole = await createImageBitmap(photo);
          const [w, h] = [whole.width, whole.height];
          return createImageBitmap(whole, UPPER.x * w, UPPER.y * h, UPPER.size * w, UPPER.size * h, size).finally(() =>
            whole.close(),
          );
        })
        .catch(() => null)
        .then((opened) => {
          if (open.get(key) === fresh) fresh.image = opened;
          else opened?.close();
        });
    }
    return entry.image;
  };
  /** Opens what comes next, and lets go of what is over */
  const prepare = (now: number, ending: boolean) => {
    const wanted = new Set<string>();
    poses.forEach((pose, p) => {
      for (let i = now; i <= Math.min(now + 5, days.length - 1); i++) wanted.add(`${photos[p][i]} ${pose}`);
    });
    if (ending) for (const date of [photos[0][0], photos[0].at(-1)!]) wanted.add(`${date} ${poses[0]}`);
    for (const [key, entry] of open)
      if (!wanted.has(key)) {
        entry.image?.close();
        open.delete(key);
      }
    for (const key of wanted) {
      const [date, pose] = key.split(' ');
      image(date, pose as PoseId);
    }
  };

  const text = (
    words: string,
    x: number,
    y: number,
    size: number,
    weight: number,
    color = '#fff',
    align: CanvasTextAlign = 'left',
  ) => {
    g.font = `${weight} ${size}px ${font}`;
    g.textAlign = align;
    g.fillStyle = color;
    g.fillText(words, x, y);
  };
  const [tiny, veil] = [document.createElement('canvas'), document.createElement('canvas')];
  [tiny.width, tiny.height, veil.width, veil.height] = [9, 4, 90, 40];
  const [small, soft] = [tiny.getContext('2d')!, veil.getContext('2d')!];
  const [solid, end] = [down(CHIN + 4, part), down(CHIN + 12, part)];
  /**
   * Blurs the whole width from the top down to below the chin, so it also covers a head that is not quite in the outline.
   * It only starts to fade below that.
   */
  const cover = (x: number, y: number, w: number, h: number) => {
    const high = h * end;
    small.drawImage(g.canvas, x, y, w, high, 0, 0, 9, 4);
    soft.globalCompositeOperation = 'copy';
    soft.imageSmoothingQuality = 'high';
    soft.drawImage(tiny, 0, 0, 90, 40);
    soft.globalCompositeOperation = 'destination-in';
    const fade = soft.createLinearGradient(0, 40 * (solid / end), 0, 40);
    fade.addColorStop(0, '#000');
    fade.addColorStop(1, '#0000');
    soft.fillStyle = fade;
    soft.fillRect(0, 0, 90, 40);
    g.imageSmoothingQuality = 'high';
    g.drawImage(veil, x, y, w, high);
  };
  const kilos = (kg: number) => `${kg.toFixed(1)} kg`;

  const span = Math.max(1, between(dates[0], dates.at(-1)!));
  const weighed = days.filter((d) => d.kg !== null) as { date: string; kg: number }[];
  const hasLine = () => !look.hideWeight && weighed.length > 1;
  const weightLine = (position: number) => {
    const [left, right, top, bottom] = [40, W - 40, H - 128, H - 52];
    const [low, high] = [Math.min(...weighed.map((d) => d.kg)), Math.max(...weighed.map((d) => d.kg))];
    const x = (date: string) => left + (between(dates[0], date) / span) * (right - left);
    const y = (kg: number) =>
      high - low < 0.05 ? (top + bottom) / 2 : top + ((high - kg) / (high - low)) * (bottom - top);
    const until = left + position * (right - left);
    const draw = (color: string, width: number) => {
      g.beginPath();
      weighed.forEach((d) => g.lineTo(x(d.date), y(d.kg)));
      g.strokeStyle = color;
      g.lineWidth = width;
      g.lineJoin = g.lineCap = 'round';
      g.stroke();
    };
    draw('#ffffff40', 4);
    g.save();
    g.beginPath();
    g.rect(0, top - 30, until, H);
    g.clip();
    draw(MINT, 6);
    g.restore();
  };

  const main = (i: number, mix: number) => {
    const next = Math.min(i + 1, days.length - 1);
    const layers = photos.map((dates, p) => [image(dates[i], poses[p]), image(dates[next], poses[p])]);
    if (layers.flat().includes(undefined)) return false;
    g.fillStyle = '#0f1612';
    g.fillRect(0, 0, W, H);
    layers.forEach(([now, then], p) => {
      const [x, y, w, h] = places[p];
      if (now) g.drawImage(now, x, y, w, h);
      if (then && mix > 0 && photos[p][next] !== photos[p][i]) {
        g.globalAlpha = mix;
        g.drawImage(then, x, y, w, h);
        g.globalAlpha = 1;
      }
      if (look.hideFace) cover(x, y, w, h);
    });

    const shade = g.createLinearGradient(0, H - 380, 0, H);
    shade.addColorStop(0, '#08120d00');
    shade.addColorStop(1, '#08120de0');
    g.fillStyle = shade;
    g.fillRect(0, H - 380, W, 380);
    const [from, to] = [days[i], days[next]];
    const shown = mix < 0.5 ? from : to;
    const [passed, coming] = [between(dates[0], from.date), between(dates[0], to.date)];
    const line = hasLine();
    const base = line ? H - 168 : H - 56;
    text(`Day ${between(dates[0], shown.date) + 1}`, 40, base - 48, 30, 500, MUTE);
    text(written(shown.date), 40, base, 38, 600);
    if (!look.hideWeight && from.kg !== null && to.kg !== null)
      text(kilos(from.kg + (to.kg - from.kg) * mix), W - 40, base, 58, 700, '#fff', 'right');
    if (line) weightLine((passed + (coming - passed) * mix) / span);
    return true;
  };

  /**
   * The first day and the last one, next to each other, while the weight line stays where it was. Drawn once, on a page
   * of its own that then fades in.
   */
  const page = document.createElement('canvas').getContext('2d')!;
  let drawn = '';
  const ending = (shown: number) => {
    const pair = [photos[0][0], photos[0].at(-1)!].map((date) => image(date, poses[0]));
    if (pair.includes(undefined)) return false;
    const wanted = JSON.stringify(look);
    if (drawn !== wanted) {
      drawn = wanted;
      [page.canvas.width, page.canvas.height] = [W, H];
      g = page;
      g.fillStyle = '#143527';
      g.fillRect(0, 0, W, H);
      const [first, last] = [days[0], days.at(-1)!];
      const top = hasLine() ? 256 : look.hideWeight ? 336 : 304;
      text(`${between(first.date, last.date)} days`, W / 2, top - 68, 92, 700, '#fff', 'center');
      pair.forEach((photo, side) => {
        const [x, w, h] = [24 + side * 344, 328, 583];
        g.save();
        g.beginPath();
        g.roundRect(x, top, w, h, 22);
        g.clip();
        if (photo) g.drawImage(photo, x, top, w, h);
        if (look.hideFace) cover(x, top, w, h);
        g.restore();
        const { date, kg } = side ? last : first;
        text(written(date), x + w / 2, top + h + 58, 30, 500, MUTE, 'center');
        if (kg !== null && !look.hideWeight) text(kilos(kg), x + w / 2, top + h + 124, 56, 700, '#fff', 'center');
      });
      if (hasLine()) weightLine(1);
      g = screen;
    }
    g.globalAlpha = shown;
    g.drawImage(page.canvas, 0, 0);
    g.globalAlpha = 1;
    return true;
  };

  return {
    seconds: total,
    look,
    draw(time) {
      const position = step ? clamp((time - 0.9) / step, 0, days.length - 1) : 0;
      const i = Math.min(Math.floor(position), Math.max(0, days.length - 2));
      // Slow steps rest on each photo for a while. Quick ones flow without a stop.
      const rest = clamp((step - 0.35) * 0.6, 0, 0.5);
      const mix = days.length < 2 ? 0 : smooth(clamp((position - i - rest) / (1 - rest), 0, 1));
      const last = days.length > 1 && time > run - 1.5;
      prepare(i, last);
      const over = days.length > 1 ? clamp((time - run) / 0.7, 0, 1) : 0;
      if (over < 1 && !main(i, mix)) return false;
      return over > 0 ? ending(smooth(over)) : true;
    },
    close() {
      for (const { image: opened } of open.values()) opened?.close();
      open.clear();
    },
  };
}

export type Player = {
  play: () => void;
  pause: () => void;
  seek: (time: number) => void;
  /** Draws the same moment again, after its look has changed */
  refresh: () => void;
  stop: () => void;
};
/** Runs a film. It waits for photos rather than skipping them. */
export function makePlayer(film: Film, onChange: (time: number, playing: boolean) => void): Player {
  let [time, playing, last, frame] = [0, false, 0, 0];
  const run = (now: number) => {
    const next = playing ? Math.min(film.seconds, time + Math.min(now - last, 100) / 1000) : time;
    last = now;
    const drawn = film.draw(next);
    if (drawn) {
      time = next;
      if (time >= film.seconds) playing = false;
      onChange(time, playing);
    }
    frame = playing || !drawn ? requestAnimationFrame(run) : 0;
  };
  const go = () => {
    last = performance.now();
    if (!frame) frame = requestAnimationFrame(run);
  };
  return {
    play() {
      if (time >= film.seconds) time = 0;
      playing = true;
      go();
    },
    pause() {
      playing = false;
      onChange(time, false);
    },
    seek(to) {
      time = to;
      go();
    },
    refresh: go,
    stop() {
      cancelAnimationFrame(frame);
      film.close();
    },
  };
}

/** MP4 first, because it opens everywhere it may be sent to */
const KINDS = ['video/mp4;codecs=avc1.4D401F', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];
export const videoKind = () =>
  typeof MediaRecorder === 'function' && 'captureStream' in HTMLCanvasElement.prototype
    ? KINDS.find((kind) => MediaRecorder.isTypeSupported(kind))
    : undefined;

export type Video = { file: Blob; extension: string };
/** Plays a film once and gives it back as a video. This takes as long as the film does. */
export async function filmVideo(
  canvas: HTMLCanvasElement,
  film: Film,
  onTime: (time: number) => void,
  signal: AbortSignal,
): Promise<Video | null> {
  const kind = videoKind()!;
  const stream = canvas.captureStream(30);
  const recorder = new MediaRecorder(stream, { mimeType: kind, videoBitsPerSecond: 6_000_000 });
  const pieces: Blob[] = [];
  recorder.ondataavailable = (event) => pieces.push(event.data);
  const ended = new Promise<void>((resolve) => (recorder.onstop = () => resolve()));
  const frame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve));
  while (!film.draw(0)) await frame();
  recorder.start(1000);
  let [time, last] = [0, await frame()];
  while (time < film.seconds && !signal.aborted) {
    const now = await frame();
    const next = Math.min(film.seconds, time + Math.min(now - last, 100) / 1000);
    last = now;
    // A photo that is late, or a page in the background, makes the film wait and not stand still
    if (film.draw(next)) {
      if (recorder.state === 'paused') recorder.resume();
      time = next;
      onTime(time);
    } else if (recorder.state === 'recording') recorder.pause();
  }
  recorder.stop();
  await ended;
  stream.getTracks().forEach((track) => track.stop());
  if (signal.aborted) return null;
  return {
    file: new Blob(pieces, { type: kind.split(';')[0] }),
    extension: kind.startsWith('video/mp4') ? 'mp4' : 'webm',
  };
}

/** A drawn figure over eight weeks, to show what a film looks like before there are photos */
export const EXAMPLE: FilmDay[] = Array.from({ length: 29 }, (_, i) => {
  const date = new Date(Date.UTC(2026, 0, 5 + i * 2)).toISOString().slice(0, 10);
  return { date, kg: 84 - 6.2 * (i / 28) ** 0.85 + 0.25 * Math.sin(i * 2.4) };
});
export function examplePhoto(date: string, pose: PoseId): Promise<Blob> {
  const i = EXAMPLE.findIndex((d) => d.date === date);
  const { body, flip } = poseOf(pose);
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [405, 720];
  const g = canvas.getContext('2d')!;
  g.scale(4.5, 4.5);
  // Real photos are never quite alike either
  const light = 4 * Math.sin(i * 1.7);
  const paint = (hue: number, saturation: number, lightness: number) =>
    `hsl(${hue} ${saturation}% ${lightness + light}%)`;
  g.fillStyle = paint(140, 9, 74);
  g.fillRect(0, 0, 90, 160);
  g.fillStyle = paint(38, 24, 62);
  g.fillRect(0, 138, 90, 22);
  g.fillStyle = '#0000001f';
  g.beginPath();
  g.ellipse(45, 152, 24, 3, 0, 0, 7);
  g.fill();
  const wide = 1.17 - 0.17 * (i / 28) + 0.006 * Math.sin(i * 3.1);
  g.translate(45 + 0.5 * Math.sin(i * 2.3), 0);
  g.scale(flip ? -wide : wide, 1);
  g.translate(-45, 0);
  const shade = g.createLinearGradient(18, 0, 74, 0);
  [36, 50, 38].forEach((lightness, n) => shade.addColorStop(n / 2, paint(158, 26, lightness)));
  g.fillStyle = shade;
  g.fill(new Path2D(body));
  return new Promise((resolve) => canvas.toBlob((photo) => resolve(photo!), 'image/jpeg', 0.9));
}
