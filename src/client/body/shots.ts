import type { Part, PoseId } from './poses';

/** What is known about a photo without opening it: its day, its size, and when it was put here */
export type ShotInfo = {
  date: string;
  pose: PoseId;
  /** The first photos showed the whole body and do not say so */
  part?: Part;
  bytes: number;
  at: number;
};
export type NewPhoto = { photo: Blob; part: Part };
/** Its name in a backup, such as `2026-12-27 front.jpg`, or `2026-12-27 front upper.jpg` when it has no legs in it */
export const nameOf = ({ date, pose, part }: Pick<ShotInfo, 'date' | 'pose' | 'part'>) =>
  `${date} ${pose}${part === 'upper' ? ' upper' : ''}.jpg`;
/** What a name in a backup says, or null for a file that is not from here */
export function fromName(name: string): { date: string; pose: PoseId; part: Part } | null {
  const said = /(\d{4}-\d\d-\d\d) (front|left|back|right)( upper)?\.jpe?g$/i.exec(name);
  return said && { date: said[1], pose: said[2].toLowerCase() as PoseId, part: said[3] ? 'upper' : 'whole' };
}
export type Shots = {
  list: () => Promise<ShotInfo[]>;
  get: (date: string, pose: PoseId) => Promise<Blob | undefined>;
  /** Saves the photos of one day together, or none of them. A pose that was there already is replaced. */
  save: (date: string, photos: Partial<Record<PoseId, NewPhoto>>) => Promise<void>;
  /** One day, or everything */
  remove: (date?: string) => Promise<void>;
  /** When the last backup was made. It lives next to the photos, so it cannot outlive them. */
  backup: () => Promise<number>;
  backedUp: (at: number) => Promise<void>;
  close: () => void;
};

const done = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
const finished = (work: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    work.oncomplete = () => resolve();
    work.onabort = work.onerror = () => reject(work.error ?? new Error('The photos could not be saved'));
  });

/**
 * Photos of the body, kept in this browser and nowhere else. Nothing here talks to a server. Details are stored apart
 * from the photos, so that a year of them can be listed at once.
 */
export async function openShots(name: string): Promise<Shots> {
  const request = indexedDB.open(name, 1);
  request.onupgradeneeded = () => {
    request.result.createObjectStore('info', { keyPath: ['date', 'pose'] });
    request.result.createObjectStore('photos');
    request.result.createObjectStore('notes');
  };
  const db = await done(request);
  // Lets another tab delete the photos while this one is open
  db.onversionchange = () => db.close();
  const read = <T>(store: string, get: (from: IDBObjectStore) => IDBRequest<T>) =>
    done(get(db.transaction(store).objectStore(store)));
  return {
    list: () => read<ShotInfo[]>('info', (info) => info.getAll()),
    async get(date, pose) {
      const data = await read<ArrayBuffer | undefined>('photos', (photos) => photos.get([date, pose]));
      return data && new Blob([data], { type: 'image/jpeg' });
    },
    async save(date, photos) {
      // Read first: a database transaction ends as soon as it has to wait for anything else
      const ready = await Promise.all(
        Object.entries(photos).map(async ([pose, { photo, part }]) => ({
          pose,
          part,
          data: await photo.arrayBuffer(),
        })),
      );
      const work = db.transaction(['info', 'photos'], 'readwrite');
      for (const { pose, part, data } of ready) {
        work.objectStore('photos').put(data, [date, pose]);
        work.objectStore('info').put({ date, pose, part, bytes: data.byteLength, at: Date.now() });
      }
      await finished(work);
    },
    async remove(date) {
      const work = db.transaction(['info', 'photos'], 'readwrite');
      for (const store of ['info', 'photos']) {
        if (date) work.objectStore(store).delete(IDBKeyRange.bound([date], [date, []]));
        else work.objectStore(store).clear();
      }
      await finished(work);
    },
    backup: async () => (await read<number | undefined>('notes', (notes) => notes.get('backup'))) ?? 0,
    async backedUp(at) {
      const work = db.transaction('notes', 'readwrite');
      work.objectStore('notes').put(at, 'backup');
      await finished(work);
    },
    close: () => db.close(),
  };
}
export const forgetShots = (name: string) => done(indexedDB.deleteDatabase(name));
