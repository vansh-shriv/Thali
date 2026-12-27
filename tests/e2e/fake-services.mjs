/** Stand-ins for the outside services, with answers in their real formats */
import { createServer } from 'node:http';

const item = (name, unit, qty, kcal, protein) => ({
  name,
  unit,
  grams: 150,
  qty,
  kcal,
  protein_g: protein,
  carbs_g: 20,
  fat_g: 4,
  fibre_g: 4,
  added_sugar_g: 0,
  saturated_fat_g: 1,
  sodium_mg: 380,
  iron_mg: 2,
  calcium_mg: 28,
  vitamin_b12_mcg: 0,
});
const products = {
  // The format used since API 3.5
  8901491101837: {
    product_name: 'Classic Salted Chips',
    brands: ['Test Brand'],
    serving_quantity: 30,
    serving_quantity_unit: 'g',
    nutrition: {
      aggregated_set: {
        per: '100g',
        preparation: 'as_sold',
        nutrients: {
          'energy-kcal': { value: 536, unit: 'kcal' },
          proteins: { value: 6.7, unit: 'g' },
          carbohydrates: { value: 53, unit: 'g' },
          fat: { value: 33, unit: 'g' },
          sugars: { value: 1.7, unit: 'g' },
          'saturated-fat': { value: 12, unit: 'g' },
          sodium: { value: 0.57, unit: 'g' },
          iron: { value: 1.4, unit: 'mg' },
        },
      },
    },
  },
  // Known, but without a nutrition label
  8901063010031: { product_name: 'Mystery Biscuit', brands: 'Someone' },
};

/** Emails sent so far. Tests read them at /inbox/<address>. */
const sent = [];

const readText = async (req) => {
  let body = '';
  for await (const chunk of req) body += chunk;
  return body;
};
const read = async (req) => JSON.parse((await readText(req)) || 'null');
const base64url = (text) => Buffer.from(text).toString('base64url');

createServer(async (req, res) => {
  const send = (status, body) =>
    res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
  if (req.url === '/') return send(200, { ok: true });

  const code = /^\/api\/v3\.6\/product\/(\d+)\.json/.exec(req.url)?.[1];
  if (code)
    return products[code]
      ? send(200, { status: 'success', code, product: products[code] })
      : send(404, { status: 'failure', code });

  // Google hands out a code, and swaps it here for a statement of who signed in. In the tests, the code is that statement.
  if (req.method === 'POST' && req.url === '/google/token') {
    const form = new URLSearchParams(await readText(req));
    const claims = Buffer.from(form.get('code'), 'base64url').toString();
    return send(200, {
      access_token: 'test',
      id_token: `${base64url('{"alg":"RS256"}')}.${base64url(claims)}.signature`,
      expires_in: 3600,
      scope: 'openid email profile',
      token_type: 'Bearer',
    });
  }

  if (req.method === 'POST' && req.url === '/emails') {
    sent.push(await read(req));
    return send(200, { id: String(sent.length) });
  }
  if (req.url.startsWith('/inbox/')) {
    const address = decodeURIComponent(req.url.slice('/inbox/'.length));
    return send(
      200,
      sent.filter((m) => m.to.includes(address)),
    );
  }

  // Groq, in the formats it shares with OpenAI
  if (req.method === 'POST' && req.url === '/openai/v1/audio/transcriptions') {
    const pieces = [];
    for await (const piece of req) pieces.push(piece);
    const form = await new Response(Buffer.concat(pieces), { headers: req.headers }).formData();
    const file = form.get('file');
    if (
      !(file instanceof File) ||
      !/^question\.(webm|ogg|mp4)$/.test(file.name) ||
      file.size < 500 ||
      !form.get('model')
    )
      return send(400, { error: { message: 'could not process file - is it a valid media file?' } });
    const text = ' Rajma mein kitna protein hai?';
    return send(200, {
      task: 'transcribe',
      language: 'hindi',
      duration: 2,
      text,
      segments: [{ id: 0, start: 0, end: 2, text, avg_logprob: -0.1, compression_ratio: 1, no_speech_prob: 0.01 }],
    });
  }
  if (req.method === 'POST' && req.url === '/openai/v1/chat/completions') {
    const body = await read(req);
    const content = body.messages.at(-1).content;
    const text = typeof content === 'string' ? content : content.map((c) => c.text ?? '').join(' ');
    if (text.includes('overloaded'))
      return send(503, { error: { message: 'Service Unavailable', type: 'service_unavailable' } });
    if (!body.stream) {
      const reply = (words) =>
        send(200, { choices: [{ index: 0, message: { role: 'assistant', content: words }, finish_reason: 'stop' }] });
      // One model says what is in the photo, and the other turns those words into food
      if (Array.isArray(content) && content.some((c) => c.image_url?.url.startsWith('data:image/jpeg;base64,')))
        return reply(
          body.messages[0].content.includes('diet coach')
            ? 'A menu: masala dosa 90, idli 50, poha 40'
            : '1 - large rolled golden crepe - masala dosa - as long as the plate',
        );
      const answer = text.includes('nothing')
        ? { listed: [], other: [] }
        : text.includes('rolled golden crepe')
          ? { listed: [{ name: 'Masala dosa', qty: 1 }], other: [] }
          : { listed: [{ name: 'Roti, plain', qty: 2 }], other: [item('<b>Dal</b> tadka', 'katori', 1, 148, 7.5)] };
      return reply(JSON.stringify(answer));
    }
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    const kcal = /"kcal":(\d+)/.exec(body.messages[0].content)?.[1];
    const answer = text.includes('A menu: masala dosa')
      ? ['From this menu, ', 'have the idli.']
      : text.includes('Rajma')
        ? ['About 9 g ', 'in a katori.']
        : ['Have dal, two roti ', `and curd. Your plan is ${kcal} kcal.`];
    for (const words of answer) {
      res.write(
        `data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: words }, finish_reason: null }] })}\n\n`,
      );
      await new Promise((r) => setTimeout(r, 50));
    }
    return res.end('data: [DONE]\n\n');
  }
  send(404, {});
}).listen(Number(process.env.PORT));
