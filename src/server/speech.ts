import 'server-only';
import { z } from 'zod';
import { AiFailure, type Recording } from './ai-service';
import { env } from './env';
import { explain } from './groq';

/** Quicker, a little less exact, and used when the day's allowance of the usual model runs out. It has one of its own. */
const SPARE = 'whisper-large-v3-turbo';

/** Whisper takes this for what was said just before, and goes on in the same spelling and script */
const BEFORE =
  'Kal raat maine do roti, dal tadka aur paneer bhurji khayi. How many calories and how much protein is that? Poha, idli, dosa, sambar, rajma chawal, chole, paratha, khichdi, dahi, sattu, soya chunks.';

const transcript = z.object({
  text: z.string(),
  // Only used to tell silence from speech, so the words count without them
  segments: z
    .array(z.object({ text: z.string(), no_speech_prob: z.number() }))
    .nullish()
    .catch(null),
});

/** Turns a spoken question into words, in whatever language it was asked */
export async function hear({ type, data }: Recording): Promise<string> {
  const config = env.voice;
  if (!config) throw failed(new AiFailure('down', 'Spoken questions need GROQ_API_KEY'));
  const sound = new Blob([Buffer.from(data, 'base64')], { type });

  const listen = async (model: string) => {
    const form = new FormData();
    form.set('file', sound, `question.${type.split('/')[1]}`);
    form.set('model', model);
    form.set('prompt', BEFORE);
    form.set('temperature', '0');
    form.set('response_format', 'verbose_json');
    const response = await fetch(`${config.url}/audio/transcriptions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.key}` },
      body: form,
      signal: AbortSignal.timeout(15_000),
    }).catch((error: Error) => {
      throw new AiFailure('down', `Groq could not be reached: ${error.name}`);
    });
    if (!response.ok) throw await explain(response, model);
    const said = transcript.safeParse(await response.json().catch(() => null));
    if (!said.success) throw new AiFailure('down', `Groq ${model}: the transcript was not in the right shape`);
    const words = spoken(said.data);
    if (!words) throw new AiFailure('unreadable', `Groq ${model}: nobody spoke`);
    return words;
  };

  return listen(config.model)
    .catch((error: unknown) => {
      if (!(error instanceof AiFailure) || error.kind !== 'busy') throw error;
      return listen(SPARE);
    })
    .catch((error: unknown) => {
      throw failed(error);
    });
}

/** Given silence, Whisper makes something up: a thank-you from the end of a video, or the text it was told came before */
function spoken({ text, segments }: z.infer<typeof transcript>) {
  const loud = segments?.length ? segments.filter((segment) => segment.no_speech_prob < 0.6) : [{ text }];
  const words = loud
    .map((segment) => segment.text)
    .join('')
    .trim()
    .slice(0, 2000);
  const invented = /^(thank you( so much)?|thanks for watching|you|bye)[.!]*$/i.test(words);
  return invented || (words.length > 40 && BEFORE.includes(words)) ? '' : words;
}

function failed(error: unknown) {
  if (error instanceof AiFailure) error.part = 'voice';
  return error;
}
