import type { z } from 'zod';

export type Photo = { type: 'image/jpeg' | 'image/png' | 'image/webp'; data: string };
/** A spoken question. The three formats are what Chrome, Firefox and Safari record. */
export type Recording = { type: 'audio/webm' | 'audio/ogg' | 'audio/mp4'; data: string };
export type ChatMessage = { role: 'user' | 'assistant'; content: string };

/** What the app needs from an AI service, so that one can be swapped for another */
export interface AiService {
  /** One answer in the shape of `schema`, or null if the model gave none */
  answer<T>(ask: { system: string; text: string; photo?: Photo; schema: z.ZodType<T> }): Promise<T | null>;
  /** What a photo shows, in words */
  describe(ask: { system: string; text: string; photo: Photo }): Promise<string>;
  /** The visible words of an answer, piece by piece */
  chat(ask: { system: string; messages: ChatMessage[]; signal: AbortSignal }): AsyncGenerator<string, void>;
}

/** Why a service gave no answer. The message is for the server's log and never holds what people sent. */
export class AiFailure extends Error {
  /** The only part that is affected, if the rest is still worth trying */
  part?: 'photo' | 'voice';

  constructor(
    readonly kind: 'busy' | 'unreadable' | 'down',
    message: string,
    /** How long the service asks to wait */
    readonly waitSeconds = 0,
  ) {
    super(message);
  }
}
