'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { ApiError, messageOf, post } from '../../client/api';
import type { PreparedPhoto } from '../../client/photo';
import { readPhoto, type PhotoReading } from '../../client/photo-reading';
import type { Recording } from '../../client/recorder';
import { useApp, useData } from '../app-provider';
import { Button, Chip, cx, Sheet } from '../ui';
import { CoachComposer, type Question } from './coach-composer';
import { ScanEffect, SWEEP } from './scan-effect';
import { clock, VoiceWave } from './voice-wave';

type Message = {
  role: 'user' | 'assistant';
  /** For a spoken question, empty until the server has turned it into words */
  content: string;
  voice?: Recording;
  photo?: PreparedPhoto;
  /** What the coach saw in the photo. Later questions send this and not the photo. */
  seen?: string;
  failed?: boolean;
};
const STARTERS = [
  'What should I eat for dinner?',
  'I am hungry at night. What can I have?',
  'How do I get more protein in the mess?',
  'I ate too much today. What now?',
];

// Kept outside the component so that closing the sheet does not lose the conversation. It is gone after a reload.
let remembered: Message[] = [];
const inWords = (m: Message) => Boolean(m.content || m.seen);

export function CoachSheet() {
  const { store, today, close } = useApp();
  const { features } = useData();
  const [messages, setMessages] = useState(remembered);
  const [busy, setBusy] = useState(false);
  /** A question that failed for a reason that may pass */
  const [again, setAgain] = useState<Question | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const request = useRef<AbortController | null>(null);

  const toEnd = () => end.current?.scrollIntoView({ block: 'end' });
  useEffect(() => {
    // Without a recording that nobody could hear, and without the answer that said so
    remembered = messages.filter((m, i) => inWords(m) && (m.role === 'user' || inWords(messages[i - 1])));
    toEnd();
  }, [messages, again]);
  useEffect(() => () => request.current?.abort(), []);

  const ask = async (question: Question, before = messages) => {
    if (busy) return;
    const { photo, voice } = question;
    const asked: Message = { role: 'user', content: question.text, photo, voice };
    setMessages([...before, asked, { role: 'assistant', content: '' }]);
    setAgain(null);
    setBusy(true);
    // Puts a phone's keyboard away, so that the scan can be seen
    if (photo && window.matchMedia('(pointer: coarse)').matches) (document.activeElement as HTMLElement | null)?.blur();
    const change = (which: 'question' | 'answer', update: Partial<Message>) =>
      setMessages((all) =>
        all.map((m, i) => (i === all.length - (which === 'answer' ? 1 : 2) ? { ...m, ...update } : m)),
      );
    const controller = (request.current = new AbortController());
    try {
      // The coach reads the diary from the server, so send anything that is still only on this device
      await store.sync();
      const response = await post(
        '/api/coach',
        {
          today,
          time: new Date().toTimeString().slice(0, 5),
          // Failed questions stay on screen but are not sent again as history
          messages: [...before.filter((m) => !m.failed), asked]
            .slice(-9)
            .map(({ role, content, seen }) => ({ role, content, seen })),
          photo,
          voice: voice && { type: voice.type, data: voice.data },
        },
        controller.signal,
      );
      const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
      // After a photo or a recording, the first line says what was made of it
      let awaiting = Boolean(photo || voice);
      let so = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        so += value;
        if (awaiting) {
          const line = so.indexOf('\n');
          if (line < 0) continue;
          const { heard, seen } = JSON.parse(so.slice(0, line)) as { heard?: string; seen?: string };
          change('question', { content: [question.text, heard].filter(Boolean).join(' '), seen });
          so = so.slice(line + 1);
          awaiting = false;
        }
        change('answer', { content: so });
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      change('question', { failed: true });
      change('answer', { content: messageOf(error), failed: true });
      // The same question would hit the same limit or be just as hard to hear
      if (!(error instanceof ApiError) || error.status === 0 || error.status >= 500) setAgain(question);
    }
    setBusy(false);
  };

  return (
    <Sheet
      tall
      title="Ask the coach"
      onClose={close}
      footer={<CoachComposer busy={busy} onAsk={(question) => void ask(question)} />}
    >
      {messages.length === 0 ? (
        <>
          <p className="mb-3 text-mute">
            It can see your targets and today’s log. {features.voice ? 'Type, speak, or send' : 'Type, or send'} a photo
            of your plate, a menu or a packet.
          </p>
          <div className="flex flex-wrap gap-2">
            {STARTERS.map((q) => (
              <Chip key={q} className="text-left" onClick={() => void ask({ text: q })}>
                {q}
              </Chip>
            ))}
          </div>
          <p className="mt-4 text-sm text-mute">
            It is an AI, so check anything important, and ask a doctor about symptoms or medicines. Thali does not keep
            photos or recordings.{' '}
            <Link href="/privacy" className="underline underline-offset-2">
              Where they go
            </Link>
          </p>
        </>
      ) : (
        <div className="space-y-2.5" aria-live="polite" aria-busy={busy}>
          {messages.map((m, i) => {
            const waiting = busy && i >= messages.length - 2;
            if (m.role === 'user') return <Asked key={i} message={m} waiting={waiting} onShown={toEnd} />;
            return (
              <p key={i} className="mr-[5%] rounded-2xl bg-soft px-3.5 py-3 wrap-anywhere whitespace-pre-wrap">
                <span className="sr-only">Coach: </span>
                {m.content || (messages[i - 1]?.voice ? 'Listening' : 'Thinking')}
              </p>
            );
          })}
          {again && (
            <Button tone="soft" onClick={() => void ask(again, messages.slice(0, -2))}>
              Try again
            </Button>
          )}
          <div ref={end} />
        </div>
      )}
    </Sheet>
  );
}

/** A question in the conversation. While the coach takes it in, a light runs over it. */
function Asked({ message, waiting, onShown }: { message: Message; waiting: boolean; onShown: () => void }) {
  const { content, photo, voice, seen } = message;
  return (
    <div className="ml-[15%] overflow-hidden rounded-2xl bg-act text-on-act">
      <span className="sr-only">You: </span>
      {photo && <AskedPhoto photo={photo} looking={waiting && !seen} onShown={onShown} />}
      {content ? (
        <p className="px-3.5 py-3 wrap-anywhere whitespace-pre-wrap">{content}</p>
      ) : (
        voice && (
          <p className="flex items-center gap-3 px-3.5 py-2.5">
            <span className="sr-only">A spoken question, </span>
            <VoiceWave
              whole
              levels={voice.levels}
              bars={36}
              className={cx('max-w-52 min-w-0 flex-1', waiting && 'being-heard')}
            />
            {clock(voice.seconds)}
          </p>
        )
      )}
    </div>
  );
}

const LOOKING = ['Looking at your photo', 'Reading what is on it', 'Checking it against your day'];
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function AskedPhoto({ photo, looking, onShown }: { photo: PreparedPhoto; looking: boolean; onShown: () => void }) {
  const [scan, setScan] = useState<{ reading: PhotoReading; since: number } | null>(null);
  const [over, setOver] = useState(false);
  // The line gets to the bottom once, however quick the answer is, or it would only flicker
  useEffect(() => {
    if (looking || !scan) return;
    const left = SWEEP + 150 - (performance.now() - scan.since);
    const timer = setTimeout(() => (calm() ? setScan(null) : setOver(true)), calm() ? 0 : left);
    return () => clearTimeout(timer);
  }, [looking, scan]);

  return (
    <div className="relative">
      {/* eslint-disable-next-line @next/next/no-img-element -- a local preview that never goes through the image optimizer */}
      <img
        src={`data:${photo.type};base64,${photo.data}`}
        alt="Your photo"
        className="max-h-56 w-full object-cover"
        onLoad={(e) => {
          onShown();
          if (looking) setScan({ reading: readPhoto(e.currentTarget), since: performance.now() });
        }}
      />
      {scan && <ScanEffect reading={scan.reading} steps={LOOKING} over={over} onGone={() => setScan(null)} />}
    </div>
  );
}
