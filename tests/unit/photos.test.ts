import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { pickDays, standIns, timing } from '../../src/client/body/film';
import { PhotoLibrary } from '../../src/client/body/library';
import { turn } from '../../src/client/body/poses';
import { photoSettings } from '../../src/client/body/settings';
import { readZip, writeZip } from '../../src/client/body/zip';
import { buildDay } from '../../src/core/log';
import { trend, trendOn, waistNear } from '../../src/core/progress';

const jpeg = (text: string) => new Blob([text], { type: 'image/jpeg' });
const text = async (blob: Blob | undefined) => blob && new TextDecoder().decode(await blob.arrayBuffer());

describe('the photo library', () => {
  it('keeps the photos of each account apart, and only forgets the ones it is told to', async () => {
    const [mine, theirs] = [new PhotoLibrary('one'), new PhotoLibrary('two')];
    await Promise.all([mine.open(), theirs.open()]);
    await mine.save('2026-12-01', { front: jpeg('f1'), back: jpeg('b1') });
    await mine.save('2026-12-02', { front: jpeg('f2') });
    await theirs.save('2026-12-01', { front: jpeg('other') });

    expect(mine.getSnapshot().list.map((p) => `${p.date} ${p.pose} ${p.bytes}`)).toEqual([
      '2026-12-01 back 2',
      '2026-12-01 front 2',
      '2026-12-02 front 2',
    ]);
    expect(await text(await mine.get('2026-12-01', 'front'))).toBe('f1');
    await mine.save('2026-12-01', { front: jpeg('again') });
    expect(await text(await mine.get('2026-12-01', 'front'))).toBe('again');
    expect(await text(await mine.get('2026-12-01', 'back'))).toBe('b1');

    await mine.remove('2026-12-01');
    expect(mine.getSnapshot().list.map((p) => p.date)).toEqual(['2026-12-02']);
    expect(await mine.get('2026-12-01', 'front')).toBeUndefined();
    await mine.forget();
    await mine.open();
    expect(mine.getSnapshot()).toMatchObject({ status: 'ready', list: [] });
    expect(theirs.getSnapshot().list).toHaveLength(1);
    mine.close();
    theirs.close();
  });

  it('remembers what is backed up, and that a photo added later is not', async () => {
    const photos = new PhotoLibrary('three');
    await photos.open();
    await photos.save('2026-12-01', { front: jpeg('one'), left: jpeg('two') });
    let file: Blob | undefined;
    // Closing the share sheet without saving does not count
    expect(await photos.backUp(photos.getSnapshot().list, async () => false)).toBe(false);
    expect(photos.getSnapshot().backedUpAt).toBe(0);
    await photos.backUp(photos.getSnapshot().list, async (blob) => Boolean((file = blob)));
    const entries = await readZip(file!);
    expect(entries.map((e) => e.name)).toEqual(['2026-12-01 front.jpg', '2026-12-01 left.jpg']);
    expect(await text(await entries[1].read())).toBe('two');

    const { backedUpAt } = photos.getSnapshot();
    expect(backedUpAt).toBeGreaterThan(0);
    await new Promise((done) => setTimeout(done, 5));
    await photos.save('2026-11-20', { front: jpeg('an older one') });
    const fresh = photos.getSnapshot().list.filter((p) => p.at > backedUpAt);
    expect(fresh.map((p) => p.date)).toEqual(['2026-11-20']);
    photos.close();
  });

  it('says so where the browser keeps nothing', async () => {
    const { indexedDB } = globalThis;
    Object.assign(globalThis, {
      indexedDB: {
        open() {
          throw new DOMException('no', 'SecurityError');
        },
      },
    });
    const photos = new PhotoLibrary('four');
    await photos.open();
    Object.assign(globalThis, { indexedDB });
    expect(photos.getSnapshot().status).toBe('blocked');
    await expect(photos.save('2026-12-01', { front: jpeg('x') })).rejects.toThrow();
  });
});

describe('the backup file', () => {
  it('gives back what went in', async () => {
    const files = {
      'a.jpg': new Uint8Array(70_000).map((_, i) => i * 7),
      'दही.jpg': new Uint8Array([1, 2, 3]),
      'empty.jpg': new Uint8Array(),
    };
    const zip = await writeZip(
      Object.entries(files).map(([name, data]) => ({ name, read: async () => new Blob([data]) })),
    );
    const entries = await readZip(zip);
    expect(entries.map((e) => e.name)).toEqual(Object.keys(files));
    for (const { name, read } of entries)
      expect(new Uint8Array(await (await read()).arrayBuffer())).toEqual(files[name as keyof typeof files]);
  });

  it('reads one that another program unpacked and packed again', async () => {
    const zip = Buffer.from(
      'UEsDBBQAAgAIANF1m11XN2KFCwAAACMAAAAUABwAMjAyNi0xMi0wMSBmcm9udC5qcGdVVAkAA3LXMGty1zBrdXgLAAEEAAAAAAQAAAAAy0jNyclXyMBHAgBQSwMECgAAAAAA0XWbXQAAAAAAAAAAAAAAAAIAHABkL1VUCQADctcwa3LXMGt1eAsAAQQAAAAABAAAAABQSwMEFAACAAgA0XWbXVc3YoULAAAAIwAAABUAHABkLzIwMjYtMTItMDIgYmFjay5KUEdVVAkAA3LXMGty1zBrdXgLAAEEAAAAAAQAAAAAy0jNyclXyMBHAgBQSwECHgMUAAIACADRdZtdVzdihQsAAAAjAAAAFAAYAAAAAAABAAAApIEAAAAAMjAyNi0xMi0wMSBmcm9udC5qcGdVVAUAA3LXMGt1eAsAAQQAAAAABAAAAABQSwECHgMKAAAAAADRdZtdAAAAAAAAAAAAAAAAAgAYAAAAAAAAABAA7UFZAAAAZC9VVAUAA3LXMGt1eAsAAQQAAAAABAAAAABQSwECHgMUAAIACADRdZtdVzdihQsAAAAjAAAAFQAYAAAAAAABAAAApIGVAAAAZC8yMDI2LTEyLTAyIGJhY2suSlBHVVQFAANy1zBrdXgLAAEEAAAAAAQAAAAAUEsFBgAAAAADAAMA/QAAAO8AAAAAAA==',
      'base64',
    );
    const entries = (await readZip(new Blob([zip]))).filter((e) => !e.name.endsWith('/'));
    expect(entries.map((e) => e.name)).toEqual(['2026-12-01 front.jpg', 'd/2026-12-02 back.JPG']);
    for (const { read } of entries) expect(await text(await read())).toBe('hello hello hello hello hello hello');
  });

  it('refuses other files', async () => {
    await expect(readZip(jpeg('not a zip'))).rejects.toThrow('not a ZIP');
  });
});

describe('taking photos', () => {
  it('says the right turn, also when sides are left out', () => {
    expect(turn('front', 'left')).toBe('Quarter turn to your right');
    expect(turn('front', 'back')).toBe('Turn around');
    expect(turn('left', 'right')).toBe('Turn around');
    expect(turn('front', 'right')).toBe('Quarter turn to your left');
  });

  it('keeps the sides in order, and always at least one', () => {
    for (const id of ['back', 'front', 'left'] as const) photoSettings.toggle(id);
    expect(photoSettings.get().poses).toEqual(['right']);
    photoSettings.toggle('right');
    expect(photoSettings.get().poses).toEqual(['right']);
    photoSettings.toggle('front');
    expect(photoSettings.get().poses).toEqual(['front', 'right']);
  });
});

describe('the film', () => {
  it('takes its time over a few days and never drags on', () => {
    expect(timing(1).total).toBeLessThan(2);
    expect(timing(3).step).toBe(1.4);
    for (const days of [2, 7, 30, 110]) {
      expect(timing(days).total).toBeGreaterThan(6);
      expect(timing(days).total).toBeLessThan(21);
    }
  });

  it('leaves out days of a long time evenly, but never the first or the last', () => {
    const year = Array.from({ length: 365 }, (_, i) => i);
    const shown = pickDays(year);
    expect(shown).toHaveLength(110);
    expect([shown[0], shown.at(-1)]).toEqual([0, 364]);
    expect(Math.max(...shown.slice(1).map((d, i) => d - shown[i]))).toBeLessThanOrEqual(4);
    expect(pickDays([1, 2, 3])).toEqual([1, 2, 3]);
  });

  it('shows the last photo there was for a side that was not taken', () => {
    const has = (date: string) => ['b', 'd'].includes(date);
    expect(standIns(['a', 'b', 'c', 'd', 'e'], has)).toEqual(['b', 'b', 'b', 'd', 'd']);
  });

  it('knows the weight on a day without a weigh-in', () => {
    const points = trend([
      { date: '2026-12-01', kg: 80 },
      { date: '2026-12-11', kg: 80 },
    ]).map((p, i) => ({ ...p, trend: 80 - i }));
    expect(trendOn(points, '2026-12-06')).toBeCloseTo(79.5);
    expect(trendOn(points, '2026-11-01')).toBe(80);
    expect(trendOn(points, '2027-01-01')).toBe(79);
    expect(trendOn([], '2026-12-06')).toBeNull();
  });

  it('takes the closest waist measurement within ten days', () => {
    const measured: [string, number | null][] = [
      ['2026-12-01', 96],
      ['2026-12-08', 95],
      ['2026-12-09', null],
    ];
    const none = { weight: null, water: null, steps: null, sleep: null };
    const log = Object.fromEntries(measured.map(([date, waist]) => [date, buildDay(date, { ...none, waist }, [], [])]));
    expect(waistNear(log, '2026-12-06')).toBe(95);
    expect(waistNear(log, '2026-12-02')).toBe(96);
    expect(waistNear(log, '2026-12-30')).toBeNull();
  });
});
