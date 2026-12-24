import { useEffect, useRef, useState } from 'react';

/** Shows the camera in the video element given `video` as its ref, and turns it off when the component goes away */
export function useCamera() {
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<'starting' | 'on' | 'blocked' | 'none'>('starting');

  useEffect(() => {
    let stream: MediaStream | null = null;
    let gone = false;
    const stop = () => stream?.getTracks().forEach((track) => track.stop());

    void (async () => {
      if (!navigator.mediaDevices?.getUserMedia) return setState('none');
      try {
        // The back camera, where there is a choice
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment', width: { ideal: 1280 } },
        });
      } catch (e) {
        return setState(e instanceof DOMException && e.name === 'NotAllowedError' ? 'blocked' : 'none');
      }
      const element = video.current;
      if (gone || !element) return stop();
      element.srcObject = stream;
      await element.play().catch(() => {});
      if (!gone) setState('on');
    })();

    return () => {
      gone = true;
      stop();
    };
  }, []);

  return { video, camera: state };
}
