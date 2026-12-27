'use client';

import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { CENTRED, drawView } from '../../client/body/booth';
import { closeVideo, findMoments, openVideo } from '../../client/body/moments';
import { POSES } from '../../client/body/poses';
import type { NewShots } from '../../client/body/session';
import { Aligner, type NewFilm } from './aligner';
import { Outline, Stage, StageBottom, StageFoot, StageTitle, StageTop, StageWords, usePhotoSettings } from './parts';

/** Finds the moments in a video when someone stood still, and makes them the photos of the four sides */
export function FilmStage({
  file,
  onDone,
  onClose,
  onFail,
}: {
  file: Blob;
  /** `size` is the width and height of the video, for telling when it is too small to be sharp */
  onDone: (shots: NewShots, size: [width: number, height: number]) => void;
  onClose: () => void;
  onFail: () => void;
}) {
  const { poses } = usePhotoSettings();
  const [film, setFilm] = useState<NewFilm | null>(null);
  const [looking, setLooking] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const line = useRef<HTMLSpanElement>(null);
  const onFailed = useEffectEvent(onFail);

  useEffect(() => {
    const stop = new AbortController();
    let video: HTMLVideoElement | null = null;
    const look = async () => {
      const opened = await openVideo(file);
      if (stop.signal.aborted) return closeVideo(opened);
      video = opened;
      setLooking(true);
      // It always looks for all four sides, because people turn all the way around, also when they keep fewer of them
      const times = await findMoments(
        opened,
        POSES.length,
        (done) => {
          drawView(canvas.current!, opened, opened.videoWidth, opened.videoHeight, CENTRED);
          line.current!.style.width = `${done * 100}%`;
        },
        stop.signal,
      );
      if (times) setFilm({ video: opened, moments: POSES.map(({ id }, i) => ({ pose: id, time: times[i] })) });
    };
    look().catch(() => !stop.signal.aborted && onFailed());
    return () => {
      stop.abort();
      if (video) closeVideo(video);
    };
  }, [file]);

  return (
    <Stage label="Your video" onClose={onClose}>
      {film ? (
        <Aligner
          film={{ ...film, moments: film.moments.filter(({ pose }) => poses.includes(pose)) }}
          onDone={(shots) => onDone(shots, [film.video.videoWidth, film.video.videoHeight])}
          onClose={onClose}
        />
      ) : (
        <>
          <StageTop close="Cancel" onClose={onClose}>
            <StageTitle>Your video</StageTitle>
          </StageTop>
          <div className="photo-stage-middle">
            <div className="photo-frame">
              <canvas ref={canvas} width={540} height={960} className="absolute inset-0 size-full" />
              <Outline pose="front" guide />
              <span className="absolute inset-x-0 bottom-0 h-1.25 bg-white/25">
                <span ref={line} className="block h-full w-0 bg-[#9df0c4]" />
              </span>
            </div>
          </div>
          <StageFoot>
            <StageWords>{looking ? 'Looking for the moments when you stood still' : 'Opening the video'}</StageWords>
          </StageFoot>
          <StageBottom />
        </>
      )}
    </Stage>
  );
}
