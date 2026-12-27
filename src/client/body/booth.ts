/** The camera, the photo it takes, how straight the phone is, and the sounds that go with it */

/** Where a picture sits in the frame: moved by parts of the frame's size, and how much larger than just filling it */
export type View = { x: number; y: number; zoom: number };
export const CENTRED: View = { x: 0, y: 0, zoom: 1 };
type Picture = CanvasImageSource;
export type Shot = { source: Blob; view: View; photo: Blob };

/** Tall enough to look good on a phone's whole screen, about 250 KB as a JPEG */
const TALL = 1440;
const jpeg = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((photo) => (photo ? resolve(photo) : reject(new Error('No photo'))), 'image/jpeg', quality),
  );

/** Draws a picture into the frame the way the view says. Where it does not reach the edge, its own colours fill in. */
export function drawView(canvas: HTMLCanvasElement, picture: Picture, width: number, height: number, view: View) {
  const g = canvas.getContext('2d')!;
  const [w, h] = [canvas.width, canvas.height];
  const fill = Math.max(w / width, h / height);
  const [pw, ph] = [width * fill * view.zoom, height * fill * view.zoom];
  const [left, top] = [w / 2 + view.x * w - pw / 2, h / 2 + view.y * h - ph / 2];
  g.imageSmoothingQuality = 'high';
  if (left > 0 || top > 0 || left + pw < w || top + ph < h) {
    const tiny = document.createElement('canvas');
    [tiny.width, tiny.height] = [9, 16];
    tiny.getContext('2d')!.drawImage(picture, 0, 0, 9, 16);
    g.drawImage(tiny, 0, 0, w, h);
  }
  g.drawImage(picture, left, top, pw, ph);
}
/** The photo that is kept: 9 wide and 16 high, and no larger than the picture really is */
async function frame(picture: Picture, width: number, height: number, view: View): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.height = Math.round(Math.min(TALL, Math.max(640, Math.min(height, (width * 16) / 9) / view.zoom)));
  canvas.width = Math.round((canvas.height * 9) / 16);
  drawView(canvas, picture, width, height, view);
  return jpeg(canvas, 0.85);
}

/** What the camera sees, not the mirror image on the screen, so both cameras of a phone give the same */
export async function takeShot(video: HTMLVideoElement, view = CENTRED): Promise<Shot> {
  const [width, height] = [video.videoWidth, video.videoHeight];
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [width, height];
  canvas.getContext('2d')!.drawImage(video, 0, 0);
  const [source, photo] = await Promise.all([jpeg(canvas, 0.92), frame(canvas, width, height, view)]);
  return { source, view, photo };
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
export async function placeShot(source: Blob, view: View, picture?: HTMLImageElement): Promise<Shot> {
  const image = picture ?? (await openPicture(source));
  return { source, view, photo: await frame(image, image.naturalWidth, image.naturalHeight, view) };
}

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
    stop() {
      hush();
      void context?.close();
      context = null;
    },
  };
}
