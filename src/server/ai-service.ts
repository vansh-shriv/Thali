import type { z } from 'zod';

export type Photo = { type: 'image/jpeg' | 'image/png' | 'image/webp'; data: string };
export type ChatMessage = { role: 'user' | 'assistant'; content: string };

/** What the app needs from an AI service, so that one can be swapped for another */
export interface AiService {
  /** One answer in the shape of `schema`, or null if the model gave none */
  answer<T>(ask: { system: string; text: string; photo?: Photo; schema: z.ZodType<T> }): Promise<T | null>;
  /** The visible words of an answer, piece by piece */
  chat(ask: { system: string; messages: ChatMessage[]; signal: AbortSignal }): AsyncGenerator<string, void>;
}

/** Why a service gave no answer. The message is for the server's log and never holds what people sent. */
export class AiFailure extends Error {
  /** Only photos are affected, so it is worth describing the meal in words */
  photosOnly = false;

  constructor(
    readonly kind: 'busy' | 'unreadable' | 'down',
    message: string,
    /** How long the service asks to wait */
    readonly waitSeconds = 0,
  ) {
    super(message);
  }
}
