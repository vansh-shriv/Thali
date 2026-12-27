'use client';

import { useEffect, useRef, useState } from 'react';
import { preparePhoto, type PreparedPhoto } from '../../client/photo';
import { canRecord, LONGEST, startRecording, type Recorder, type Recording } from '../../client/recorder';
import { useData } from '../app-provider';
import { Button, ErrorText, IconButton } from '../ui';
import { PhotoPicker } from './photo-picker';
import { clock, VoiceWave } from './voice-wave';

export type Question = { text: string; photo?: PreparedPhoto; voice?: Recording };

const UNHEARD = 'Nothing was heard. Hold the microphone closer and try again, or type your question.';
const noMicrophone = (error: unknown) => {
  const reason = error instanceof DOMException ? error.name : '';
  if (reason === 'NotAllowedError')
    return 'The microphone is blocked. Allow it for this site in your browser settings, or type your question.';
  if (reason === 'NotFoundError') return 'No microphone was found. Type your question instead.';
  return 'The microphone did not start. Close other apps that use it and try again, or type your question.';
};

/** The bottom of the coach's panel, where a question is typed, spoken or given a photo */
export function CoachComposer({ busy, onAsk }: { busy: boolean; onAsk: (question: Question) => void }) {
  const { features } = useData();
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState<PreparedPhoto | 'opening' | null>(null);
  const [picking, setPicking] = useState(false);
  const [problem, setProblem] = useState('');
  const [canSpeak] = useState(() => Boolean(features.voice) && canRecord());
  const [voice, setVoice] = useState<'off' | 'asking' | 'on'>('off');
  const [heard, setHeard] = useState({ levels: [] as number[], seconds: 0 });
  const recorder = useRef<Promise<Recorder> | null>(null);

  const send = (said?: Recording) => {
    onAsk({ text: text.trim(), photo: photo && photo !== 'opening' ? photo : undefined, voice: said });
    setText('');
    setPhoto(null);
    setPicking(false);
    setProblem('');
  };

  const addPhoto = async (picked: Blob) => {
    setProblem('');
    setPicking(false);
    setPhoto('opening');
    try {
      setPhoto(await preparePhoto(picked));
    } catch (error) {
      setPhoto(null);
      setProblem((error as Error).message);
    }
  };

  const speak = async () => {
    setProblem('');
    setPicking(false);
    setHeard({ levels: [], seconds: 0 });
    setVoice('asking');
    setSpoke(true);
    const starting = startRecording((levels, seconds) => setHeard({ levels, seconds }));
    recorder.current = starting;
    try {
      await starting;
      if (recorder.current === starting) setVoice('on');
    } catch (error) {
      if (recorder.current !== starting) return;
      recorder.current = null;
      setVoice('off');
      setProblem(noMicrophone(error));
    }
  };
  /** Takes the recording out of the ref, so that it is ended once, by whoever comes first */
  const take = () => {
    const taken = recorder.current;
    recorder.current = null;
    return taken;
  };
  const cancel = () => {
    void take()?.then(
      (started) => started.cancel(),
      () => {},
    );
    setVoice('off');
  };
  const askAloud = async () => {
    const said = await take()
      ?.then((started) => started.finish())
      .catch(() => null);
    setVoice('off');
    if (said === null) setProblem(UNHEARD);
    if (said) send(said);
  };

  // The timer and the listener below outlive any one render, so they reach the latest version through a ref
  const latest = useRef({ askAloud, cancel });
  useEffect(() => {
    latest.current = { askAloud, cancel };
  });
  useEffect(() => {
    if (voice !== 'on') return;
    const full = setTimeout(() => void latest.current.askAloud(), LONGEST * 1000);
    // Never listens in the background
    const away = () => document.hidden && latest.current.cancel();
    document.addEventListener('visibilitychange', away);
    return () => {
      clearTimeout(full);
      document.removeEventListener('visibilitychange', away);
    };
  }, [voice]);
  useEffect(() => () => latest.current.cancel(), []);

  // The button that was pressed is gone once the bar changes back, so the focus goes to what took its place
  const bar = useRef<HTMLDivElement>(null);
  const recording = voice !== 'off';
  const [spoke, setSpoke] = useState(false);
  useEffect(() => {
    if (spoke && !recording) (bar.current?.querySelector<HTMLElement>('[data-speak]:enabled') ?? bar.current)?.focus();
  }, [spoke, recording]);

  const words = text.trim();
  return (
    <div ref={bar} tabIndex={-1} className="min-w-0 flex-1 space-y-2.5 outline-none">
      <ErrorText>{problem}</ErrorText>
      {picking && !photo && !recording && <PhotoPicker low onPhoto={(picked) => void addPhoto(picked)} />}
      {photo && (
        <div className="flex items-center gap-3">
          {photo === 'opening' ? (
            <span className="size-14 flex-none rounded-xl bg-soft" />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element -- a local preview that never goes through the image optimizer
            <img
              src={`data:${photo.type};base64,${photo.data}`}
              alt="Your photo"
              className="size-14 flex-none rounded-xl object-cover"
            />
          )}
          <p role="status" className="flex-1 text-sm leading-snug text-mute">
            {photo === 'opening'
              ? 'Opening the photo'
              : 'Ask something about it, or just press Ask to see how it fits your day.'}
          </p>
          <IconButton icon="close" label="Remove photo" onClick={() => setPhoto(null)} />
        </div>
      )}
      {!recording ? (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy && photo !== 'opening' && (words || photo)) send();
          }}
        >
          {!photo && (
            <IconButton
              icon="camera"
              label="Add a photo"
              aria-expanded={picking}
              className="bg-soft"
              disabled={busy}
              onClick={() => {
                setProblem('');
                setPicking(!picking);
              }}
            />
          )}
          <input
            className="field-input min-w-0 flex-1"
            aria-label="Your question"
            placeholder={photo ? 'Which is best?' : 'Type a question'}
            maxLength={600}
            autoComplete="off"
            data-autofocus
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          {canSpeak && !words && (
            <IconButton
              icon="mic"
              label="Ask by voice"
              data-speak
              className="bg-soft"
              disabled={busy}
              onClick={() => void speak()}
            />
          )}
          {(words || photo || !canSpeak) && (
            <Button type="submit" busy={busy} disabled={photo === 'opening'}>
              Ask
            </Button>
          )}
        </form>
      ) : (
        <div className="flex gap-2">
          <IconButton icon="close" label="Cancel recording" className="bg-soft" onClick={cancel} />
          <p className="flex h-11 min-w-0 flex-1 items-center gap-3 rounded-[10px] bg-soft px-3 font-medium text-act">
            {voice === 'asking' ? (
              'Allow the microphone'
            ) : (
              <>
                <VoiceWave levels={heard.levels} bars={90} className="min-w-0 flex-1" />
                {heard.seconds > LONGEST - 10 ? `${Math.ceil(LONGEST - heard.seconds)} s left` : clock(heard.seconds)}
              </>
            )}
          </p>
          {/* Mounted anew once it can be pressed, so that it takes the focus of the button that was pressed before */}
          <Button key={voice} autoFocus disabled={voice === 'asking'} onClick={() => void askAloud()}>
            Ask
          </Button>
        </div>
      )}
      <p role="status" className="sr-only">
        {voice === 'on' && 'Recording. Say your question, then press Ask.'}
      </p>
    </div>
  );
}
