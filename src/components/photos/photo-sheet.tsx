'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { inOrder, matchShots, openPicture, type NewShots } from '../../client/body/booth';
import type { Step } from '../../client/body/lining';
import { findBody } from '../../client/body/models';
import { isVideo } from '../../client/body/moments';
import { poseOf, POSES, type PoseId } from '../../client/body/poses';
import { photoSettings, TIMERS } from '../../client/body/settings';
import { isAppleMobile } from '../../client/install';
import { formatDate } from '../../core/dates';
import { useApp, usePhotos } from '../app-provider';
import { FileBox, FileTile, tile } from '../sheets/photo-picker';
import { useToast } from '../toaster';
import { Button, buttonClass, cx, ErrorText, Icon, Segmented, Sheet } from '../ui';
import { Aligner } from './aligner';
import { CameraStage } from './camera-stage';
import { FilmStage } from './film-stage';
import { LineUp } from './line-up';
import { BlobPhoto, count, isPhone, Outline, SIDE, Stage, usePhotoSettings, WITH_YEAR } from './parts';

const ALL = POSES.map((pose) => pose.id);
const EITHER = 'image/*,video/*';
type FullScreen =
  | { kind: 'camera'; only?: PoseId }
  | { kind: 'line-up'; steps: Step[] }
  | { kind: 'by-hand'; step: Step }
  | { kind: 'film'; file: File };

export const NO_ROOM = (
  <p className="text-mute">
    This browser does not let Thali keep photos, which happens in private windows. Open Thali in a normal window to use
    them.
  </p>
);

/** The photos of one day: take them, line them up, and keep them on this device */
export function PhotoSheet({ initialDate, kept }: { initialDate: string; kept?: NewShots }) {
  const { photos, today, open, close } = useApp();
  const { list, status } = usePhotos();
  const { poses } = usePhotoSettings();
  const toast = useToast();
  const [phone] = useState(isPhone);
  const [date, setDate] = useState(initialDate);
  const [shots, setShots] = useState<NewShots>(kept ?? {});
  const [stage, setStage] = useState<FullScreen | null>(null);
  const [problem, setProblem] = useState('');
  const [tip, setTip] = useState('');
  const [busy, setBusy] = useState(false);
  // Where a page cannot use the camera, the photos come from the camera app, the gallery or a video instead
  const [live, setLive] = useState(() => Boolean(navigator.mediaDevices?.getUserMedia));
  const [picked, setPicked] = useState<PoseId | null>(null);
  // Getting the finder ready takes a moment, so that starts before anybody waits for it
  useEffect(() => {
    if (status !== 'ready') return;
    const soon = setTimeout(() => void findBody().catch(() => {}), 500);
    return () => clearTimeout(soon);
  }, [status]);

  const saved = list.filter((photo) => photo.date === date).map((photo) => photo.pose);
  const taken = Object.keys(shots).length;

  if (status === 'blocked')
    return (
      <Sheet title="Progress photos" onClose={close}>
        {NO_ROOM}
      </Sheet>
    );

  const leave = () => {
    close();
    if (taken) toast(`${count(taken, 'photo')} not saved`, () => open({ type: 'photos', date, kept: shots }));
  };
  const save = async () => {
    setBusy(true);
    try {
      await photos.save(date, shots);
    } catch (error) {
      setBusy(false);
      return setProblem(
        error instanceof DOMException && error.name === 'QuotaExceededError'
          ? 'There is no room left on this device. Back up your photos, delete some older days and try again.'
          : 'The photos could not be saved. Try again.',
      );
    }
    close();
    toast(`${count(taken, 'photo')} saved on this device`);
  };
  const clear = () => {
    setProblem('');
    setTip('');
  };
  const shoot = (only?: PoseId) => {
    clear();
    setStage({ kind: 'camera', only });
  };
  /** A video, or photos. Several photos go to the sides in the order in which they were taken. */
  const add = async (files: File[]) => {
    clear();
    const video = files.find(isVideo);
    if (video) return setStage({ kind: 'film', file: video });
    const free = poses.filter((id) => !shots[id] && !saved.includes(id));
    const sides = picked && files.length === 1 ? [picked] : free.length >= files.length ? free : ALL;
    const found: Step[] = [];
    for (const source of inOrder(files)) {
      if (found.length === sides.length) break;
      try {
        found.push({ pose: sides[found.length], photo: { source, picture: await openPicture(source) } });
      } catch {
        setProblem(
          files.length > 1
            ? 'One of the photos could not be opened here.'
            : 'That photo could not be opened here. Try another one.',
        );
      }
    }
    if (found.length) setStage({ kind: 'line-up', steps: found });
  };
  /** New photos go into the sheet. If one has no legs in it, the others leave them out as well. */
  const put = (all: NewShots) => {
    setStage(null);
    setShots(all);
    void matchShots(all).then(
      (better) =>
        setShots((now) => {
          const still = Object.entries(better).filter(([id, shot]) => now[id as PoseId]?.source === shot.source);
          return still.length ? { ...now, ...Object.fromEntries(still) } : now;
        }),
      () => {},
    );
  };
  const keep = (fresh: NewShots) => {
    const all = { ...shots, ...fresh };
    put(all);
    // Without a camera that goes around, the next side is offered right away
    const next = poses.find((id) => !all[id] && !saved.includes(id)) ?? ALL.find((id) => !all[id]) ?? null;
    setPicked(live || Object.keys(fresh).length > 1 ? null : next);
  };
  const gallery = (
    <FileTile icon="picture" accept={EITHER} multiple onFiles={(files) => void add(files)}>
      {phone ? 'From gallery' : 'Choose files'}
    </FileTile>
  );

  const shot = picked && shots[picked];
  return (
    <Sheet
      title={date === today ? 'Today’s photos' : `Photos, ${formatDate(date, WITH_YEAR)}`}
      onClose={leave}
      tall
      footer={
        taken > 0 ? (
          <>
            <Button className="flex-1" busy={busy} onClick={() => void save()}>
              Save {count(taken, 'photo')}
            </Button>
            {live && (
              <Button tone="soft" onClick={() => shoot()}>
                Take again
              </Button>
            )}
          </>
        ) : (
          live &&
          !picked && (
            <>
              <Button className="flex-1 max-[374px]:px-3" onClick={() => shoot()}>
                Open the camera
              </Button>
              <label
                className={buttonClass(
                  'soft',
                  'relative cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-act max-[374px]:px-3',
                )}
              >
                {phone ? 'From gallery' : 'Choose files'}
                <FileBox accept={EITHER} multiple onFiles={(files) => void add(files)} />
              </label>
            </>
          )
        )
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-4 gap-2">
          {ALL.map((id) => {
            const old = saved.includes(id);
            const fresh = shots[id];
            return (
              <button
                key={id}
                type="button"
                aria-pressed={id === picked}
                aria-label={`${poseOf(id).name}${fresh ? ', new photo' : old ? ', saved' : ''}`}
                onClick={() => {
                  clear();
                  setPicked(id === picked ? null : id);
                }}
                className="touch-manipulation space-y-1.5 text-sm font-medium"
              >
                <span
                  className={cx(
                    'photo-frame bg-soft text-mute',
                    id === picked && 'outline-2 outline-offset-2 outline-act',
                  )}
                >
                  {fresh ? (
                    <BlobPhoto blob={fresh.photo} alt="" className="absolute inset-0 size-full object-cover" />
                  ) : (
                    <Outline pose={id} />
                  )}
                  {/* Saved photos stay out of sight here. They are shown by "Look back". */}
                  {old && !fresh && (
                    <span className="absolute inset-0 m-auto grid size-8.5 place-items-center rounded-full bg-act text-on-act">
                      <Icon name="check" className="size-5" />
                    </span>
                  )}
                </span>
                <span className="block">{SIDE[id]}</span>
              </button>
            );
          })}
        </div>
        <ErrorText>{problem}</ErrorText>
        {tip && <p className="text-mute">{tip}</p>}

        {picked ? (
          <section>
            <h3 className="font-semibold">{poseOf(picked).name}</h3>
            <p className="mt-0.5 mb-3 text-mute">
              {shot
                ? 'Lined up by itself. If it is not quite right, line it up by hand.'
                : saved.includes(picked)
                  ? 'Saved for this day. A new photo replaces it.'
                  : poseOf(picked).stand}
            </p>
            {shot ? (
              <div className="flex flex-wrap gap-2">
                <Button
                  tone="soft"
                  onClick={() =>
                    void openPicture(shot.source).then((picture) =>
                      setStage({
                        kind: 'by-hand',
                        step: {
                          pose: picked,
                          photo: { source: shot.source, picture },
                          place: { view: shot.view, part: shot.part },
                        },
                      }),
                    )
                  }
                >
                  Line it up
                </Button>
                <Button
                  tone="plain"
                  onClick={() => setShots(Object.fromEntries(Object.entries(shots).filter(([id]) => id !== picked)))}
                >
                  Remove
                </Button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                {live ? (
                  <button type="button" className={tile()} onClick={() => shoot(picked)}>
                    <Icon name="camera" className="size-7 text-act" />
                    Take with timer
                  </button>
                ) : (
                  phone && (
                    <FileTile icon="camera" capture="user" onFiles={(files) => void add(files)}>
                      Take a photo
                    </FileTile>
                  )
                )}
                {gallery}
              </div>
            )}
          </section>
        ) : taken > 0 ? (
          <p className="text-mute">Tap a photo to line it up by hand, take it again or remove it.</p>
        ) : (
          <>
            {live ? (
              <WithTimer phone={phone} />
            ) : phone ? (
              <WithVideo onFiles={(files) => void add(files)}>{gallery}</WithVideo>
            ) : (
              <section>
                <h3 className="font-semibold">Photos or a video</h3>
                <p className="mt-0.5 mb-3 text-mute">
                  Choose a photo for each side, or a video in which you turn around and stand still for a moment on each
                  side. The photos are picked out of it.
                </p>
                {gallery}
              </section>
            )}
            <Tips phone={phone} />
            {!live && phone && (
              <p className="text-sm text-mute">
                Rather take photos? Use the timer in your camera app, then choose all of them together from the gallery.
              </p>
            )}
          </>
        )}

        <label className="flex items-center gap-3 pt-1 text-sm font-medium">
          Day
          <input
            type="date"
            value={date}
            max={today}
            onChange={(e) => e.target.value && e.target.value <= today && setDate(e.target.value)}
            className="field-input w-auto font-normal"
          />
        </label>
      </div>

      {stage?.kind === 'camera' && (
        <CameraStage
          only={stage.only}
          onDone={(fresh) => {
            put({ ...shots, ...fresh });
            if (Object.keys(fresh).length) setPicked(null);
          }}
          onFail={(why) => {
            setStage(null);
            setLive(false);
            setPicked(null);
            const instead = phone ? 'film yourself' : 'choose photos or a video';
            setProblem(
              why === 'blocked'
                ? `The camera is blocked. Allow it for this site in your browser settings, or ${instead} instead.`
                : `No camera was found. You can ${instead} instead.`,
            );
          }}
        />
      )}
      {stage?.kind === 'line-up' && (
        <LineUp
          steps={stage.steps}
          onClose={() => setStage(null)}
          onDone={(fresh, found) => {
            keep(fresh);
            if (found)
              setTip(
                Object.keys(fresh).length > 1
                  ? 'You were found in all of them, and they are lined up.'
                  : 'You were found in it, and it is lined up.',
              );
          }}
        />
      )}
      {stage?.kind === 'by-hand' && (
        <Stage label="Line it up" onClose={() => setStage(null)}>
          <Aligner steps={[stage.step]} onClose={() => setStage(null)} onDone={keep} />
        </Stage>
      )}
      {stage?.kind === 'film' && (
        <FilmStage
          file={stage.file}
          onClose={() => setStage(null)}
          onFail={() => {
            setStage(null);
            setProblem('That video could not be opened here. Try another one, or take photos instead.');
          }}
          onDone={(fresh, [width, height]) => {
            keep(fresh);
            if (Math.min(width, height) < 600)
              setTip(
                `The photos are a little soft, because the video has only ${width} by ${height} pixels. For sharper ones, film with your camera app and choose the video from the gallery.`,
              );
          }}
        />
      )}
    </Sheet>
  );
}

const Tips = ({ phone }: { phone: boolean }) => (
  <ul className="space-y-2.5 text-mute [&_b]:font-semibold [&_b]:text-ink">
    <li>
      <b>Same place, same light.</b> Daylight from the front works best.
    </li>
    <li>
      <b>{phone ? 'Phone upright' : 'Camera'} at chest height,</b> about a metre away. Your legs do not have to be in
      the picture.
    </li>
    <li>
      <b>Fitted clothes you feel good in,</b> the same kind each time.
    </li>
  </ul>
);

const TIMES = TIMERS.map((value) => ({ value, label: value ? `${value} s` : 'Auto' }));
/** For someone who is alone and has a camera that this page can use */
function WithTimer({ phone }: { phone: boolean }) {
  const { timer } = usePhotoSettings();
  return (
    <section>
      <h3 className="font-semibold">Alone? Use the timer</h3>
      <p className="mt-0.5 mb-3 text-mute">
        {phone ? 'Lean the phone against something and step' : 'Step'} back until your head and hips are in the picture.
        The camera finds you and draws a line around you. A voice tells you when to turn, so turn the volume up.
      </p>
      <Segmented
        label="Timer"
        options={TIMES}
        value={timer}
        onChange={(value) => photoSettings.set({ timer: value })}
      />
      <p className="mt-2 text-sm text-mute">Auto takes the photo as soon as you are in the picture.</p>
    </section>
  );
}
/**
 * For someone who is alone where this page cannot use the camera. An iPhone makes tiny videos (360 by 480) when a page
 * starts the recording, so there the camera app has to: https://bugs.webkit.org/show_bug.cgi?id=197216
 */
function WithVideo({ onFiles, children }: { onFiles: (files: File[]) => void; children: ReactNode }) {
  const [apple] = useState(isAppleMobile);
  return (
    <section>
      <h3 className="font-semibold">Alone? Film yourself</h3>
      <ol className="mt-1 mb-3.5 list-decimal space-y-2 pl-5 text-pretty text-mute marker:font-semibold marker:text-act">
        <li>{apple ? 'Open your camera app, lean' : 'Lean'} the phone against something and start a video.</li>
        <li>
          Step back. Stand still for three seconds on each side, and make a quarter turn to your right in between.
        </li>
        <li>
          {apple ? 'Come back and choose the video from your gallery.' : 'Stop the video.'} The photos are picked out of
          it.
        </li>
      </ol>
      <div className={cx('grid gap-2.5', !apple && 'grid-cols-2')}>
        {!apple && (
          <FileTile icon="film" accept="video/*" capture="user" onFiles={onFiles}>
            Film myself
          </FileTile>
        )}
        {children}
      </div>
    </section>
  );
}
