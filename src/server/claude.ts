import 'server-only';
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { AiFailure, type AiService } from './ai-service';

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
              content: [
                ...(photo
                  ? [
                      {
                        type: 'image' as const,
                        source: { type: 'base64' as const, media_type: photo.type, data: photo.data },
                      },
                    ]
                  : []),
                { type: 'text', text },
              ],
            },
          ],
          output_config: { format: zodOutputFormat(schema) },
        });
        return message.stop_reason === 'refusal' ? null : message.parsed_output;
      } catch (error) {
        throw explain(error);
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

function explain(error: unknown) {
  if (!(error instanceof Anthropic.APIError)) return error;
  const detail = `Claude ${error.status ?? ''} ${error.name}: ${error.message}`;
  if (error.status === 429 || error.status === 529)
    return new AiFailure('busy', detail, Number(error.headers?.get('retry-after')) || 0);
  return new AiFailure(error.status === 400 ? 'unreadable' : 'down', detail);
}
