import { POSES, type PoseId } from './poses';

/** How this person likes to take their photos. It is about the device and its camera, so it stays on the device. */
export type PhotoSettings = {
  /** The sides that belong to a day */
  poses: PoseId[];
  /** Seconds before the first photo. With 0 it takes the photo as soon as the upper body is in the picture. */
  timer: number;
  camera: 'user' | 'environment';
};
export const TIMERS = [0, 3, 5, 10, 20, 30];

const KEY = 'thali:photos';
const ALL = POSES.map((pose) => pose.id);
const DEFAULT: PhotoSettings = { poses: ALL, timer: 10, camera: 'user' };

let current: PhotoSettings | null = null;
const listeners = new Set<() => void>();

function read(): PhotoSettings {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<PhotoSettings>;
    const poses = ALL.filter((id) => saved.poses?.includes(id));
    const timer = TIMERS.find((seconds) => seconds >= (saved.timer ?? DEFAULT.timer)) ?? DEFAULT.timer;
    return { camera: saved.camera ?? DEFAULT.camera, timer, poses: poses.length ? poses : ALL };
  } catch {
    return DEFAULT;
  }
}
export const photoSettings = {
  subscribe: (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
  get: () => (current ??= read()),
  set(change: Partial<PhotoSettings>) {
    current = { ...photoSettings.get(), ...change };
    try {
      localStorage.setItem(KEY, JSON.stringify(current));
    } catch {
      // Without storage it lasts until the page is closed
    }
    listeners.forEach((listener) => listener());
  },
  /** Adds a side or takes it away, but never the last one */
  toggle(id: PoseId) {
    const { poses } = photoSettings.get();
    const next = ALL.filter((pose) => (pose === id ? !poses.includes(id) : poses.includes(pose)));
    if (next.length) photoSettings.set({ poses: next });
  },
};
