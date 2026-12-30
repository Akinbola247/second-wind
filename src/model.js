// Talks to models through the Sprites OpenRouter connector. The key never enters this machine.
// Free models are often busy or slow, so a slow answer is raced against the next model in the list.
import { config } from './config.js';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rested = new Map(), misses = new Map(); // model -> when to try it again, and failures in a row. The list is in order of preference.
/** The free models share a daily allowance. Once it is gone no model will answer until midnight UTC, so there is no point in asking around. */
export class NoAllowance extends Error { constructor(reset) { super('Today\'s free AI allowance is used up'); const r = Number(reset), now = Date.now(); this.until = r > now && r < now + 26 * 3_600_000 ? r + 60_000 : new Date().setUTCHours(24, 5, 0, 0); } }
const order = () => { const now = Date.now(), tired = (m) => (rested.get(m) || 0) > now; return [...config.models.filter((m) => !tired(m)), ...config.models.filter(tired)]; };

export const usable = (m) => !!m && (m.tool_calls?.length > 0 || !!m.content?.trim());

async function ask(model, body, signal, fetchImpl) {
  const res = await fetchImpl(config.gateway, { method: 'POST', headers: { 'content-type': 'application/json' }, signal, body: JSON.stringify({ model, ...body }) });
  const j = await res.json();
  const message = j.choices?.[0]?.message;
  if (/free-models-per-day/.test(j.error?.message || '')) throw new NoAllowance(j.error.metadata?.headers?.['X-RateLimit-Reset']);
  if (!usable(message)) throw new Error(`${model}: ${j.error?.message || `HTTP ${res.status}, empty answer`}`);
  return { message, model, cost: j.usage?.cost || 0 };
}

/** One pass over the models. Moves on at once after an error, or after `hedgeMs` of silence; first usable answer wins. */
function race(body, { fetchImpl, onNote, hedgeMs }) {
  return new Promise((resolve, reject) => {
    const all = new AbortController(), models = order(), n = models.length;
    let next = 0, open = 0, timer, over = false, last = '';
    const finish = (fn, v) => { if (over) return; over = true; clearTimeout(timer); all.abort(); fn(v); };
    const launch = () => {
      clearTimeout(timer);
      if (over) return;
      if (next >= n) { if (!open) finish(reject, new Error(last)); return; }
      const model = models[next++];
      open++;
      timer = setTimeout(launch, hedgeMs);
      ask(model, body, AbortSignal.any([all.signal, AbortSignal.timeout(150_000)]), fetchImpl)
        .then((r) => { rested.delete(model); misses.delete(model); finish(resolve, r); })
        .catch((e) => { open--; if (over) return; if (e instanceof NoAllowance) return finish(reject, e); last = e.message; const m = (misses.get(model) || 0) + 1; misses.set(model, m); rested.set(model, Date.now() + Math.min(90_000 * 2 ** (m - 1), 3_600_000)); // asking costs a call, even when the answer is no
        onNote(last); launch(); });
    };
    launch();
  });
}

export async function chat(messages, tools, { onNote = () => {}, deadline = Infinity, fetchImpl = fetch, hedgeMs = 40_000, force, pauseMs = 4000 } = {}) {
  const body = { messages, tools, tool_choice: force ? { type: 'function', function: { name: force } } : 'auto', temperature: 0.2, max_tokens: 8000 };
  let last;
  for (let round = 0; round < 5; round++) {
    if (Date.now() > deadline) throw new Error('out of time');
    try { return await race(body, { fetchImpl, onNote, hedgeMs }); } catch (e) { if (e instanceof NoAllowance) throw e; last = e; }
    if (round === 1) body.tool_choice = 'auto'; // some models refuse a forced tool
    await sleep(pauseMs * (round + 1));
  }
  throw new Error(`no model answered (${last?.message})`);
}
