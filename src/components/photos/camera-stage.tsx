'use client';

import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from 'react';
import { asksForTilt, askTilt, watchTilt } from '../../client/body/booth';
import { findBody } from '../../client/body/models';
import { POSES, type PoseId } from '../../client/body/poses';
import type { NewShots } from '../../client/body/booth';
import { instructions, PhotoSession } from '../../client/body/session';
import { photoSettings, TIMERS } from '../../client/body/settings';
import { useToast } from '../toaster';
import { Button, cx, Icon, IconButton } from '../ui';
import {
  isPhone,
  Lens,
  ROUND,
  Side,
  SIDE,
  Sides,
  Stage,
  STAGE_BUTTON,
  StageBottom,
  StageFoot,
  StagePair,
  StageTop,
  StageWords,
  usePhotoSettings,
} from './parts';

type Props = {
  /** To take one side again */
  only?: PoseId;
  /** Gets the photos that were taken. If the camera was closed early, those are the ones up to then. */
  onDone: (shots: NewShots) => void;
  onFail: (why: 'blocked' | 'none') => void;
};

/** Finds the person in the picture, draws a boundary around them, and takes one side after another without a touch */
export function CameraStage({ only, onDone, onFail }: Props) {
  const settings = usePhotoSettings();
  const toast = useToast();
  const [phone] = useState(isPhone);
  const [leaning, setLeaning] = useState(false);
  /** An iPhone only tells how it is held after a question */
  const [asks, setAsks] = useState(asksForTilt);
  const [shape, setShape] = useState(9 / 16);
  const [session] = useState(() => new PhotoSession(findBody));
  const state = useSyncExternalStore(session.subscribe, session.getSnapshot, session.getSnapshot);
  const video = useRef<HTMLVideoElement>(null);
  const over = useRef<HTMLCanvasElement>(null);

  const leave = () => onDone(session.shots);
  const onLeave = useEffectEvent(leave);
  const onFailed = useEffectEvent(onFail);
  const { camera } = settings;
  useEffect(() => {
    let gone = false;
    session
      .open(video.current!, over.current!, camera, () => onLeave())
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
  const [first] = order;
  useEffect(() => session.show(first), [session, first]);
  // Without the finder nobody can tell when to take a photo, so then there is no "Auto"
  const timer = settings.timer || (state.finder === 'off' ? 10 : 0);
  const start = async () => {
    // If a photo cannot be taken, what there is so far is still worth keeping
    if (await session.start(order, timer).catch(() => true)) leave();
  };
  const stop = () => (state.done.length ? leave() : session.stop());
  const showLevel = async () => {
    const yes = await askTilt();
    setAsks(false);
    if (!yes) toast('The level is not available here. Photos work without it');
  };
  const reshape = () => {
    const { videoWidth, videoHeight } = video.current!;
    if (videoWidth) setShape(videoWidth / videoHeight);
  };

  return (
    <Stage label="Camera" full onClose={leave}>
      <StageTop close="Close the camera" onClose={leave}>
        <Sides label="Sides to take">
          {POSES.filter((p) => !only || p.id === only).map(({ id }) => {
            const done = state.done.includes(id);
            const on = Boolean(only) || settings.poses.includes(id);
            return (
              <Side
                key={id}
                look={state.running && id === state.pose && !done ? 'now' : !on ? 'off' : done ? 'done' : 'on'}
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

      <Lens
        shape={shape}
        mirrored={state.mirrored}
        over={over}
        picture={
          <video ref={video} muted playsInline aria-label="Camera view" onLoadedMetadata={reshape} onResize={reshape} />
        }
      >
        {phone && state.ready && !state.running && <Level onLean={setLeaning} onSeen={() => setAsks(false)} />}
        {state.running && !state.taken && <Signs {...state} />}
        {state.taken && <span className="photo-flash" />}
      </Lens>

      <StageFoot>
        <StageWords large={state.running}>{instructions(state, timer, leaning)}</StageWords>
        {state.ready && !state.running && (
          <div role="group" aria-label="Timer" className="flex justify-center gap-1.5">
            {TIMERS.filter((seconds) => seconds || state.finder !== 'off').map((seconds) => (
              <button
                key={seconds}
                type="button"
                aria-pressed={seconds === timer}
                onClick={() => photoSettings.set({ timer: seconds })}
                className={cx(
                  'min-h-10.5 min-w-0 flex-[0_1_58px] touch-manipulation rounded-full px-0.5 text-[15px] whitespace-nowrap',
                  seconds === timer ? 'bg-white font-semibold text-[#0f1612]' : 'bg-white/18 font-medium',
                )}
              >
                {seconds ? `${seconds} s` : 'Auto'}
              </button>
            ))}
          </div>
        )}
      </StageFoot>
      {state.hint ? (
        <StagePair>
          <Button tone="sun" className={STAGE_BUTTON} onClick={stop}>
            Stop
          </Button>
          <Button
            tone="plain-on-field"
            className={cx(STAGE_BUTTON, 'bg-white/18')}
            onClick={() => session.takeAnyway()}
          >
            Take it anyway
          </Button>
        </StagePair>
      ) : (
        <StageBottom>
          {state.running ? (
            <Button tone="sun" className={STAGE_BUTTON} onClick={stop}>
              Stop
            </Button>
          ) : (
            state.ready && (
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
                  {timer ? 'Start timer' : 'Start'}
                </Button>
                {phone && asks && (
                  <IconButton
                    icon="level"
                    label="Show if the phone stands straight"
                    className={ROUND}
                    onClick={() => void showLevel()}
                  />
                )}
              </>
            )
          )}
        </StageBottom>
      )}
    </Stage>
  );
}

/** Large enough to read from across a room, next to the head and not over the body */
const Signs = ({ turn, hint, count }: { turn: string; hint: string; count: number }) => (
  <div
    className={cx(
      'pointer-events-none absolute inset-0 flex items-start gap-3 px-4.5 pt-[calc(4rem+env(safe-area-inset-top))] font-semibold text-shadow-[0_2px_18px_#000a]',
      turn && !hint && count > 0 && 'bg-linear-to-b from-[#08120de0] via-[#08120d99] via-40% to-transparent to-70%',
    )}
  >
    {hint ? (
      <p className="text-[min(12cqw,9cqh)] leading-[1.12] text-balance">{hint}</p>
    ) : (
      count > 0 && (
        <>
          {turn && (
            <p className="grid flex-1 justify-items-start gap-1.5 text-[min(8.6cqw,6cqh)] leading-[1.12] text-balance">
              <Icon name="turn" className="size-[1.7em]" />
              {turn}
            </p>
          )}
          <b className="ml-auto text-[min(38cqw,27cqh)] leading-[0.86] font-semibold tracking-tighter">{count}</b>
        </>
      )
    )}
  </div>
);

/** A line that stays level while the phone tilts, and turns green when the two agree. It moves many times a second, so it goes around React. */
function Level({ onLean, onSeen }: { onLean: (leaning: boolean) => void; onSeen: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const tell = useEffectEvent(onLean);
  const tellSeen = useEffectEvent(onSeen);

  useEffect(() => {
    let [level, leaning, seen] = [false, false, false];
    const end = watchTilt((roll, lean) => {
      const line = box.current;
      if (!line) return;
      if (!seen) {
        seen = true;
        line.hidden = false;
        tellSeen();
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
    <div ref={box} hidden className="photo-level">
      <i />
    </div>
  );
}
