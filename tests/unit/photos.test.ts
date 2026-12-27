import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { inOrder } from '../../src/client/body/booth';
import { pickDays, standIns, timing } from '../../src/client/body/film';
import { PhotoLibrary } from '../../src/client/body/library';
import { isVideo, stillMoments } from '../../src/client/body/moments';
import { turn } from '../../src/client/body/poses';
import { turningTime } from '../../src/client/body/session';
import { fromName, nameOf } from '../../src/client/body/shots';
import { photoSettings, TIMERS } from '../../src/client/body/settings';
import { readZip, writeZip } from '../../src/client/body/zip';
import { buildDay } from '../../src/core/log';
import { trend, trendOn, waistNear } from '../../src/core/progress';

const jpeg = (text: string) => new Blob([text], { type: 'image/jpeg' });
const shot = (text: string) => ({ photo: jpeg(text), part: 'upper' as const });
const text = async (blob: Blob | undefined) => blob && new TextDecoder().decode(await blob.arrayBuffer());

describe('the photo library', () => {
  it('keeps the photos of each account apart, and only forgets the ones it is told to', async () => {
    const [mine, theirs] = [new PhotoLibrary('one'), new PhotoLibrary('two')];
    await Promise.all([mine.open(), theirs.open()]);
    await mine.save('2026-12-01', { front: shot('f1'), back: shot('b1') });
    await mine.save('2026-12-02', { front: shot('f2') });
    await theirs.save('2026-12-01', { front: shot('other') });

    expect(mine.getSnapshot().list.map((p) => `${p.date} ${p.pose} ${p.bytes}`)).toEqual([
      '2026-12-01 back 2',
      '2026-12-01 front 2',
      '2026-12-02 front 2',
    ]);
    expect(await text(await mine.get('2026-12-01', 'front'))).toBe('f1');
    await mine.save('2026-12-01', { front: shot('again') });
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
    await photos.save('2026-12-01', { front: shot('one'), left: shot('two') });
    let file: Blob | undefined;
    // Closing the share sheet without saving does not count
    expect(await photos.backUp(photos.getSnapshot().list, async () => false)).toBe(false);
    expect(photos.getSnapshot().backedUpAt).toBe(0);
    await photos.backUp(photos.getSnapshot().list, async (blob) => Boolean((file = blob)));
    const entries = await readZip(file!);
    expect(entries.map((e) => e.name)).toEqual(['2026-12-01 front upper.jpg', '2026-12-01 left upper.jpg']);
    expect(await text(await entries[1].read())).toBe('two');

    const { backedUpAt } = photos.getSnapshot();
    expect(backedUpAt).toBeGreaterThan(0);
    await new Promise((done) => setTimeout(done, 5));
    await photos.save('2026-11-20', { front: shot('an older one') });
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
    await expect(photos.save('2026-12-01', { front: shot('x') })).rejects.toThrow();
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

  it('gives someone who needs a longer way back more time for the turns as well', () => {
    expect(TIMERS.slice(1).map(turningTime)).toEqual([4, 5, 6, 9, 12]);
    expect(turningTime(0)).toBe(6);
  });

  it('puts several photos in the order they were taken, unless they were copied all at once', () => {
    const file = (name: string, lastModified: number) => new File([], name, { lastModified });
    const names = (files: File[]) => files.map(({ name }) => name).join('');
    expect(names(inOrder([file('c', 90_000), file('a', 60_000), file('b', 75_000)]))).toBe('abc');
    expect(names(inOrder([file('c', 60_900), file('a', 60_000), file('b', 60_400)]))).toBe('cab');
  });

  it('knows a video when it sees one', () => {
    expect(isVideo(new File([], 'IMG_0001.MOV'))).toBe(true);
    expect(isVideo(new File([], 'x', { type: 'video/mp4' }))).toBe(true);
    expect(isVideo(new File([], 'movie.jpg', { type: 'image/jpeg' }))).toBe(false);
  });
});

describe('the name of a photo in a backup', () => {
  it('says which day and side it is, and how much of the body it shows', () => {
    const upper = { date: '2026-12-27', pose: 'front', part: 'upper' } as const;
    expect(nameOf(upper)).toBe('2026-12-27 front upper.jpg');
    expect(fromName(nameOf(upper))).toEqual(upper);
    // The first photos showed the whole body and do not say so
    expect(nameOf({ date: '2026-12-27', pose: 'back' })).toBe('2026-12-27 back.jpg');
    expect(fromName('My photos/2026-12-27 BACK.JPEG')).toEqual({ ...upper, pose: 'back', part: 'whole' });
    expect(fromName('2026-12-27 dinner.jpg')).toBeNull();
  });
});

describe('the timer that was chosen before', () => {
  afterEach(() => vi.unstubAllGlobals());
  const timer = async (saved: object) => {
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(saved) });
    vi.resetModules();
    return (await import('../../src/client/body/settings')).photoSettings.get().timer;
  };
  it('is kept, or becomes the next longer one there is', async () => {
    expect(await timer({ timer: 0 })).toBe(0);
    expect(await timer({ timer: 5 })).toBe(5);
    expect(await timer({ timer: 15 })).toBe(20);
    expect(await timer({ timer: 99 })).toBe(10);
    expect(await timer({})).toBe(10);
  });
});

describe('the moments of a video', () => {
  type Body = [place: number, size: number];
  const [FRONT, SIDE, CLOSE, AWAY]: Body[] = [[200, 60], [200, 30], [200, 190], [-90, 60]]; // prettier-ignore
  /** Draws a room as a row of dots with a body in it. A part that ends as it begins is someone standing still. */
  const film = (...parts: [from: Body, to: Body, pictures: number][]) => {
    const pictures: Float32Array[] = [];
    const rests: [number, number][] = [];
    let random = 7;
    for (const [from, to, length] of parts) {
      if (from === to) rests.push([pictures.length, pictures.length + length - 1]);
      for (let i = 0; i < length; i++) {
        const [place, size] = from.map((value, k) => value + ((to[k] - value) * i) / length);
        pictures.push(
          Float32Array.from({ length: 400 }, (_, at) => {
            random = (random * 16807) % 2147483647;
            return (Math.abs(at - place) < size ? 60 : -20) + (random % 5);
          }),
        );
      }
    }
    return { pictures, rests };
  };
  /** For each moment, which of the rests it is in, counted from 0 */
  const found = ({ pictures, rests }: ReturnType<typeof film>, count = 4) =>
    stillMoments(pictures, count, 0.3).map((at) => rests.findIndex(([from, to]) => at >= from && at <= to));
  /** The four sides, each for as many pictures as asked for, with turns in between */
  const four = (still: number[], front = FRONT, side = SIDE, turn = 4): Parameters<typeof film> => [
    [front, front, still[0]],
    [front, side, turn],
    [side, side, still[1]],
    [side, front, turn],
    [front, front, still[2]],
    [front, side, turn],
    [side, side, still[3]],
  ];

  it('are the ones when someone stood still, however long that was', () => {
    expect(found(film([CLOSE, FRONT, 8], ...four([10, 10, 10, 10]), [SIDE, CLOSE, 8]))).toEqual([0, 1, 2, 3]);
    expect(found(film([CLOSE, FRONT, 8], ...four([24, 6, 9, 7]), [SIDE, CLOSE, 8]))).toEqual([0, 1, 2, 3]);
  });

  it('are found as well when someone is far away or turns slowly, so that little moves', () => {
    const [far, farSide, left, right]: Body[] = [[200, 14], [200, 9], [-20, 14], [420, 14]]; // prettier-ignore
    const sides = four([10, 10, 10, 10], far, farSide);
    const again: Parameters<typeof film> = [[farSide, far, 4], [far, far, 9], [far, CLOSE, 10]]; // prettier-ignore
    expect(found(film([CLOSE, far, 10], ...sides, ...again))).toEqual([0, 1, 2, 3]);
    expect(found(film([left, left, 12], [left, far, 8], ...sides, [farSide, right, 8], [right, right, 9]))).toEqual([
      1, 2, 3, 4,
    ]);
    const slow = four([10, 10, 10, 10], FRONT, SIDE, 12);
    expect(found(film([CLOSE, FRONT, 6], ...slow, [SIDE, CLOSE, 6]))).toEqual([0, 1, 2, 3]);
  });

  it('leave out the empty room, a pause on the way, and one more look at the front', () => {
    const empty = film([AWAY, AWAY, 12], [AWAY, FRONT, 6], ...four([10, 10, 10, 10]), [SIDE, AWAY, 6], [AWAY, AWAY, 9]);
    expect(found(empty)).toEqual([1, 2, 3, 4]);
    const half: Body = [200, 120];
    const pause = film([CLOSE, half, 5], [half, half, 3], [half, FRONT, 4], ...four([10, 10, 10, 10]));
    expect(found(pause)).toEqual([1, 2, 3, 4]);
    expect(found(film(...four([12, 5, 12, 12]), [SIDE, FRONT, 4], [FRONT, FRONT, 12]))).toEqual([0, 1, 2, 3]);
  });

  it('are a guess when there are too few, so that nothing is missing', () => {
    expect(found(film(...four([10, 10, 10, 10]).slice(0, 5)))).toEqual([0, 0, 1, 2]);
    // Always on the move: at least they are four different moments
    const moving = stillMoments(film([CLOSE, AWAY, 41]).pictures, 4, 0.3);
    for (const [k, at] of moving.slice(1).entries()) expect(at - moving[k]).toBeGreaterThan(5);
    expect(stillMoments(film([FRONT, FRONT, 5]).pictures, 4, 0.3)).toEqual(
      [0.8, 1.6, 2.4, 3.2].map((x) => expect.closeTo(x)),
    );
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
