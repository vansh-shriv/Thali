'use client';

import { useEffect, useRef, useState } from 'react';
import { ApiError, call, messageOf } from '../../client/api';
import { createDetector } from '../../client/scan';
import { asFood } from '../../client/search';
import { isBarcode, type ScannedFood } from '../../core/barcode';
import type { Food } from '../../core/types';
import { useData } from '../app-provider';
import { Button, ErrorText, Field } from '../ui';

type Props = { onFood: (food: ScannedFood) => void; onKnown: (food: Food) => void; onLabel: () => void };
type Camera = 'starting' | 'on' | 'blocked' | 'none';

/** Reads the barcode on a packet with the camera, or typed in by hand, and looks the food up */
export function Scanner({ onFood, onKnown, onLabel }: Props) {
  const { foods } = useData();
  const video = useRef<HTMLVideoElement>(null);
  const [camera, setCamera] = useState<Camera>('starting');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [missing, setMissing] = useState(false);

  const lookUp = async (scanned: string) => {
    const digits = scanned.replace(/\D/g, '');
    setError('');
    setMissing(false);
    if (!isBarcode(digits)) return setError('That is not a complete barcode. Type all the digits under the lines.');
    const known = foods.find((f) => f.barcode === digits);
    if (known) return onKnown(asFood(known));
    setBusy(true);
    try {
      const response = await call(`/api/barcode/${digits}`);
      onFood(((await response.json()) as { food: ScannedFood }).food);
    } catch (e) {
      setError(messageOf(e));
      setMissing(e instanceof ApiError && e.code !== 'offline');
      setBusy(false);
    }
  };
  // The camera loop below outlives any one render, so it reaches the latest version through a ref
  const latest = useRef({ lookUp, busy });
  useEffect(() => {
    latest.current = { lookUp, busy };
  });

  useEffect(() => {
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    let last = '';

    void (async () => {
      if (!navigator.mediaDevices?.getUserMedia) return setCamera('none');
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment', width: { ideal: 1280 } },
        });
      } catch (e) {
        return setCamera(e instanceof DOMException && e.name === 'NotAllowedError' ? 'blocked' : 'none');
      }
      const element = video.current;
      if (stopped || !element) return stream.getTracks().forEach((t) => t.stop());
      element.srcObject = stream;
      await element.play().catch(() => {});
      setCamera('on');
      const detector = await createDetector();
      const look = async () => {
        if (stopped) return;
        const [found] =
          element.readyState >= 2 && !latest.current.busy ? await detector.detect(element).catch(() => []) : [];
        if (stopped) return;
        // The same packet stays in view after a failed lookup; do not ask again until it changes
        if (found && found.rawValue !== last && isBarcode(found.rawValue)) {
          last = found.rawValue;
          setCode(last);
          navigator.vibrate?.(60);
          void latest.current.lookUp(last);
        }
        timer = setTimeout(look, 200);
      };
      void look();
    })();

    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return (
    <div className="space-y-3">
      <div
        className={
          camera === 'starting' || camera === 'on'
            ? 'relative aspect-[4/3] overflow-hidden rounded-2xl bg-field'
            : 'hidden'
        }
      >
        <video ref={video} muted playsInline aria-label="Camera view" className="size-full object-cover" />
        <div aria-hidden="true" className="absolute inset-x-[12%] inset-y-[32%] rounded-xl border-3 border-sun" />
      </div>
      {camera === 'on' && <p className="text-mute">Hold the barcode inside the frame.</p>}
      {camera === 'blocked' && (
        <p>The camera is blocked. Allow it for this site in your browser settings, or type the digits.</p>
      )}
      {camera === 'none' && <p>No camera was found. Type the digits under the barcode instead.</p>}
      <form
        className="flex items-end gap-2.5"
        onSubmit={(e) => {
          e.preventDefault();
          void lookUp(code);
        }}
      >
        <Field
          className="flex-1"
          label="Barcode digits"
          type="text"
          inputMode="numeric"
          autoComplete="off"
          maxLength={18}
          value={code}
          onValue={setCode}
        />
        <Button type="submit" busy={busy}>
          {busy ? 'Looking' : 'Look up'}
        </Button>
      </form>
      <ErrorText>{error}</ErrorText>
      {missing && (
        <Button tone="soft" onClick={onLabel}>
          Add it from the label
        </Button>
      )}
    </div>
  );
}
