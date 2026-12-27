'use client';

import { useEffect, useEffectEvent, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  EXAMPLE,
  examplePhoto,
  filmVideo,
  loadFilmFont,
  makeFilm,
  makePlayer,
  videoKind,
  type Film,
  type FilmDay,
  type Look,
  type Player,
  type Video,
} from '../../client/body/film';
import { poseOf, POSES, UPPER, type Part, type PoseId } from '../../client/body/poses';
import type { NewPhoto, ShotInfo } from '../../client/body/shots';
import { handOver, savesByShare } from '../../client/transfer';
import { formatDate } from '../../core/dates';
import { kg, num } from '../../core/format';
import { trend, trendOn, waistNear, weighIns } from '../../core/progress';
import { useApp, useData, usePhotos } from '../app-provider';
import { useToast } from '../toaster';
import { Button, Chip, cx, Icon, IconButton, Segmented, SelectField, Sheet } from '../ui';
import { count, megabytes, SHORT, SIDE, StoredPhoto, WITH_YEAR } from './parts';

const ALL = POSES.map((pose) => pose.id);
/** The days with a photo of this side, or of any side */
export const daysWith = (list: ShotInfo[], pose?: PoseId) => [
  ...new Set(list.filter((photo) => !pose || photo.pose === pose).map((photo) => photo.date)),
];
/** How much of the body each photo shows */
const partsOf = (list: ShotInfo[]) =>
  new Map(list.map(({ date, pose, part }) => [`${date} ${pose}`, part ?? 'whole'] as const));
/** The sides that have photos from more than one day */
export const playable = (list: ShotInfo[]) => ALL.filter((pose) => daysWith(list, pose).length > 1);

function useWeightOn() {
  const { log } = useData();
  const points = useMemo(() => trend(weighIns(log)), [log]);
  return (date: string) => trendOn(points, date);
}

const TABS = [
  { value: 'play', label: 'Play' },
  { value: 'compare', label: 'Compare' },
  { value: 'all', label: 'All photos' },
] as const;

/** Everything there is to do with photos from earlier days. The example needs none: it plays drawn figures. */
export function LookBackSheet({ example }: { example?: boolean }) {
  const { close } = useApp();
  const [tab, setTab] = useState<(typeof TABS)[number]['value']>('play');
  return (
    <Sheet title={example ? 'An example' : 'Look back'} onClose={close} tall wide>
      {example ? (
        <p className="text-mute">Drawn figures over eight weeks. Your own photos will play like this.</p>
      ) : (
        <Segmented label="View" options={TABS} value={tab} onChange={setTab} />
      )}
      <div className="mt-3.5">
        {tab === 'play' && <Play example={example} />}
        {tab === 'compare' && <Compare />}
        {tab === 'all' && <AllPhotos />}
      </div>
    </Sheet>
  );
}

const Columns = ({ frame, children }: { frame: ReactNode; children: ReactNode }) => (
  <div className="grid gap-x-7 gap-y-4 sm:grid-cols-[auto_minmax(0,1fr)]">
    {frame}
    <div className="space-y-4">{children}</div>
  </div>
);
const FRAME =
  'photo-frame mx-auto h-[min(56dvh,calc((100vw-40px)*16/9))] sm:mx-0 sm:h-[min(36rem,calc(92dvh-11rem))] sm:min-w-0';

const Sides = <T extends PoseId | 'all'>({
  options,
  value,
  onChange,
}: {
  options: T[];
  value: T;
  onChange: (side: T) => void;
}) => (
  <div role="group" aria-label="Side" className="flex flex-wrap gap-2">
    {options.map((id) => (
      <Chip key={id} on={id === value} onClick={() => onChange(id)}>
        {id === 'all' ? 'All' : SIDE[id as PoseId]}
      </Chip>
    ))}
  </div>
);

function TooFew({ what }: { what: string }) {
  const { open } = useApp();
  const { list } = usePhotos();
  return (
    <div className="space-y-3.5">
      <p>
        Two days with photos of the same side are enough to {what} them. You have {count(daysWith(list).length, 'day')}{' '}
        so far.
      </p>
      <Button tone="soft" onClick={() => open({ type: 'look-back', example: true })}>
        See an example
      </Button>
    </div>
  );
}

type Source = {
  days: FilmDay[];
  poses: PoseId[];
  /** How much of the body the photo of a day shows, or null if there is none */
  partOf: (date: string, pose: PoseId) => Part | null;
  load: (date: string, pose: PoseId) => Promise<Blob | undefined>;
};

function Play({ example }: { example?: boolean }) {
  const { photos } = useApp();
  const { list } = usePhotos();
  const weightOn = useWeightOn();
  const sides = example ? ALL : playable(list);
  const [side, setSide] = useState<PoseId | 'all'>(sides[0]);
  const [look, setLook] = useState<Look>({ hideFace: false, hideWeight: false });
  if (!sides.length) return <TooFew what="play" />;

  const dates = daysWith(list, side === 'all' ? undefined : side);
  const here = partsOf(list);
  const source: Source = example
    ? { days: EXAMPLE, poses: side === 'all' ? ALL : [side], partOf: () => 'whole', load: examplePhoto }
    : {
        days: dates.map((date) => ({ date, kg: weightOn(date) })),
        poses: side === 'all' ? sides : [side],
        partOf: (date, pose) => here.get(`${date} ${pose}`) ?? null,
        load: photos.get,
      };
  return (
    <FilmView key={side} initialSource={source} look={look} name={example ? null : side}>
      <Sides
        options={example ? ['front', 'all'] : sides.length > 1 ? [...sides, 'all'] : sides}
        value={side}
        onChange={setSide}
      />
      <div className="flex flex-wrap gap-2">
        <Chip on={look.hideFace} onClick={() => setLook({ ...look, hideFace: !look.hideFace })}>
          Hide face
        </Chip>
        <Chip on={look.hideWeight} onClick={() => setLook({ ...look, hideWeight: !look.hideWeight })}>
          Hide weight
        </Chip>
      </div>
    </FilmView>
  );
}

/** The film with its controls. It keeps the days it started with, so a photo saved meanwhile does not interrupt it. */
function FilmView({
  initialSource,
  look,
  name,
  children,
}: {
  initialSource: Source;
  look: Look;
  /** For the file name of a video. Without one, no video can be made. */
  name: string | null;
  children: ReactNode;
}) {
  const [{ days, poses, partOf, load }] = useState(initialSource);
  const canvas = useRef<HTMLCanvasElement>(null);
  const running = useRef<{ film: Film; player: Player } | null>(null);
  const [seconds, setSeconds] = useState(1);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [recording, setRecording] = useState(false);
  const currentLook = useEffectEvent(() => look);

  useEffect(() => {
    let gone = false;
    void loadFilmFont().then(() => {
      if (gone) return;
      const film = makeFilm(canvas.current!, days, poses, partOf, load);
      Object.assign(film.look, currentLook());
      const player = makePlayer(film, (now, on) => {
        setTime(now);
        setPlaying(on);
      });
      running.current = { film, player };
      setSeconds(film.seconds);
      player.seek(0);
    });
    return () => {
      gone = true;
      running.current?.player.stop();
      running.current = null;
    };
  }, [days, poses, partOf, load]);
  useEffect(() => {
    if (!running.current) return;
    Object.assign(running.current.film.look, look);
    running.current.player.refresh();
  }, [look]);

  const toggle = () => {
    const player = running.current?.player;
    if (playing) player?.pause();
    else player?.play();
  };
  return (
    <Columns
      frame={
        <div className={FRAME}>
          <canvas
            ref={canvas}
            role="img"
            aria-label={`Your photos from ${formatDate(days[0].date, WITH_YEAR)} to ${formatDate(days.at(-1)!.date, WITH_YEAR)}, one after the other`}
            className="absolute inset-0 size-full"
          />
          {/* The same as the button beside the slider, only larger, so it is left out for screen readers and the Tab key */}
          <button
            type="button"
            tabIndex={-1}
            aria-hidden="true"
            disabled={recording}
            onClick={toggle}
            className="absolute inset-0 grid size-full place-items-center disabled:opacity-0"
          >
            <span
              className={cx(
                'grid size-19 place-items-center rounded-full bg-[#0f1612]/70 transition-opacity',
                playing && 'opacity-0',
              )}
            >
              <Icon name="play" className="size-8.5 fill-current!" />
            </span>
          </button>
        </div>
      }
    >
      <fieldset disabled={recording} className="min-w-0 space-y-4">
        <div className="flex items-center gap-2.5">
          <IconButton
            icon={playing ? 'pause' : 'play'}
            label={playing ? 'Pause' : 'Play'}
            className="bg-soft"
            onClick={toggle}
          />
          <input
            type="range"
            aria-label="Position in the film"
            min={0}
            max={seconds}
            step="any"
            value={time}
            onChange={(e) => {
              const to = Number(e.target.value);
              running.current?.player.pause();
              running.current?.player.seek(to);
              setTime(to);
            }}
            className="h-11 min-w-0 flex-1 cursor-pointer accent-act"
          />
        </div>
        {children}
      </fieldset>
      {name && (
        <VideoFile
          name={name}
          look={look}
          recording={recording}
          onRecording={setRecording}
          record={async (onTime, signal) => {
            const { film, player } = running.current!;
            player.pause();
            const video = await filmVideo(canvas.current!, film, (now) => onTime(film.seconds - now), signal);
            if (running.current?.player === player) player.seek(0);
            return video;
          }}
        />
      )}
    </Columns>
  );
}

/** Makes the film into a file. It is recorded while it plays, on this device, and goes nowhere by itself. */
function VideoFile({
  name,
  look,
  recording,
  onRecording,
  record,
}: {
  name: string;
  look: Look;
  recording: boolean;
  onRecording: (on: boolean) => void;
  record: (onLeft: (seconds: number) => void, signal: AbortSignal) => Promise<Video | null>;
}) {
  const { today } = useApp();
  const toast = useToast();
  const [left, setLeft] = useState(0);
  const [made, setMade] = useState<{ video: Video; look: Look } | null>(null);
  const stop = useRef<AbortController | null>(null);
  useEffect(() => () => stop.current?.abort(), []);

  if (!videoKind())
    return <p className="text-sm text-mute">This browser cannot make a video file. Chrome, Edge and Safari can.</p>;
  if (recording)
    return (
      <div>
        <p role="status" className="text-mute">
          Making the video, {left} s left. Keep this page open.
        </p>
        <Button tone="plain" className="-ml-1.5" onClick={() => stop.current?.abort()}>
          Cancel
        </Button>
      </div>
    );

  const make = async () => {
    const { signal } = (stop.current = new AbortController());
    onRecording(true);
    const video = await record((seconds) => setLeft(Math.ceil(seconds)), signal).catch(() => null);
    if (stop.current?.signal !== signal) return;
    onRecording(false);
    if (video) setMade({ video, look });
    else if (!signal.aborted) toast('The video could not be made here');
  };
  // Something about it was changed since, so it has to be made again
  if (!made || made.look !== look)
    return (
      <Button tone="soft" onClick={() => void make()}>
        Make a video
      </Button>
    );

  const { file, extension } = made.video;
  const title = `thali-${name === 'all' ? 'all-sides' : name}-${today}.${extension}`;
  const share = { files: [new File([file], title, { type: file.type })] };
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => void handOver(title, file)}>Save the video, {megabytes(file.size)}</Button>
        {!savesByShare() && navigator.canShare?.(share) && (
          <Button tone="soft" onClick={() => void navigator.share(share).catch(() => {})}>
            Share
          </Button>
        )}
      </div>
      <p className="text-sm text-mute">It was made on this device. Where it goes from here is up to you.</p>
    </div>
  );
}

function Compare() {
  const { log } = useData();
  const { list } = usePhotos();
  const weightOn = useWeightOn();
  const sides = playable(list);
  const [side, setSide] = useState(sides[0]);
  const [chosen, setChosen] = useState<[from?: string, to?: string]>([]);
  const [wipe, setWipe] = useState(50);
  if (!sides.length) return <TooFew what="compare" />;

  const days = daysWith(list, side);
  // A day that was picked for another side may have no photo of this one
  const [from, to] = [days.find((d) => d === chosen[0]) ?? days[0], days.find((d) => d === chosen[1]) ?? days.at(-1)!];
  const options = days.map((value) => ({ value, label: formatDate(value, WITH_YEAR) }));
  const facts = (date: string) => {
    const [weight, waist] = [weightOn(date), waistNear(log, date)];
    return (
      <p>
        <b className="block text-[22px] leading-tight font-semibold">
          {weight === null ? 'No weight' : `${kg(weight)} kg`}
        </b>
        <span className="text-sm text-mute">{waist ? `Waist ${num(waist, 1)} cm` : 'Waist not measured'}</span>
      </p>
    );
  };
  const slide = (box: HTMLElement, x: number) => {
    const { left, width } = box.getBoundingClientRect();
    setWipe(Math.max(0, Math.min(100, ((x - left) / width) * 100)));
  };
  const [parts, picture] = [partsOf(list), 'absolute inset-0 size-full object-cover'];
  const [before, after] = [from, to].map((date) => parts.get(`${date} ${side}`));
  // Next to a photo without the legs, one of the whole body shows only what the other one has too
  const closer = (part?: Part) =>
    part === 'whole' && before !== after
      ? {
          transformOrigin: '0 0',
          transform: `scale(${1 / UPPER.size}) translate(${-UPPER.x * 100}%, ${-UPPER.y * 100}%)`,
        }
      : undefined;
  const tag = 'absolute bottom-2.5 rounded-lg bg-[#0f1612]/70 px-2.25 py-0.5 text-[13px] font-medium';
  return (
    <Columns
      frame={
        <div
          className={cx(
            FRAME,
            'cursor-ew-resize touch-pan-y select-none has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-act',
          )}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            slide(e.currentTarget, e.clientX);
          }}
          onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && slide(e.currentTarget, e.clientX)}
        >
          <StoredPhoto
            date={from}
            pose={side}
            alt={`${poseOf(side).name}, ${formatDate(from, WITH_YEAR)}`}
            className={picture}
            style={closer(before)}
          />
          <div className="absolute inset-0" style={{ clipPath: `inset(0 0 0 ${wipe}%)` }}>
            <StoredPhoto
              date={to}
              pose={side}
              alt={`${poseOf(side).name}, ${formatDate(to, WITH_YEAR)}`}
              className={picture}
              style={closer(after)}
            />
          </div>
          <span
            aria-hidden="true"
            className="absolute inset-y-0 w-[3px] -translate-x-1/2 bg-white"
            style={{ left: `${wipe}%` }}
          >
            <span className="absolute top-1/2 left-1/2 flex size-10 -translate-1/2 items-center justify-center rounded-full bg-white text-steel-ink shadow-md">
              <Icon name="back" className="-mr-1.5 size-4 stroke-[2.6]" />
              <Icon name="forward" className="-ml-1.5 size-4 stroke-[2.6]" />
            </span>
          </span>
          <span className={cx(tag, 'left-2.5')}>{formatDate(from, SHORT)}</span>
          <span className={cx(tag, 'right-2.5')}>{formatDate(to, SHORT)}</span>
          <input
            type="range"
            aria-label="Move between the two photos"
            min={0}
            max={100}
            value={wipe}
            onChange={(e) => setWipe(Number(e.target.value))}
            className="pointer-events-none absolute inset-x-0 bottom-0 opacity-0"
          />
        </div>
      }
    >
      <div className="grid grid-cols-2 gap-3.5">
        <SelectField label="Left" value={from} options={options} onValue={(date) => setChosen([date, to])} />
        <SelectField label="Right" value={to} options={options} onValue={(date) => setChosen([from, date])} />
        {facts(from)}
        {facts(to)}
      </div>
      <Sides options={sides} value={side} onChange={setSide} />
    </Columns>
  );
}

function AllPhotos() {
  const { photos, close } = useApp();
  const { list } = usePhotos();
  const weightOn = useWeightOn();
  const toast = useToast();
  const [shown, setShown] = useState(30);
  const [sure, setSure] = useState(false);
  const days = daysWith(list).reverse();
  if (!days.length) return <p>No photos yet.</p>;

  const removeDay = async (date: string, sides: PoseId[]) => {
    const old: Partial<Record<PoseId, NewPhoto>> = {};
    const parts = partsOf(list);
    for (const pose of sides) {
      const photo = await photos.get(date, pose);
      if (photo) old[pose] = { photo, part: parts.get(`${date} ${pose}`)! };
    }
    await photos.remove(date);
    toast(`Photos of ${formatDate(date, WITH_YEAR)} deleted`, () => void photos.save(date, old));
  };
  return (
    <>
      <ul className="divide-y divide-line border-t border-line">
        {days.slice(0, shown).map((date) => {
          const sides = ALL.filter((pose) => list.some((photo) => photo.date === date && photo.pose === pose));
          const weight = weightOn(date);
          return (
            <DayPhotos
              key={date}
              date={date}
              sides={sides}
              about={[weight === null ? '' : `${kg(weight)} kg`, ...sides.map((pose) => SIDE[pose].toLowerCase())]
                .filter(Boolean)
                .join(', ')}
              onDelete={() => void removeDay(date, sides)}
            />
          );
        })}
      </ul>
      <div className="mt-4 space-y-3">
        {days.length > shown && (
          <Button tone="soft" onClick={() => setShown(shown + 60)}>
            Show older days
          </Button>
        )}
        {sure ? (
          <div role="alert" className="rounded-2xl bg-soft p-4.5">
            <p>
              <b className="font-semibold">Delete all {count(list.length, 'photo')} for good?</b> A backup you saved
              earlier is not touched.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button onClick={() => setSure(false)}>Keep them</Button>
              <Button
                tone="bad"
                onClick={() =>
                  void photos.remove().then(() => {
                    close();
                    toast('All photos deleted');
                  })
                }
              >
                Delete them all
              </Button>
            </div>
          </div>
        ) : (
          <Button tone="plain" className="-ml-1.5" onClick={() => setSure(true)}>
            Delete all photos
          </Button>
        )}
      </div>
    </>
  );
}

/** One day, closed until it is tapped, so that nobody looking along sees more than a date */
function DayPhotos({
  date,
  sides,
  about,
  onDelete,
}: {
  date: string;
  sides: PoseId[];
  about: string;
  onDelete: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <li>
      <details onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary className="flex min-h-14.5 cursor-pointer flex-col justify-center">
          <span className="font-semibold">{formatDate(date, WITH_YEAR)}</span>
          <span className="text-sm text-mute">{about}</span>
        </summary>
        {open && (
          <div className="pb-3">
            <div className="grid grid-cols-4 gap-2 text-center text-sm font-medium">
              {sides.map((pose) => (
                <figure key={pose} className="space-y-1.5">
                  <span className="photo-frame">
                    <StoredPhoto
                      date={date}
                      pose={pose}
                      alt={`${poseOf(pose).name}, ${formatDate(date, WITH_YEAR)}`}
                      className="absolute inset-0 size-full object-cover"
                    />
                  </span>
                  <figcaption>{SIDE[pose]}</figcaption>
                </figure>
              ))}
            </div>
            <Button tone="plain" className="mt-1.5 -ml-1.5" onClick={onDelete}>
              Delete this day
            </Button>
          </div>
        )}
      </details>
    </li>
  );
}
