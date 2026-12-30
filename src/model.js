// Talks to models through the Sprites OpenRouter connector. The key never enters this machine.
// Free models are often busy or slow, so a slow answer is raced against the next model in the list.
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';
import { askClaude, mostClaude, Unavailable } from './claude.js';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rested = new Map(),
  misses = new Map(); // model -> when to try it again, and failures in a row. The list is in order of preference.
/** The free models share a daily allowance. Once it is gone no model will answer until midnight UTC, so there is no point in asking around. */
export class NoAllowance extends Error {
  constructor(reset) {
    super("Today's free AI allowance is used up");
    const r = Number(reset),
      now = Date.now();
    this.until = r > now && r < now + 26 * 3_600_000 ? r + 60_000 : new Date().setUTCHours(24, 5, 0, 0);
  }
}
const order = (list) => {
  const now = Date.now(),
    tired = (m) => (rested.get(m) || 0) > now;
  return [...list.filter((m) => !tired(m)), ...list.filter(tired)];
};
let gone = null; // the last NoAllowance, so paid calls don't each ask a free model first

/** Money spent today, kept on disk. The most a call can cost is set aside before it is made, so the cap holds even when an answer never arrives. */
const today = () => new Date().toISOString().slice(0, 10),
  purse = () => path.join(config.dataDir, 'spend.json');
export const spent = () => {
  try {
    const p = JSON.parse(fs.readFileSync(purse(), 'utf8'));
    return p.day === today() ? p.usd : 0;
  } catch (e) {
    if (e.code === 'ENOENT') return 0;
    throw e;
  }
};
const add = (usd) => {
  const f = purse();
  fs.mkdirSync(config.dataDir, { recursive: true });
  fs.writeFileSync(f + '.tmp', JSON.stringify({ day: today(), usd: Math.max(0, spent() + usd) }));
  fs.renameSync(f + '.tmp', f);
};
/** What may be spent today. */
const cap = () => (config.paidUntil && today() > config.paidUntil ? 0 : config.paidCap);
export const most = (body) =>
  ((JSON.stringify(body).length / 2) * config.paidPrice.prompt + body.max_tokens * config.paidPrice.completion) / 1e6;

export const usable = (m) => !!m && (m.tool_calls?.length > 0 || !!m.content?.trim());

const isClaude = (model) => !!config.claudeGateway && model === config.claudeModel;

async function ask(model, body, signal, fetchImpl, paid) {
  const held = !paid ? 0 : isClaude(model) ? mostClaude(body) : most(body);
  if (paid) {
    if (spent() + held > cap()) throw gone;
    add(held);
    if (isClaude(model)) {
      try {
        return await askClaude(model, body, { signal, fetchImpl, settle: (cost) => add(cost - held) });
      } catch (e) {
        throw e instanceof Unavailable ? gone : e;
      }
    }
    body = { ...body, provider: { max_price: config.paidPrice }, usage: { include: true } };
  }
  const res = await fetchImpl(config.gateway, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    signal,
    body: JSON.stringify({ model, ...body }),
  });
  const j = await res.json();
  if (paid) add((j.usage?.cost ?? (j.error ? 0 : held)) - held);
  const message = j.choices?.[0]?.message;
  if (/free-models-per-day/.test(j.error?.message || '')) throw new NoAllowance(j.error.metadata?.headers?.['X-RateLimit-Reset']);
  // No credit left on the connector: the same as no paid models, so the rescue waits instead of failing.
  if (paid && (res.status === 402 || j.error?.metadata?.reason === 'credits_exhausted')) throw gone;
  if (!usable(message)) throw new Error(`${model}: ${j.error?.message || `HTTP ${res.status}, empty answer`}`);
  return { message, model, cost: j.usage?.cost || 0 };
}

/** One pass over the models. Moves on at once after an error, or after `hedgeMs` of silence; first usable answer wins. */
function race(body, list, { fetchImpl, onNote, hedgeMs, paid }) {
  return new Promise((resolve, reject) => {
    const all = new AbortController(),
      models = order(list),
      n = models.length;
    let next = 0,
      open = 0,
      timer,
      over = false,
      last = '',
      dry = null;
    const finish = (fn, v) => {
      if (over) return;
      over = true;
      clearTimeout(timer);
      all.abort();
      fn(v);
    };
    const launch = () => {
      clearTimeout(timer);
      if (over || dry) return;
      if (next >= n) {
        if (!open) finish(reject, new Error(last));
        return;
      }
      const model = models[next++];
      open++;
      timer = setTimeout(launch, hedgeMs);
      ask(model, body, AbortSignal.any([all.signal, AbortSignal.timeout(150_000)]), fetchImpl, paid)
        .then((r) => {
          rested.delete(model);
          misses.delete(model);
          finish(resolve, r);
        })
        .catch((e) => {
          open--;
          if (over) return;
          if (e instanceof NoAllowance) {
            dry = e;
            clearTimeout(timer);
          }
          if (dry) {
            if (!open) finish(reject, dry);
            return;
          }
          last = e.message;
          const m = (misses.get(model) || 0) + 1;
          misses.set(model, m);
          rested.set(model, Date.now() + Math.min(90_000 * 2 ** (m - 1), 3_600_000)); // asking costs a call, even when the answer is no
          onNote(last);
          launch();
        });
    };
    launch();
  });
}

/** Free models first. Paid ones only when the free allowance is gone, and only if the owner has set a daily cap. */
async function pass(body, o) {
  if (!(cap() > 0 && gone?.until > Date.now())) {
    try {
      return await race(body, config.models, o);
    } catch (e) {
      if (!(e instanceof NoAllowance) || !(cap() > 0)) throw e;
      gone = e;
    }
  }
  return race(body, config.claudeGateway ? [config.claudeModel] : config.paidModels, { ...o, paid: true });
}

export async function chat(
  messages,
  tools,
  { onNote = () => {}, deadline = Infinity, fetchImpl = fetch, hedgeMs = 40_000, force, pauseMs = 4000 } = {},
) {
  const body = {
    messages,
    tools,
    tool_choice: force ? { type: 'function', function: { name: force } } : 'auto',
    temperature: 0.2,
    max_tokens: 8000,
  };
  let last;
  for (let round = 0; round < 5; round++) {
    if (Date.now() > deadline) throw new Error('out of time');
    try {
      return await pass(body, { fetchImpl, onNote, hedgeMs });
    } catch (e) {
      if (e instanceof NoAllowance) throw e;
      last = e;
    }
    if (round === 1) body.tool_choice = 'auto'; // some models refuse a forced tool
    await sleep(pauseMs * (round + 1));
  }
  throw new Error(`no model answered (${last?.message})`);
}
