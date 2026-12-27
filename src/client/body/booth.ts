import { inCommon, UPPER, type Part, type PoseId } from './poses';

/** The camera, the photo it takes, how straight the phone is, and the sounds that go with it */

/** Where a picture sits in the frame: moved by parts of the frame's size, and how much larger than just filling it */
export type View = { x: number; y: number; zoom: number };
/** Its place in the frame, and how much of the body the frame shows then */
export type Place = { view: View; part: Part };
export const CENTRED: View = { x: 0, y: 0, zoom: 1 };
export const MIDDLE: Place = { view: CENTRED, part: 'upper' };
type Picture = CanvasImageSource;
export type Shot = Place & { source: Blob; photo: Blob };
export type NewShots = Partial<Record<PoseId, Shot>>;

/** Tall enough to look good on a phone's whole screen, about 250 KB as a JPEG */
const TALL = 1440;
const jpeg = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((photo) => (photo ? resolve(photo) : reject(new Error('No photo'))), 'image/jpeg', quality),
  );

/** Draws a picture into the frame the way the view says. Where it does not reach, it fades into a blur of its own edge. */
export function drawView(canvas: HTMLCanvasElement, picture: Picture, width: number, height: number, view: View) {
  const g = canvas.getContext('2d')!;
  const [w, h] = [canvas.width, canvas.height];
  const fill = Math.max(w / width, h / height);
  const [pw, ph] = [width * fill * view.zoom, height * fill * view.zoom];
  const [left, top] = [w / 2 + view.x * w - pw / 2, h / 2 + view.y * h - ph / 2];
  const [right, bottom] = [left + pw, top + ph];
  g.imageSmoothingQuality = 'high';
  g.fillStyle = '#0f1612';
  g.fillRect(0, 0, w, h);
  g.drawImage(picture, left, top, pw, ph);
  const [x, y] = [Math.max(0, left), Math.max(0, top)];
  const [across, along] = [Math.min(w, right) - x, Math.min(h, bottom) - y];
  if ((across > w - 1 && along > h - 1) || across < 4 || along < 4) return;

  // The edges of the picture go on to the outside, first up and down and then to the sides
  const thin = Math.min(h / 90, across - 2, along - 2);
  if (top > 0) g.drawImage(canvas, x, top + 1, across, thin, x, 0, across, top + 1);
  if (bottom < h) g.drawImage(canvas, x, bottom - 1 - thin, across, thin, x, bottom - 1, across, h - bottom + 1);
  if (left > 0) g.drawImage(canvas, left + 1, 0, thin, h, 0, 0, left + 1, h);
  if (right < w) g.drawImage(canvas, right - 1 - thin, 0, thin, h, right - 1, 0, w - right + 1, h);
  // Very small and then large again, they become soft
  const paper = (wide: number, high: number) => {
    const sheet = document.createElement('canvas');
    [sheet.width, sheet.height] = [wide, high];
    const context = sheet.getContext('2d')!;
    context.imageSmoothingQuality = 'high';
    return context;
  };
  const small = paper(18, 32);
  small.drawImage(canvas, 0, 0, 18, 32);
  const [soft, hole] = [paper(w / 4, h / 4), paper(w / 4, h / 4)];
  for (const layer of [soft, hole]) layer.scale(1 / 4, 1 / 4);
  soft.drawImage(small.canvas, 0, 0, w, h);
  // The picture itself is taken out of that, with a fade along each of its edges
  hole.fillRect(left, top, pw, ph);
  hole.globalCompositeOperation = 'destination-in';
  const fade = h * 0.07;
  const edge = (fromX: number, fromY: number, dx: number, dy: number) => {
    const line = hole.createLinearGradient(fromX, fromY, fromX + dx * fade, fromY + dy * fade);
    line.addColorStop(0, '#0000');
    line.addColorStop(1, '#000');
    hole.fillStyle = line;
    hole.fillRect(0, 0, w, h);
  };
  if (top > 0) edge(0, top, 0, 1);
  if (bottom < h) edge(0, bottom, 0, -1);
  if (left > 0) edge(left, 0, 1, 0);
  if (right < w) edge(right, 0, -1, 0);
  soft.globalCompositeOperation = 'destination-out';
  soft.drawImage(hole.canvas, 0, 0, w, h);
  g.drawImage(soft.canvas, 0, 0, w, h);
}
/** The photo that is kept: 9 wide and 16 high, and no larger than the picture really is */
async function frame(picture: Picture, width: number, height: number, view: View): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.height = Math.round(Math.min(TALL, Math.max(640, Math.min(height, (width * 16) / 9) / view.zoom)));
  canvas.width = Math.round((canvas.height * 9) / 16);
  drawView(canvas, picture, width, height, view);
  return jpeg(canvas, 0.85);
}

/** Holds on to what a camera or a video shows now. It is not the mirror image on the screen, so both cameras of a phone give the same. */
export function hold(video: HTMLVideoElement): HTMLCanvasElement {
  const still = document.createElement('canvas');
  [still.width, still.height] = [video.videoWidth, video.videoHeight];
  still.getContext('2d')!.drawImage(video, 0, 0);
  return still;
}
/** Makes a photo of it */
export async function develop(still: HTMLCanvasElement, { view, part }: Place): Promise<Shot> {
  const [source, photo] = await Promise.all([jpeg(still, 0.92), frame(still, still.width, still.height, view)]);
  return { source, view, part, photo };
}

/** Fails if the browser cannot open the file */
export async function openPicture(file: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}
/** Photos of the same set, in the order in which they were taken. Copies made all at once keep the order they come in. */
export function inOrder(files: File[]): File[] {
  const times = files.map((file) => file.lastModified);
  return Math.max(...times) - Math.min(...times) > 2000
    ? files.toSorted((a, b) => a.lastModified - b.lastModified)
    : files;
}
export async function placeShot(source: Blob, { view, part }: Place, picture?: HTMLImageElement): Promise<Shot> {
  const image = picture ?? (await openPicture(source));
  return { source, view, part, photo: await frame(image, image.naturalWidth, image.naturalHeight, view) };
}

/**
 * Photos of one day go together, so they show equally much of the body. When one has no legs in it, the others leave them
 * out as well. Gives only the photos that changed.
 */
export async function matchShots(shots: NewShots): Promise<NewShots> {
  const all = Object.entries(shots) as [PoseId, Shot][];
  if (inCommon(all.map(([, shot]) => shot.part)) === 'whole') return {};
  const larger = all.filter(([, shot]) => shot.part === 'whole');
  const made = larger.map(async ([pose, { source, view }]) => [pose, await placeShot(source, closer(view))] as const);
  return Object.fromEntries(await Promise.all(made));
}
/** The same picture, but the frame is only around the upper body instead of the whole */
export const closer = ({ x, y, zoom }: View): Place => ({
  view: {
    x: (x + 0.5 - UPPER.x) / UPPER.size - 0.5,
    y: (y + 0.5 - UPPER.y) / UPPER.size - 0.5,
    zoom: zoom / UPPER.size,
  },
  part: 'upper',
});

export const openCamera = (facing: 'user' | 'environment') =>
  navigator.mediaDevices.getUserMedia({
    video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1080 } },
    audio: false,
  });

/**
 * How far the phone is from standing straight, in degrees: `roll` to the side and `lean` backwards. Calls back many times
 * a second, or never on a device that cannot tell. An iPhone asks for permission first, see `askTilt`.
 */
export function watchTilt(onTilt: (roll: number, lean: number) => void): () => void {
  let smooth: number[] | null = null;
  const moved = ({ accelerationIncludingGravity: pull }: DeviceMotionEvent) => {
    if (pull?.x == null || pull.y == null || pull.z == null) return;
    // Android and iPhones report the opposite sign, and a phone in use is never upside down
    const sign = pull.y < 0 ? -1 : 1;
    const now = [pull.x * sign, pull.y * sign, pull.z * sign];
    smooth = smooth ? smooth.map((old, i) => old + (now[i] - old) * 0.15) : now;
    const [x, y, z] = smooth;
    onTilt((Math.atan2(x, y) * 180) / Math.PI, (Math.atan2(z, Math.hypot(x, y)) * 180) / Math.PI);
  };
  window.addEventListener('devicemotion', moved);
  return () => window.removeEventListener('devicemotion', moved);
}
type AsksFirst = { requestPermission?: () => Promise<string> };
const motion = () => (typeof DeviceMotionEvent === 'function' ? (DeviceMotionEvent as unknown as AsksFirst) : null);
/** Only an iPhone or iPad asks before it tells how it is held */
export const asksForTilt = () => !!motion()?.requestPermission;
export const askTilt = async () =>
  (await motion()
    ?.requestPermission?.()
    .catch(() => 'denied')) === 'granted';

export type Sounds = {
  pulse: () => void;
  tick: () => void;
  click: () => void;
  say: (words: string) => void;
  /** The voice has not finished yet */
  talking: () => boolean;
  stop: () => void;
};
/** Beeps, a click and a voice. Make it straight from a tap, or the browser keeps it silent. */
export function makeSounds(): Sounds {
  let context: AudioContext | null = null;
  try {
    context = new AudioContext();
    void context.resume();
  } catch {
    // Without sound the countdown on the screen still works
  }
  const tone = (pitch: number, length: number, loud: number) => {
    if (!context) return;
    const [voice, level] = [context.createOscillator(), context.createGain()];
    voice.frequency.value = pitch;
    level.gain.setValueAtTime(loud, context.currentTime);
    level.gain.exponentialRampToValueAtTime(0.001, context.currentTime + length);
    voice.connect(level).connect(context.destination);
    voice.start();
    voice.stop(context.currentTime + length);
  };
  const speech = 'speechSynthesis' in window ? window.speechSynthesis : null;
  const hush = () => {
    if (speech?.speaking || speech?.pending) speech.cancel();
  };
  return {
    /** Every second, softly: it is still counting */
    pulse: () => tone(440, 0.06, 0.12),
    /** The last seconds */
    tick: () => tone(660, 0.12, 0.3),
    click() {
      tone(1320, 0.3, 0.3);
      setTimeout(() => tone(1760, 0.35, 0.25), 90);
    },
    say(words) {
      if (!speech) return;
      hush();
      const said = new SpeechSynthesisUtterance(words);
      said.lang = 'en-IN';
      speech.speak(said);
    },
    talking: () => !!speech && (speech.speaking || speech.pending),
    stop() {
      hush();
      void context?.close();
      context = null;
    },
  };
}
