'use client';

import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from 'react';
import { askTilt, asksForTilt, watchTilt } from '../../client/body/booth';
import { POSES, type PoseId } from '../../client/body/poses';
import { PhotoSession, type NewShots } from '../../client/body/session';
import { photoSettings, TIMERS } from '../../client/body/settings';
import { usePhotos } from '../app-provider';
import { Button, cx, Icon, IconButton, type IconName } from '../ui';
import {
  isPhone,
  Lines,
  Outline,
  ROUND,
  Side,
  SIDE,
  Sides,
  Stage,
  STAGE_BUTTON,
  StageBottom,
  StageFoot,
  StageTop,
  StageWords,
  StoredPhoto,
  usePhotoSettings,
} from './parts';

type Props = {
  /** The day the photos are for. The last photo before it can be shown inside the outline. */
  date: string;
  /** To take one side again */
  only?: PoseId;
  /** Gets the photos that were taken. If the camera was closed early, those are the ones up to then. */
  onDone: (shots: NewShots) => void;
  onFail: (why: 'blocked' | 'none') => void;
};

export function CameraStage({ date, only, onDone, onFail }: Props) {
  const settings = usePhotoSettings();
  const { list } = usePhotos();
  const [phone] = useState(isPhone);
  const [leaning, setLeaning] = useState(false);
  const [session] = useState(() => new PhotoSession());
  const state = useSyncExternalStore(session.subscribe, session.getSnapshot, session.getSnapshot);
  const video = useRef<HTMLVideoElement>(null);

  const leave = () => onDone(session.shots);
  const onLeave = useEffectEvent(leave);
  const onFailed = useEffectEvent(onFail);
  const { camera } = settings;
  useEffect(() => {
    let gone = false;
    session
      .open(video.current!, camera, () => onLeave())
      .catch((error: unknown) => {
        if (!gone) onFailed(error instanceof DOMException && error.name === 'NotAllowedError' ? 'blocked' : 'none');
      });
    return () => {
      gone = true;
      session.close();
    };
  }, [session, camera]);
  useEffect(() => {
    const check = () => document.hidden && onLeave();
    document.addEventListener('visibilitychange', check);
    return () => document.removeEventListener('visibilitychange', check);
  }, []);

  const order = only ? [only] : settings.poses;
  const pose = state.pose ?? order[0];
  const last = list.findLast((photo) => photo.pose === pose && photo.date < date)?.date;
  const start = async () => {
    // If a photo cannot be taken, what there is so far is still worth keeping
    if (await session.start(order, settings.timer).catch(() => true)) leave();
  };
  const stop = () => (state.done.length ? leave() : session.stop());

  let words = 'Start the timer, then step back until your head and feet touch the lines.';
  if (!state.ready) words = 'Allow the camera to begin';
  else if (state.running) words = state.say;
  else if (leaning) words = 'Stand the phone more upright.';
  else if (state.sleepy && phone) words += ' Set your screen to stay on for a minute, or it may go dark halfway.';

  return (
    <Stage label="Camera" onClose={leave}>
      <StageTop close="Close the camera" onClose={leave}>
        <Sides label="Sides to take">
          {POSES.filter((p) => !only || p.id === only).map(({ id }) => {
            const done = state.done.includes(id);
            const on = Boolean(only) || settings.poses.includes(id);
            return (
              <Side
                key={id}
                look={state.running && id === pose ? 'now' : !on ? 'off' : done ? 'done' : 'on'}
                aria-pressed={on}
                disabled={state.running || Boolean(only)}
                onClick={() => photoSettings.toggle(id)}
              >
                {done && <Icon name="check" className="size-4 max-[374px]:hidden" />}
                {SIDE[id]}
              </Side>
            );
          })}
        </Sides>
      </StageTop>

      <div className="photo-stage-middle">
        <div className="photo-frame">
          <div className={cx('absolute inset-0', state.mirrored && '-scale-x-100')}>
            <video
              ref={video}
              muted
              playsInline
              aria-label="Camera view"
              className="absolute inset-0 size-full object-cover"
            />
            {last && settings.last && (
              <StoredPhoto
                date={last}
                pose={pose}
                alt=""
                className="absolute inset-0 size-full object-cover opacity-35"
              />
            )}
            <Outline pose={pose} guide />
          </div>
          <Lines />
          {phone && state.ready && !state.running && <Level onLean={setLeaning} />}
          {state.count > 0 && <Countdown turn={state.turn} count={state.count} />}
          {last && (
            <Corner
              icon="eye"
              label="Last photo"
              on={settings.last}
              className="right-2.5"
              onClick={() => photoSettings.set({ last: !settings.last })}
            />
          )}
          {state.taken && <span className="photo-flash" />}
        </div>
      </div>

      <StageFoot>
        <StageWords large={state.running}>{words}</StageWords>
        {state.ready && !state.running && (
          <div role="group" aria-label="Timer" className="flex justify-center gap-1.5">
            {TIMERS.map((seconds) => (
              <button
                key={seconds}
                type="button"
                aria-pressed={seconds === settings.timer}
                onClick={() => photoSettings.set({ timer: seconds })}
                className={cx(
                  'min-h-10.5 min-w-13 touch-manipulation rounded-full px-2.5 text-[15px]',
                  seconds === settings.timer ? 'bg-white font-semibold text-[#0f1612]' : 'bg-white/18 font-medium',
                )}
              >
                {seconds} s
              </button>
            ))}
          </div>
        )}
      </StageFoot>
      <StageBottom>
        {state.ready && !state.running && (
          <>
            {phone && (
              <IconButton
                icon="flip"
                label="Switch camera"
                className={ROUND}
                onClick={() => photoSettings.set({ camera: camera === 'user' ? 'environment' : 'user' })}
              />
            )}
            <Button tone="sun" className={STAGE_BUTTON} onClick={() => void start()}>
              Start timer
            </Button>
          </>
        )}
        {state.running && (
          <Button tone="sun" className={STAGE_BUTTON} onClick={stop}>
            Stop
          </Button>
        )}
      </StageBottom>
    </Stage>
  );
}

/** Large enough to read from across a room */
const Countdown = ({ turn, count }: { turn: string; count: number }) => (
  <div
    className={cx(
      'pointer-events-none absolute inset-0 grid place-items-center text-shadow-[0_2px_20px_#000a]',
      turn && 'bg-linear-to-b from-[#08120dd9] via-[#08120d8c] via-34% to-transparent to-62%',
    )}
  >
    {turn && (
      <p className="absolute inset-x-[5%] top-[8.5%] grid justify-items-center gap-1 text-center text-[8.5cqw] leading-[1.15] font-semibold text-balance">
        <Icon name="turn" className="size-[15cqw]" />
        {turn}
      </p>
    )}
    <b className="text-[62cqw] leading-none font-semibold tracking-tighter">{count}</b>
  </div>
);

/** A small button in a lower corner of the frame, clear of the figure */
function Corner({
  icon,
  label,
  on,
  className,
  onClick,
}: {
  icon: IconName;
  label: string;
  on?: boolean;
  className: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={on}
      onClick={onClick}
      className={cx(
        'absolute bottom-[7.5%] flex min-h-10 touch-manipulation items-center gap-1.5 rounded-full bg-[#0f1612]/70 px-3 text-[13px] font-medium',
        on && 'text-[#9df0c4]',
        className,
      )}
    >
      <Icon name={icon} className="size-5" />
      <span className="photo-corner-label">{label}</span>
    </button>
  );
}

/**
 * A line that stays level while the phone tilts, and turns green when the two agree. It moves many times a second, so it
 * goes around React. An iPhone only tells how it is held after a question, so there it waits to be asked for.
 */
function Level({ onLean }: { onLean: (leaning: boolean) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [ask, setAsk] = useState(asksForTilt);
  const [refused, setRefused] = useState(false);
  const tell = useEffectEvent(onLean);

  useEffect(() => {
    let [level, leaning, seen] = [false, false, false];
    const end = watchTilt((roll, lean) => {
      const line = box.current;
      if (!line) return;
      if (!seen) {
        seen = true;
        line.hidden = false;
        setAsk(false);
      }
      // A little slack in both directions, so that neither flickers
      level = Math.abs(roll) < (level ? 2.5 : 1.8);
      line.dataset.level = String(level);
      (line.firstElementChild as HTMLElement).style.rotate = `${roll.toFixed(1)}deg`;
      const now = Math.abs(lean) > (leaning ? 18 : 22);
      if (now !== leaning) tell((leaning = now));
    });
    return () => {
      end();
      if (leaning) tell(false);
    };
  }, []);

  return (
    <>
      <div ref={box} hidden className="photo-level">
        <i />
      </div>
      {ask && !refused && (
        <Corner
          icon="level"
          label="Level"
          className="left-2.5"
          onClick={() => void askTilt().then((yes) => setRefused(!yes))}
        />
      )}
    </>
  );
}
