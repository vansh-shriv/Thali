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

  if (req.method === 'POST' && req.url === '/v1/messages') {
    const body = await read(req);
    const content = body.messages.at(-1).content;
    const text = typeof content === 'string' ? content : content.map((c) => c.text ?? '').join(' ');
    const message = (blocks) => ({
      id: 'msg_test',
      type: 'message',
      role: 'assistant',
      model: body.model,
      content: blocks,
      stop_reason: 'end_turn',
      stop_sequence: null,
      usage: { input_tokens: 1, output_tokens: 1 },
    });
    if (text.includes('overloaded'))
      return send(529, { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } });
    if (!body.stream) {
      const photo =
        Array.isArray(content) && content.some((c) => c.type === 'image' && c.source.media_type === 'image/jpeg');
      const items = text.includes('nothing')
        ? []
        : photo
          ? [item('Masala dosa', 'dosa', 1, 300, 6.5)]
          : [item('Roti', 'roti', 2, 110, 3.6), item('<b>Dal</b> tadka', 'katori', 1, 148, 7.5)];
      return send(200, message([{ type: 'text', text: JSON.stringify({ items }) }]));
    }
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    const event = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
    const kcal = /"kcal":(\d+)/.exec(typeof body.system === 'string' ? body.system : '')?.[1];
    event('message_start', { message: { ...message([]), stop_reason: null } });
    event('content_block_start', { index: 0, content_block: { type: 'text', text: '' } });
    for (const part of ['Have dal, two roti ', `and curd. Your plan is ${kcal} kcal.`]) {
      event('content_block_delta', { index: 0, delta: { type: 'text_delta', text: part } });
      await new Promise((r) => setTimeout(r, 50));
    }
    event('content_block_stop', { index: 0 });
    event('message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 1 } });
    event('message_stop', {});
    return res.end();
  }
  send(404, {});
}).listen(Number(process.env.PORT));
