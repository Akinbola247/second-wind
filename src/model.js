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

