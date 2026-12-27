import 'server-only';
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { AiFailure, type AiService, type Photo } from './ai-service';

/** Claude, from https://platform.claude.com */
export function claude(config: { key: string; model: string; photoModel: string }): AiService {
  const client = new Anthropic({ apiKey: config.key, maxRetries: 1, timeout: 60_000 });
  return {
    async answer({ system, text, photo, schema }) {
      try {
        const message = await client.messages.parse({
          model: photo ? config.photoModel : config.model,
          max_tokens: 8000,
          system,
          messages: [
            {
              role: 'user',
              content: [...(photo ? [image(photo)] : []), { type: 'text', text }],
            },
          ],
          output_config: { format: zodOutputFormat(schema) },
        });
        return message.stop_reason === 'refusal' ? null : message.parsed_output;
      } catch (error) {
        throw explain(error);
      }
    },
    async describe({ system, text, photo }) {
      try {
        const message = await client.messages.create({
          model: config.photoModel,
          max_tokens: 1500,
          system,
          messages: [{ role: 'user', content: [image(photo), { type: 'text', text }] }],
        });
        const seen = message.content.map((part) => (part.type === 'text' ? part.text : '')).join('');
        if (!seen.trim()) throw new AiFailure('unreadable', `Claude ${config.photoModel}: nothing was said about it`);
        return seen.trim();
      } catch (error) {
        const failure = explain(error);
        if (failure instanceof AiFailure) failure.part = 'photo';
        throw failure;
      }
    },
    async *chat({ system, messages, signal }) {
      const stream = client.messages.stream({ model: config.model, max_tokens: 4000, system, messages }, { signal });
      try {
        for await (const event of stream)
          if (event.type === 'content_block_delta' && event.delta.type === 'text_delta' && event.delta.text)
            yield event.delta.text;
      } catch (error) {
        throw explain(error);
      } finally {
        stream.abort();
      }
    },
  };
}

const image = ({ type, data }: Photo) => ({
  type: 'image' as const,
  source: { type: 'base64' as const, media_type: type, data },
});

function explain(error: unknown) {
  if (!(error instanceof Anthropic.APIError)) return error;
  const detail = `Claude ${error.status ?? ''} ${error.name}: ${error.message}`;
  if (error.status === 429 || error.status === 529)
    return new AiFailure('busy', detail, Number(error.headers?.get('retry-after')) || 0);
  return new AiFailure(error.status === 400 ? 'unreadable' : 'down', detail);
}
