import { isRealDate } from '../../core/dates';
import { CENTRED, openPicture, placeShot } from './booth';
import type { Part, PoseId } from './poses';
import { forgetShots, fromName, nameOf, openShots, type NewPhoto, type ShotInfo, type Shots } from './shots';
import { readZip, writeZip, type Entry } from './zip';

export type PhotoSnapshot = {
  /** `blocked` means that this browser keeps nothing, as in some private windows */
  status: 'opening' | 'ready' | 'blocked';
  /** By date, and for each date by side */
  list: ShotInfo[];
  /** When the last backup was made, or 0 */
  backedUpAt: number;
};
export const NO_PHOTOS: PhotoSnapshot = { status: 'opening', list: [], backedUpAt: 0 };

const NAME = (userId: string) => `thali-photos-${userId}`;
/**
 * One person's progress photos on this device. They are never sent to the server: this file, and everything it uses,
 * makes no request at all. Each account has a library of its own, so two people who share a browser cannot see each
 * other's photos.
 */
export class PhotoLibrary {
  private db: Shots | null = null;
  private snapshot = NO_PHOTOS;
  private listeners = new Set<() => void>();
  private channel: BroadcastChannel | null = null;

  constructor(readonly userId: string) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  getSnapshot = () => this.snapshot;

  private publish(next: PhotoSnapshot) {
    this.snapshot = next;
    for (const listener of this.listeners) listener();
  }

  async open() {
    try {
      this.db = await openShots(NAME(this.userId));
      if (typeof BroadcastChannel !== 'undefined') {
        // Another tab saved or deleted something
        this.channel = new BroadcastChannel(NAME(this.userId));
        this.channel.onmessage = () => void this.refresh().catch(() => {});
      }
      await this.refresh();
    } catch (error) {
      console.warn('No storage for photos on this device:', error);
      this.publish({ ...NO_PHOTOS, status: 'blocked' });
    }
  }
  close() {
    this.channel?.close();
    this.db?.close();
    this.db = null;
  }

  private async refresh() {
    const db = this.db;
    if (!db) return;
    const [list, backedUpAt] = await Promise.all([db.list(), db.backup()]);
    this.publish({ status: 'ready', list, backedUpAt });
  }
  /** Makes a change, then tells every screen and every other tab */
  private async change(work: (db: Shots) => Promise<void>) {
    if (!this.db) throw new Error('There is no storage for photos');
    await work(this.db);
    await this.refresh();
    this.channel?.postMessage('changed');
  }

  get = async (date: string, pose: PoseId) => this.db?.get(date, pose);

  async save(date: string, photos: Partial<Record<PoseId, NewPhoto>>) {
    await this.change((db) => db.save(date, photos));
    // Asks the browser not to clear them when the device runs low on space. It may say no, and nothing depends on it.
    void navigator.storage?.persist?.().catch(() => {});
  }
  remove = (date?: string) => this.change((db) => db.remove(date));

  /**
   * Hands over the photos of these entries in one ZIP file, named so that they are of use without the app. `give` says
   * whether the person kept the file. Gives the same answer back.
   */
  async backUp(entries: ShotInfo[], give: (file: Blob) => Promise<boolean>): Promise<boolean> {
    // The time it began: a photo that is added while the file is being made is not in it
    const began = Date.now();
    const file = await writeZip(
      entries.map((entry) => ({
        name: nameOf(entry),
        read: async () => (await this.get(entry.date, entry.pose)) ?? new Blob(),
      })),
    );
    const saved = await give(file);
    if (saved) await this.change((db) => db.backedUp(began));
    return saved;
  }

  /** Puts the photos of a backup back. Those that are here already stay as they are. */
  async restore(files: Blob[], today: string): Promise<{ added: number; known: number }> {
    const { list, backedUpAt } = this.snapshot;
    const clean = list.every((photo) => photo.at <= backedUpAt);
    const here = new Set(list.map(({ date, pose }) => `${date} ${pose}`));
    const days = new Map<string, Map<PoseId, { entry: Entry; part: Part }>>();
    let known = 0;
    for (const file of files)
      for (const entry of await readZip(file)) {
        const said = fromName(entry.name);
        if (!said || !isRealDate(said.date) || said.date > today) continue;
        const { date, pose, part } = said;
        if (here.has(`${date} ${pose}`)) known++;
        else (days.get(date) ?? days.set(date, new Map()).get(date)!).set(pose, { entry, part });
      }

    let added = 0;
    for (const [date, sides] of days) {
      const photos: Partial<Record<PoseId, NewPhoto>> = {};
      for (const [pose, { entry, part }] of sides) {
        const photo = await entry.read();
        const picture = await openPicture(photo);
        // Another program may have made it larger or cut it differently
        const { naturalWidth: width, naturalHeight: height } = picture;
        const fits = height <= 1440 && Math.abs(width / height - 9 / 16) < 0.01;
        photos[pose] = fits ? { photo, part } : await placeShot(photo, { view: CENTRED, part }, picture);
      }
      await this.save(date, photos);
      added += sides.size;
    }
    // What came out of a backup does not need a new one
    if (added && clean) await this.change((db) => db.backedUp(Date.now()));
    return { added, known };
  }

  /** Deletes this person's photos from the device */
  async forget() {
    this.close();
    await forgetShots(NAME(this.userId)).catch(() => {});
    this.publish({ ...NO_PHOTOS, status: 'ready' });
  }
}
