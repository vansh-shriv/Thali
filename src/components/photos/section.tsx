'use client';

import { useRef, useState } from 'react';
import { isAppleMobile, isInstalled } from '../../client/install';
import { handOver, savesByShare } from '../../client/transfer';
import { addDays, formatDate, isoDate } from '../../core/dates';
import { currentWeight } from '../../core/progress';
import { useApp, useData, usePhotos, useProfile } from '../app-provider';
import { useToast } from '../toaster';
import { Button, cx } from '../ui';
import { daysWith, playable } from './look-back';
import { count, megabytes, SHORT, WITH_YEAR } from './parts';
import { NO_ROOM } from './photo-sheet';

const DAY = 864e5;
const BACKUP_EVERY = 30 * DAY;

/** Progress photos on the Progress page. Only words, so that nothing shows by accident. */
export function ProgressPhotos() {
  const { today, open } = useApp();
  const { log } = useData();
  const profile = useProfile();
  const { list, status } = usePhotos();
  const days = daysWith(list);
  const done = days.at(-1) === today;
  const arrived = currentWeight(log, profile) <= profile.goalHigh && playable(list).length > 0;

  const take = (
    <Button tone={arrived || done ? 'soft' : 'main'} onClick={() => open({ type: 'photos', date: today })}>
      {done ? 'Today’s photos' : 'Take today’s photos'}
    </Button>
  );
  return (
    <section className="mt-8 border-t border-line pt-6">
      <h2 className="text-xl leading-tight font-semibold">
        {arrived ? 'You are in your goal range. Watch the whole way' : 'Progress photos'}
      </h2>
      <div className="mt-1.5 max-w-[66ch] space-y-3.5">
        {status === 'opening' && <p className="text-mute">Opening your photos</p>}
        {status === 'blocked' && NO_ROOM}
        {status === 'ready' &&
          (days.length ? (
            <>
              <p>
                <b className="font-semibold">
                  {count(days.length, 'day')}, {count(list.length, 'photo')}.
                </b>{' '}
                <span className="text-mute">
                  Last taken{' '}
                  {done
                    ? 'today'
                    : days.at(-1) === addDays(today, -1)
                      ? 'yesterday'
                      : `on ${formatDate(days.at(-1)!, SHORT)}`}
                  .
                </span>
              </p>
              <div className="flex flex-wrap gap-2">
                {arrived && <Button onClick={() => open({ type: 'look-back' })}>Play it</Button>}
                {take}
                {!arrived && (
                  <Button tone={done ? 'main' : 'soft'} onClick={() => open({ type: 'look-back' })}>
                    Look back
                  </Button>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="space-y-1.5">
                <p>
                  One set a day from the front, the sides and the back. The camera finds you and lines up every photo by
                  itself, so that they later play as one smooth film. From your head to your hips is enough.
                </p>
                <p className="text-mute">
                  They stay on this device and are never uploaded. What finds you in the picture runs on this device
                  too.
                </p>
                {isAppleMobile() && !isInstalled() && (
                  <p>
                    <b className="font-semibold">On an iPhone, first add Thali to your home screen</b> (Share, then “Add
                    to Home Screen”) and take the photos there. Safari can clear a website’s photos after a week without
                    a visit.
                  </p>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {take}
                <Button tone="soft" onClick={() => open({ type: 'look-back', example: true })}>
                  See an example
                </Button>
              </div>
            </>
          ))}
        {status === 'ready' && <Backup />}
      </div>
    </section>
  );
}

function Backup() {
  const { photos, today } = useApp();
  const { list, backedUpAt } = usePhotos();
  const toast = useToast();
  const picker = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState('');
  // The share sheet only opens straight from a tap, and by the time a file is ready, the first tap is long over
  const [ready, setReady] = useState<{ size: number; keep: () => void; leave: () => void } | null>(null);
  const [now] = useState(() => Date.now());

  const fresh = list.filter((photo) => photo.at > backedUpAt);
  const since = backedUpAt || Math.min(...list.map((photo) => photo.at));
  const due = fresh.length > 0 && now - since > BACKUP_EVERY;

  const save = async (entries: typeof list) => {
    setBusy('Putting the photos into one file');
    const name = `thali-photos-${today}.zip`;
    const give = (file: Blob) =>
      savesByShare()
        ? new Promise<boolean>((done) =>
            setReady({ size: file.size, keep: () => void handOver(name, file).then(done), leave: () => done(false) }),
          )
        : handOver(name, file);
    try {
      if (await photos.backUp(entries, give)) toast('Backup saved. Keep it somewhere safe');
    } catch {
      toast('The backup could not be made');
    }
    setReady(null);
    setBusy('');
  };
  const restore = async (files: File[]) => {
    setBusy('Reading the backup');
    try {
      const { added, known } = await photos.restore(files, today);
      toast(
        added
          ? `${count(added, 'photo')} added`
          : known
            ? 'All of those photos are here already'
            : 'No Thali photos were found in that file',
      );
    } catch {
      toast('That file could not be read');
    }
    setBusy('');
  };

  return (
    <div className={cx('text-sm', due ? 'rounded-2xl bg-soft p-4.5' : 'text-mute')}>
      {list.length > 0 && (
        <p>
          {due && <b className="font-semibold">Time for a backup. </b>}
          The photos are only on this device, {megabytes(list.reduce((sum, photo) => sum + photo.bytes, 0))} so far.
          {isAppleMobile() && !isInstalled()
            ? ' Safari can clear them after a week without a visit, so save a copy, add Thali to your home screen and bring them back there.'
            : ' If its browser data is cleared they are gone, so save a copy every month.'}
          {backedUpAt > 0 && ` Last backup: ${formatDate(isoDate(new Date(backedUpAt)), WITH_YEAR)}.`}
        </p>
      )}
      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-base">
        {ready ? (
          <>
            <Button onClick={ready.keep}>Save the backup, {megabytes(ready.size)}</Button>
            <Button tone="plain" onClick={ready.leave}>
              Cancel
            </Button>
          </>
        ) : busy ? (
          <p role="status" className="flex min-h-11 items-center">
            {busy}
          </p>
        ) : (
          <>
            {fresh.length > 0 && (
              <Button tone={due ? 'main' : 'soft'} onClick={() => void save(fresh)}>
                {backedUpAt ? `Back up ${count(fresh.length, 'new photo')}` : 'Back up all photos'}
              </Button>
            )}
            {list.length > 0 && backedUpAt > 0 && (
              <Button tone="plain" onClick={() => void save(list)}>
                Back up everything
              </Button>
            )}
            <Button tone="plain" className={cx(!list.length && '-ml-1.5')} onClick={() => picker.current!.click()}>
              Add photos from a backup
            </Button>
          </>
        )}
      </div>
      <input
        ref={picker}
        type="file"
        accept=".zip,application/zip"
        multiple
        aria-label="Photo backup"
        className="hidden"
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = '';
          if (files.length) void restore(files);
        }}
      />
    </div>
  );
}
