'use client';

import { useState, type ReactNode } from 'react';
import { useCamera } from '../../client/use-camera';
import { Button, Icon, type IconName } from '../ui';

type Props = { onPhoto: (photo: Blob) => void };

const TILE =
  'relative flex min-h-26 cursor-pointer touch-manipulation flex-col items-center justify-center gap-2 rounded-2xl bg-soft p-3 text-center leading-tight font-semibold focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-act';

/**
 * Take a photo, or choose one. A phone opens its own camera app, which takes better pictures than a web page can. A
 * computer has no such app, so the page shows the webcam itself.
 */
export function PhotoPicker({ onPhoto }: Props) {
  const [phone] = useState(() => window.matchMedia('(pointer: coarse)').matches);
  const [webcam, setWebcam] = useState(false);

  if (webcam) return <Webcam onPhoto={onPhoto} onClose={() => setWebcam(false)} />;
  return (
    <div className="grid grid-cols-2 gap-2.5">
      {phone ? (
        <FileTile icon="camera" capture="environment" onPhoto={onPhoto}>
          Take a photo
        </FileTile>
      ) : (
        <button type="button" className={TILE} onClick={() => setWebcam(true)}>
          <Icon name="camera" className="size-7 text-act" />
          Take a photo
        </button>
      )}
      <FileTile icon="picture" onPhoto={onPhoto}>
        {phone ? 'Choose from gallery' : 'Choose a photo'}
      </FileTile>
    </div>
  );
}

function FileTile({
  icon,
  capture,
  onPhoto,
  children,
}: Props & { icon: IconName; capture?: 'environment'; children: ReactNode }) {
  return (
    <label className={TILE}>
      <Icon name={icon} className="size-7 text-act" />
      {children}
      <input
        type="file"
        accept="image/*"
        capture={capture}
        className="absolute inset-0 cursor-pointer opacity-0"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onPhoto(file);
          e.target.value = '';
        }}
      />
    </label>
  );
}

function Webcam({ onPhoto, onClose }: Props & { onClose: () => void }) {
  const { video, camera } = useCamera();

  if (camera === 'blocked' || camera === 'none')
    return (
      <div className="space-y-2">
        <p role="alert">
          {camera === 'blocked'
            ? 'The camera is blocked. Allow it for this site in your browser settings, or choose a photo instead.'
            : 'No camera was found. Choose a photo instead.'}
        </p>
        <Button tone="soft" onClick={onClose}>
          Back
        </Button>
      </div>
    );

  const take = () => {
    const { videoWidth: width, videoHeight: height } = video.current!;
    const canvas = Object.assign(document.createElement('canvas'), { width, height });
    canvas.getContext('2d')!.drawImage(video.current!, 0, 0);
    canvas.toBlob((photo) => photo && onPhoto(photo), 'image/jpeg', 0.92);
  };
  return (
    <div className="space-y-3">
      <video
        ref={video}
        muted
        playsInline
        aria-label="Camera view"
        className="aspect-video w-full rounded-2xl bg-field object-contain"
      />
      <div className="flex gap-2">
        <Button disabled={camera !== 'on'} onClick={take}>
          Take photo
        </Button>
        <Button tone="plain" onClick={onClose}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
