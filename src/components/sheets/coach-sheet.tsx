'use client';

import { useEffect, useRef, useState } from 'react';
import { messageOf, post } from '../../client/api';
import { useApp } from '../app-provider';
import { Button, Chip, cx, Sheet } from '../ui';

type Message = { role: 'user' | 'assistant'; content: string; failed?: boolean };
const STARTERS = [
  'What should I eat for dinner?',
  'I am hungry at night. What can I have?',
  'How do I get more protein in the mess?',
  'I ate too much today. What now?',
];

// Kept outside the component so that closing the sheet does not lose the conversation. It is gone after a reload.
let remembered: Message[] = [];

export function CoachSheet() {
  const { store, today, close } = useApp();
  const [messages, setMessages] = useState(remembered);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const request = useRef<AbortController | null>(null);

  useEffect(() => {
    remembered = messages.filter((m) => m.content);
    end.current?.scrollIntoView({ block: 'end' });
  }, [messages]);
  useEffect(() => () => request.current?.abort(), []);

  const ask = async (question: string) => {
    const content = question.trim();
    if (!content || busy) return;
    // Failed questions stay on screen but are not sent again as history
    const history = [...messages.filter((m) => !m.failed), { role: 'user' as const, content }];
    setMessages([...messages, { role: 'user', content }, { role: 'assistant', content: '' }]);
    setText('');
    setBusy(true);
    const answer = (update: Partial<Message>) =>
      setMessages((all) => [...all.slice(0, -1), { ...all.at(-1)!, ...update }]);
    const controller = (request.current = new AbortController());
    try {
      // The coach reads the diary from the server, so send anything that is still only on this device
      await store.sync();
      const response = await post(
        '/api/coach',
        {
          today,
          time: new Date().toTimeString().slice(0, 5),
          messages: history.slice(-9).map(({ role, content: c }) => ({ role, content: c })),
        },
        controller.signal,
      );
      const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
      let so = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        so += value;
        answer({ content: so });
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      setMessages((all) => [
        ...all.slice(0, -2),
        { ...all.at(-2)!, failed: true },
        { role: 'assistant', content: messageOf(error), failed: true },
      ]);
    }
    setBusy(false);
  };

  return (
    <Sheet
      tall
      title="Ask the coach"
      onClose={close}
      footer={
        <form
          className="flex flex-1 gap-2.5"
          onSubmit={(e) => {
            e.preventDefault();
            void ask(text);
          }}
        >
          <input
            className="field-input"
            aria-label="Your question"
            placeholder="Type a question"
            maxLength={600}
            autoComplete="off"
            data-autofocus
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <Button type="submit" busy={busy}>
            Ask
          </Button>
        </form>
      }
    >
      {messages.length === 0 ? (
        <>
          <p className="mb-3 text-mute">
            It can see your targets and today’s log. It is an AI, so check anything important, and ask a doctor about
            symptoms or medicines.
          </p>
          <div className="flex flex-wrap gap-2">
            {STARTERS.map((q) => (
              <Chip key={q} className="text-left" onClick={() => void ask(q)}>
                {q}
              </Chip>
            ))}
          </div>
        </>
      ) : (
        <div className="space-y-2.5" aria-live="polite" aria-busy={busy}>
          {messages.map((m, i) => (
            <p
              key={i}
              className={cx(
                'rounded-2xl px-3.5 py-3 whitespace-pre-wrap wrap-anywhere',
                m.role === 'user' ? 'ml-[15%] bg-act text-on-act' : 'mr-[5%] bg-soft',
              )}
            >
              <span className="sr-only">{m.role === 'user' ? 'You: ' : 'Coach: '}</span>
              {m.content || 'Thinking'}
            </p>
          ))}
          <div ref={end} />
        </div>
      )}
    </Sheet>
  );
}
