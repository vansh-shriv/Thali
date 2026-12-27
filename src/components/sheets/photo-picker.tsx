'use client';

import { useState, type ReactNode } from 'react';
import { useCamera } from '../../client/use-camera';
import { Button, cx, Icon, type IconName } from '../ui';

type Props = {
  onPhoto: (photo: Blob) => void;
  /** For a small space: lower buttons, with the picture beside the words */ low?: boolean;
};

export const tile = (low?: boolean) =>
  cx(
    'relative flex cursor-pointer touch-manipulation items-center justify-center bg-soft text-center leading-tight font-semibold focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-act',
    low ? 'min-h-13 gap-2.5 rounded-xl px-2 text-[15px]' : 'min-h-26 flex-col gap-2 rounded-2xl p-3',
  );
const PICTURE = { high: 'size-7 text-act', low: 'size-6 text-act' };

/**
 * Take a photo, or choose one. A phone opens its own camera app, which takes better pictures than a web page can. A
 * computer has no such app, so the page shows the webcam itself.
 */
export function PhotoPicker({ onPhoto, low }: Props) {
  const [phone] = useState(() => window.matchMedia('(pointer: coarse)').matches);
  const [webcam, setWebcam] = useState(false);

  if (webcam) return <Webcam onPhoto={onPhoto} onClose={() => setWebcam(false)} />;
  return (
    <div className="grid grid-cols-2 gap-2.5">
      {phone ? (
        <FileTile icon="camera" capture="environment" onFiles={([photo]) => onPhoto(photo)} low={low}>
          Take a photo
        </FileTile>
      ) : (
        <button type="button" className={tile(low)} onClick={() => setWebcam(true)}>
          <Icon name="camera" className={PICTURE[low ? 'low' : 'high']} />
          Take a photo
        </button>
      )}
      <FileTile icon="picture" onFiles={([photo]) => onPhoto(photo)} low={low}>
        {!phone ? 'Choose a photo' : low ? 'From gallery' : 'Choose from gallery'}
      </FileTile>
    </div>
  );
}

type FileBoxProps = {
  accept?: string;
  capture?: 'environment' | 'user';
  multiple?: boolean;
  /** Gets at least one file */
  onFiles: (files: File[]) => void;
};
/** An invisible file box that covers the button it is in. It needs no permission, because people pick the files. */
export const FileBox = ({ accept = 'image/*', capture, multiple, onFiles }: FileBoxProps) => (
  <input
    type="file"
    accept={accept}
    capture={capture}
    multiple={multiple}
    className="absolute inset-0 cursor-pointer opacity-0"
    onChange={(e) => {
      const files = [...(e.target.files ?? [])];
      e.target.value = '';
      if (files.length) onFiles(files);
    }}
  />
);
/** A button that opens the phone's camera app or its gallery */
export const FileTile = ({
  icon,
  low,
  children,
  ...box
}: FileBoxProps & { icon: IconName; low?: boolean; children: ReactNode }) => (
  <label className={tile(low)}>
    <Icon name={icon} className={PICTURE[low ? 'low' : 'high']} />
    {children}
    <FileBox {...box} />
  </label>
);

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
