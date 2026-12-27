'use client';

import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { NewShots } from '../../client/body/booth';
import { lineUpAll, photosOf, type Step } from '../../client/body/lining';
import { findBody } from '../../client/body/models';
import { Aligner } from './aligner';
import { Lens, Stage, StageBottom, StageFoot, StageTitle, StageTop, StageWords } from './parts';

/**
 * Finds the body in photos, or in the moments of a video, and shows the boundary around it. Photos in which it was found
 * are done then. The others are lined up by hand, and in a video someone may want another moment.
 */
export function LineUp({
  steps,
  video = null,
  onDone,
  onClose,
}: {
  steps: Step[];
  video?: HTMLVideoElement | null;
  /** `found` says that nothing had to be done by hand */
  onDone: (shots: NewShots, found: boolean) => void;
  onClose: () => void;
}) {
  const [looked, setLooked] = useState<Step[] | null>(null);
  const [found, setFound] = useState(false);
  const [shape, setShape] = useState(9 / 16);
  const picture = useRef<HTMLCanvasElement>(null);
  const over = useRef<HTMLCanvasElement>(null);
  const line = useRef<HTMLSpanElement>(null);
  const done = useEffectEvent(onDone);

  useEffect(() => {
    const stop = new AbortController();
    const { signal } = stop;
    const look = async () => {
      const all = await lineUpAll(
        steps,
        video,
        findBody,
        { picture: picture.current!, over: over.current! },
        setShape,
        (part) => (line.current!.style.width = `${part * 100}%`),
        signal,
      );
      if (!all) return;
      if (video || !all.every((step) => step.sure)) return setLooked(all);
      setFound(true);
      const shots = await photosOf(all, null);
      if (!signal.aborted) done(shots, true);
    };
    look().catch(() => !signal.aborted && setLooked(steps));
    return () => stop.abort();
  }, [steps, video]);

  const title = video ? 'Your video' : steps.length > 1 ? 'Your photos' : 'Your photo';
  if (looked)
    return (
      <Stage label={video ? title : 'Line it up'} onClose={onClose}>
        <Aligner
          steps={looked}
          video={video}
          // Photos in which the body was found need no look
          start={video ? 0 : looked.findIndex((step) => !step.sure)}
          onDone={(shots) => onDone(shots, false)}
          onClose={onClose}
        />
      </Stage>
    );
  return (
    <Stage label={title} full onClose={onClose}>
      <StageTop close="Cancel" onClose={onClose}>
        <StageTitle>{title}</StageTitle>
      </StageTop>
      <Lens shape={shape} over={over} picture={<canvas ref={picture} />}>
        <span className="absolute inset-x-0 bottom-0 h-1.25 bg-white/25">
          <span ref={line} className="block h-full w-0 bg-[#9df0c4]" />
        </span>
      </Lens>
      <StageFoot>
        <StageWords>{found ? 'Found you' : 'Looking for you in the picture'}</StageWords>
      </StageFoot>
      <StageBottom />
    </Stage>
  );
}
