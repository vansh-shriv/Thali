import {
  develop,
  hold,
  makeSounds,
  MIDDLE,
  openCamera,
  openPicture,
  placeShot,
  type NewShots,
  type Place,
  type Shot,
  type Sounds,
} from './booth';
import { watch, type Finder } from './finder';
import { placePerson, type Advice, type Person } from './person';
import { poseOf, turn, type Part, type PoseId } from './poses';

/** What to do so that at least the upper body is in the picture: a few words for the screen, and what the voice says */
const ADVICE: Record<Exclude<Advice, 'good'>, [short: string, say: string]> = {
  nobody: ['Step into the picture', 'You are not in the picture yet.'],
  back: ['Move back', 'Move back a little, until your hips are in the picture.'],
  down: ['Move back', 'Move back, or tilt the phone down, until your hips are in the picture.'],
  up: ['Move back', 'Move back, or tilt the phone up, until your shoulders are in the picture.'],
  middle: ['Move to the middle', 'Move to the middle of the picture.'],
  closer: ['Come closer', 'Come a little closer.'],
};
/** Where a photo belongs, if the person in it was found */
export function placeOf(person: Person | null, pose: PoseId, width: number, height: number): Place | null {
  if (!person?.shoulders || !person.hips) return null;
  const { shoulders, hips, part } = person;
  return { view: placePerson({ shoulders, hips }, pose, part, width, height), part };
}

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
  /** What someone who is not quite in the picture has to do, just as short */
  hint: string;
  /** What to do now, in full. It is said out loud as well. */
  say: string;
  mirrored: boolean;
  /** The browser cannot keep the screen on, so it may go dark halfway */
  sleepy: boolean;
  /** A photo was just taken, and is on the screen for a moment */
  taken: boolean;
  /** `off` where a browser cannot run the finder. Then a body has to fit an outline that stands still. */
  finder: 'loading' | 'on' | 'off';
  /** What the person in the picture has to do, and how much of them is in it */
  advice: Advice;
  part: Part;
};
const START: SessionState = {
  ready: false,
  running: false,
  pose: null,
  done: [],
  count: 0,
  turn: '',
  hint: '',
  say: '',
  mirrored: true,
  sleepy: false,
  taken: false,
  finder: 'loading',
  advice: 'nobody',
  part: 'upper',
};

/** What the screen says below the picture. `timer` is the one that was chosen, and `leaning` whether the phone is. */
export function instructions(state: SessionState, timer: number, leaning: boolean): string {
  if (!state.ready) return 'Allow the camera to begin';
  if (state.running) return state.say;
  if (leaning) return 'Stand the phone more upright.';
  if (state.finder === 'loading') return 'One moment. Getting ready to find you in the picture.';
  const go = timer || state.finder === 'off' ? 'Start the timer' : 'Press Start';
  const sleepy = state.sleepy ? ' Set your screen to stay on for a minute, or it may go dark halfway.' : '';
  if (state.finder === 'off') return `${go}, then step back until your body fits the outline.${sleepy}`;
  if (state.advice === 'good') return `Your ${state.part} body is in the picture. ${go}.${sleepy}`;
  return `${go}, then step back until your head and hips are in the picture.${sleepy}`;
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
/** Seconds to hear what to do and to turn. Someone who asked for a longer timer gets more time for this as well. */
export const turningTime = (timer: number) => Math.round(3 + (timer || 10) * 0.3);

/** How long the camera shows nothing while the finder is on its way. All of these are in milliseconds. */
const SLOW = 8000;
/** How long it waits for someone to get into the picture, before it takes the photo as it is */
const PATIENCE = 20_000;
/** The same for the next sides, once it is clear that somebody cannot do better */
const LITTLE = 5000;

/**
 * Takes one side after another while nobody touches the phone: it counts down, waits until the upper body is in the
 * picture, takes the photo, says how to turn and goes on. The screen shows its state; this decides what happens.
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
  private finder: Finder | null = null;
  private unwatch: (() => void) | null = null;

  /** `find` gets the finder ready, or fails where it does not work */
  constructor(private find: () => Promise<Finder>) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  getSnapshot = () => this.state;
  private set(change: Partial<SessionState>) {
    this.state = { ...this.state, ...change };
    for (const listener of this.listeners) listener();
  }

  /**
   * Turns a camera on, and draws the boundary on a canvas over it. Fails with the browser's own error when there is no
   * camera or it is not allowed.
   */
  async open(video: HTMLVideoElement, over: HTMLCanvasElement, camera: 'user' | 'environment', onLost: () => void) {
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
    let tries = 3;
    const search = () =>
      this.find()
        .catch((error) => void console.warn('No body finder:', error))
        .then((finder) => mine === this.cameras && look(finder ?? null));
    const look = (finder: Finder | null) => {
      clearTimeout(slow);
      this.unwatch?.();
      this.finder = finder;
      this.set({ finder: finder ? 'on' : 'off', advice: 'nobody' });
      const pose = () => this.state.pose ?? this.first;
      this.unwatch = watch(video, over, finder, pose, this.saw, () => {
        look(null);
        // A phone may have taken the graphics card away for a moment
        if (--tries > 0) void search();
      });
    };
    over.getContext('2d')!.clearRect(0, 0, over.width, over.height);
    this.set({ finder: 'loading' });
    // On a slow connection there is an outline to stand in, until the finder is there
    const slow = setTimeout(() => mine === this.cameras && look(null), SLOW);
    void search();
    const lock = await navigator.wakeLock?.request('screen').catch(() => null);
    if (mine !== this.cameras) return void lock?.release();
    this.lock = lock ?? null;
    // A computer does not go dark this fast
    this.set({ sleepy: !lock && matchMedia('(pointer: coarse)').matches });
  }
  close() {
    this.cameras++;
    this.unwatch?.();
    this.stop();
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    void this.lock?.release();
    this.lock = null;
    this.set({ ready: false });
  }
  private first: PoseId = 'front';
  /** The side to show an outline of before it has started */
  show(pose: PoseId) {
    this.first = pose;
  }

  /** Goes through the sides. Gives true once all are taken, or false if it was stopped. Call it straight from a tap. */
  async start(order: PoseId[], timer: number): Promise<boolean> {
    const round = ++this.rounds;
    const video = this.video!;
    const sounds = (this.sounds = makeSounds());
    let before: PoseId | null = null;
    this.missed = [];
    this.patience = PATIENCE;
    // Without a timer the finder decides, so it has to be there
    while (!timer && this.state.finder === 'loading' && round === this.rounds) {
      this.set({ running: true, say: 'One moment. Getting ready to find you in the picture.' });
      await wait(200);
    }
    const first = timer || (this.state.finder === 'on' ? 0 : 10);
    const count = async (seconds: number) => {
      for (let left = seconds; left > 0; left--) {
        this.set({ count: left });
        // Every second can be heard, and the last three are louder
        if (left <= 3) sounds.tick();
        else sounds.pulse();
        if (left === 10 && seconds > 10 && !before) sounds.say('Ten seconds');
        await wait(1000);
        if (round !== this.rounds) return;
      }
      this.set({ count: 0 });
    };
    for (const pose of order) {
      const way = before ? turn(before, pose) : '';
      const say = before ? `${way}. ${poseOf(pose).then}` : poseOf(pose).stand;
      this.set({ running: true, pose, turn: way, say });
      sounds.say(before ? say : `Step back. ${say}`);
      const seconds = before ? turningTime(timer) : first;
      if (seconds) await count(seconds);
      else await this.listen(round, sounds);
      let left = this.patience;
      let counted = seconds > 0;
      while (round === this.rounds && left > 0 && this.patience > 0 && !(counted && this.inPicture())) {
        left -= await this.waitForThem(round, left, sounds);
        if (round === this.rounds) await count(3);
        counted = true;
      }
      if (!this.inPicture()) this.patience = Math.min(this.patience, LITTLE);
      if (round !== this.rounds) return false;
      const still = hold(video);
      sounds.click();
      video.pause();
      this.set({ taken: true, say: 'Got it.', done: [...this.state.done, pose] });
      const [shot] = await Promise.all([this.finish(still, pose), wait(850)]);
      if (round !== this.rounds) return false;
      this.shots = { ...this.shots, [pose]: shot };
      this.set({ taken: false });
      void video.play().catch(() => {});
      before = pose;
    }
    await this.catchUp();
    if (round !== this.rounds) return false;
    sounds.say('Done. Come and have a look.');
    // It is still talking when the camera has already closed
    this.sounds = null;
    setTimeout(() => sounds.stop(), 4000);
    return true;
  }
  private last = '';
  /** When the upper body was last in the picture. A single odd look at someone near the edge should not start it all over. */
  private seenAt = -Infinity;
  private saw = ({ advice, part }: Person) => {
    if (advice === 'good') this.seenAt = performance.now();
    const now = `${advice} ${part}`;
    // One odd look does not count
    if (now === this.last && now !== `${this.state.advice} ${this.state.part}`) this.set({ advice, part });
    this.last = now;
  };
  /** Without a finder nobody can tell, so then the answer is yes */
  private inPicture = () => this.state.finder !== 'on' || performance.now() - this.seenAt < 1000;
  /** Lets the voice finish what it says, so that nothing else talks over it */
  private async listen(round: number, sounds: Sounds) {
    for (let waited = 0; round === this.rounds && waited < 6000 && (waited < 1500 || sounds.talking()); waited += 250)
      await wait(250);
  }
  /** Says what to do until the upper body is in the picture. Gives the time that took. */
  private async waitForThem(round: number, patience: number, sounds: Sounds): Promise<number> {
    const { say: before } = this.state;
    const began = performance.now();
    let said = { words: '', at: -Infinity };
    while (round === this.rounds && this.patience > 0 && !this.inPicture()) {
      const now = performance.now();
      if (now - began > patience) break;
      const { advice } = this.state;
      const [hint, say] = ADVICE[advice === 'good' ? 'nobody' : advice];
      this.set({ hint, say });
      // Now and then, or it would never stop talking. Some browsers do not say when they have finished.
      const free = !sounds.talking() || now - Math.max(began, said.at) > 9000;
      if (free && now - said.at > (say === said.words ? 7000 : 3500)) {
        said = { words: say, at: now };
        sounds.say(say);
      }
      await wait(250);
    }
    if (round === this.rounds) {
      const found = this.inPicture();
      this.set({ hint: '', say: found ? 'Good. Stay like that.' : before });
      if (found) sounds.say('Good. Stay like that.');
    }
    return Math.max(250, performance.now() - began);
  }
  private patience = PATIENCE;
  /** Someone who cannot get any further into the picture does not have to wait */
  takeAnyway() {
    this.patience = 0;
  }
  /** Photos that were taken before the finder was ready */
  private missed: PoseId[] = [];
  private async finish(still: HTMLCanvasElement, pose: PoseId): Promise<Shot> {
    const { width, height } = still;
    const person = await this.finder?.measure(still, width, height).catch(() => null);
    if (!person) this.missed.push(pose);
    return develop(still, placeOf(person ?? null, pose, width, height) ?? MIDDLE);
  }
  private async catchUp() {
    const finder = this.missed.length && (await Promise.race([this.find().catch(() => null), wait(8000)]));
    if (!finder) return;
    for (const pose of this.missed) {
      const { source } = this.shots[pose]!;
      const picture = await openPicture(source);
      const { naturalWidth: width, naturalHeight: height } = picture;
      const place = placeOf(await finder.measure(picture, width, height).catch(() => null), pose, width, height);
      if (place) this.shots = { ...this.shots, [pose]: await placeShot(source, place, picture) };
    }
  }
  stop() {
    this.rounds++;
    this.sounds?.stop();
    this.sounds = null;
    void this.video?.play().catch(() => {});
    this.set({ running: false, pose: null, count: 0, hint: '', taken: false });
  }
}
