'use client';

import { useState } from 'react';
import { CENTRED, openPicture, placeShot, type View } from '../../client/body/booth';
import { poseOf, POSES, type PoseId } from '../../client/body/poses';
import type { NewShots } from '../../client/body/session';
import { formatDate } from '../../core/dates';
import { useApp, usePhotos } from '../app-provider';
import { FileTile, tile } from '../sheets/photo-picker';
import { useToast } from '../toaster';
import { Button, cx, ErrorText, Icon, Sheet } from '../ui';
import { AlignStage } from './align-stage';
import { CameraStage } from './camera-stage';
import { BlobPhoto, count, isPhone, Outline, SIDE, usePhotoSettings, WITH_YEAR } from './parts';

const ALL = POSES.map((pose) => pose.id);
type Stage =
  | { kind: 'camera'; only?: PoseId }
  | { kind: 'align'; pose: PoseId; source: Blob; picture: HTMLImageElement; view: View };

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
  const [stage, setStage] = useState<Stage | null>(null);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  // Where a page cannot use the camera, the photos come from the camera app or the gallery instead
  const [live, setLive] = useState(() => Boolean(navigator.mediaDevices?.getUserMedia));

  const saved = list.filter((photo) => photo.date === date).map((photo) => photo.pose);
  const nextEmpty = (have: NewShots) =>
    poses.find((id) => !have[id] && !saved.includes(id)) ?? ALL.find((id) => !have[id]) ?? null;
  const [picked, setPicked] = useState<PoseId | null>(() => (live ? null : nextEmpty(shots)));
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
      await photos.save(date, Object.fromEntries(Object.entries(shots).map(([id, shot]) => [id, shot.photo])));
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
  const shoot = (only?: PoseId) => {
    setProblem('');
    setStage({ kind: 'camera', only });
  };
  const choose = async (pose: PoseId, file: Blob) => {
    setProblem('');
    try {
      setStage({ kind: 'align', pose, source: file, picture: await openPicture(file), view: CENTRED });
    } catch {
      setProblem('That photo could not be opened here. Try another one.');
    }
  };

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
          live && (
            <Button className="flex-1" onClick={() => shoot()}>
              Open the camera
            </Button>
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
                  setProblem('');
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

        {picked ? (
          <section>
            <h3 className="font-semibold">{poseOf(picked).name}</h3>
            <p className="mt-0.5 mb-3 text-mute">
              {shot
                ? 'Move it until the body fits the outline, or take another one.'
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
                      setStage({ kind: 'align', pose: picked, source: shot.source, picture, view: shot.view }),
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
                    Only this side
                  </button>
                ) : (
                  phone && (
                    <FileTile icon="camera" capture="user" onPhoto={(file) => void choose(picked, file)}>
                      Take a photo
                    </FileTile>
                  )
                )}
                <FileTile icon="picture" onPhoto={(file) => void choose(picked, file)}>
                  {phone ? 'From gallery' : 'Choose a photo'}
                </FileTile>
              </div>
            )}
          </section>
        ) : taken > 0 ? (
          <p className="text-mute">Tap a photo to line it up with the outline, take it again or remove it.</p>
        ) : (
          <Tips phone={phone} />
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
          date={date}
          only={stage.only}
          onDone={(fresh) => {
            setStage(null);
            setShots({ ...shots, ...fresh });
            if (Object.keys(fresh).length) setPicked(null);
          }}
          onFail={(why) => {
            setStage(null);
            setLive(false);
            setPicked(nextEmpty(shots));
            setProblem(
              `${why === 'blocked' ? 'The camera is blocked. Allow it for this site in your browser settings' : 'No camera was found'}${
                phone
                  ? '. Or use your camera app, and line each photo up with the outline.'
                  : why === 'blocked'
                    ? ', or choose photos instead.'
                    : '. Choose photos instead.'
              }`,
            );
          }}
        />
      )}
      {stage?.kind === 'align' && (
        <AlignStage
          pose={stage.pose}
          picture={stage.picture}
          initial={stage.view}
          onClose={() => setStage(null)}
          onDone={(view) => {
            const { pose, source, picture } = stage;
            void placeShot(source, view, picture).then((placed) => {
              const all = { ...shots, [pose]: placed };
              setShots(all);
              setPicked(live ? null : nextEmpty(all));
              setStage(null);
            });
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
      <b>{phone ? 'Phone upright' : 'Camera'} at hip height,</b> about 2.5 metres away
      {phone && '. Lean it against something steady'}.
    </li>
    <li>
      <b>Fitted clothes you feel good in,</b> the same kind each time.
    </li>
    <li>
      <b>Volume up.</b> A voice counts down and tells you when to turn, so you need no help.
    </li>
  </ul>
);
