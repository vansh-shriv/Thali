import { makeSounds, openCamera, takeShot, type Shot, type Sounds } from './booth';
import { poseOf, turn, type PoseId } from './poses';

export type NewShots = Partial<Record<PoseId, Shot>>;
export type SessionState = {
  /** The camera is on */
  ready: boolean;
  running: boolean;
  /** The side that is being taken, once it has started */
  pose: PoseId | null;
  done: PoseId[];
  /** Seconds until the next photo, or 0 */
  count: number;
  /** The way to turn, in a few words that can be read from across a room */
  turn: string;
  /** What to do now, in full. It is said out loud as well. */
  say: string;
  mirrored: boolean;
  /** The browser cannot keep the screen on, so it may go dark halfway */
  sleepy: boolean;
  /** A photo was just taken, and is on the screen for a moment */
  taken: boolean;
};
const START: SessionState = {
  ready: false,
  running: false,
  pose: null,
  done: [],
  count: 0,
  turn: '',
  say: '',
  mirrored: true,
  sleepy: false,
  taken: false,
};

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
/** Seconds to hear what to do and to turn. Someone who asked for a longer timer gets more time for this as well. */
export const turningTime = (timer: number) => Math.round(3 + timer * 0.3);

/**
 * Takes one side after another while nobody touches the phone: it counts down, takes the photo, says how to turn and
 * goes on. The screen shows its state; this decides what happens.
 */
export class PhotoSession {
  shots: NewShots = {};
  private state = START;
  private listeners = new Set<() => void>();
  private video: HTMLVideoElement | null = null;
  private stream: MediaStream | null = null;
  private lock: WakeLockSentinel | null = null;
  private sounds: Sounds | null = null;
  /** These go up whenever the camera or the countdown changes, so that whatever was still waiting can tell it is over */
  private cameras = 0;
  private rounds = 0;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  getSnapshot = () => this.state;
  private set(change: Partial<SessionState>) {
    this.state = { ...this.state, ...change };
    for (const listener of this.listeners) listener();
  }

  /** Turns a camera on. Fails with the browser's own error when there is none or it is not allowed. */
  async open(video: HTMLVideoElement, camera: 'user' | 'environment', onLost: () => void) {
    const mine = ++this.cameras;
    const stream = await openCamera(camera);
    if (mine !== this.cameras) return stream.getTracks().forEach((track) => track.stop());
    const [track] = stream.getVideoTracks();
    // Another app took the camera, or it was unplugged
    track.addEventListener('ended', onLost);
    this.stream = stream;
    this.video = video;
    video.srcObject = stream;
    await video.play().catch(() => {});
    if (mine !== this.cameras) return;
    // Only a camera that faces you works like a mirror
    this.set({ ready: true, mirrored: track.getSettings().facingMode !== 'environment' });
    const lock = await navigator.wakeLock?.request('screen').catch(() => null);
    if (mine !== this.cameras) return void lock?.release();
    this.lock = lock ?? null;
    this.set({ sleepy: !lock });
  }
  close() {
    this.cameras++;
    this.stop();
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    void this.lock?.release();
    this.lock = null;
    this.set({ ready: false });
  }

  /** Goes through the sides. Gives true once all are taken, or false if it was stopped. Call it straight from a tap. */
  async start(order: PoseId[], timer: number): Promise<boolean> {
    const round = ++this.rounds;
    const video = this.video!;
    const sounds = (this.sounds = makeSounds());
    let before: PoseId | null = null;
    for (const pose of order) {
      const way = before ? turn(before, pose) : '';
      const say = before ? `${way}. ${poseOf(pose).then}` : poseOf(pose).stand;
      this.set({ running: true, pose, turn: way, say });
      sounds.say(before ? say : `Step back into the outline. ${say}`);
      for (let count = before ? turningTime(timer) : timer; count > 0; count--) {
        this.set({ count });
        // Every second can be heard, and the last three are louder
        if (count <= 3) sounds.tick();
        else sounds.pulse();
        if (count === 10 && timer > 10 && !before) sounds.say('Ten seconds');
        await wait(1000);
        if (round !== this.rounds) return false;
      }
      const shot = await takeShot(video);
      if (round !== this.rounds) return false;
      this.shots = { ...this.shots, [pose]: shot };
      sounds.click();
      video.pause();
      this.set({ count: 0, taken: true, done: [...this.state.done, pose] });
      await wait(850);
      if (round !== this.rounds) return false;
      this.set({ taken: false });
      void video.play().catch(() => {});
      before = pose;
    }
    sounds.say('Done. Come and have a look.');
    // It is still talking when the camera has already closed
    this.sounds = null;
    setTimeout(() => sounds.stop(), 4000);
    return true;
  }
  stop() {
    this.rounds++;
    this.sounds?.stop();
    this.sounds = null;
    void this.video?.play().catch(() => {});
    this.set({ running: false, pose: null, count: 0, taken: false });
  }
}
