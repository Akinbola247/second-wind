// Claude as the paid backup, through the Sprites Claude connector. The agent keeps its conversation in the format the free
// models use, so this file translates it there and back. The key stays with the connector.
import Anthropic from '@anthropic-ai/sdk';
import { config } from './config.js';

const LONG = 100_000; // a longer prompt is billed at a higher rate
const rate = (tokens) => (tokens > LONG ? config.claudePrice.long : config.claudePrice.short);
const MAX_TOKENS = 16_000; // its thinking counts too

/** The most this call can cost, in dollars. Two characters a token is more than text ever takes. */
export const mostClaude = (body) => {
  const tokens = JSON.stringify(body).length / 2,
    r = rate(tokens);
  return (tokens * r.prompt * 1.25 + MAX_TOKENS * r.completion) / 1e6;
};
/** What it did cost. Writing to the cache costs a quarter more than reading a prompt afresh, reading from it a tenth. */
export const costOf = (u) => {
  const wrote = u.cache_creation_input_tokens || 0,
    read = u.cache_read_input_tokens || 0,
    r = rate(u.input_tokens + wrote + read);
  return ((u.input_tokens + wrote * 1.25 + read * 0.1) * r.prompt + u.output_tokens * r.completion) / 1e6;
};

const object = (raw) => {
  try {
    const v = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (v && typeof v === 'object' && !Array.isArray(v)) return v;
  } catch {} // some free models write broken arguments; the answer to that call already says so
  return { unreadable: String(raw) };
};

/** Tool calls get new ids: those of the free models can repeat, or contain characters that Claude refuses. */
export function toClaude({ messages, tools = [], tool_choice }) {
  const out = [],
    ids = new Map(),
    push = (role, blocks) => {
      if (!blocks.length) return;
      const last = out.at(-1);
      if (last?.role === role) last.content.push(...blocks);
      else out.push({ role, content: blocks });
    },
    text = (t) => (t?.trim() ? [{ type: 'text', text: t }] : []);
  let n = 0;
  for (const m of messages) {
    if (m.role === 'system') continue;
    if (m.role === 'tool') {
      push('user', [{ type: 'tool_result', tool_use_id: ids.get(m.tool_call_id), content: m.content || '(nothing)' }]);
      continue;
    }
    const calls = (m.tool_calls || []).map((c) => {
      ids.set(c.id, `call_${++n}`);
      return { type: 'tool_use', id: `call_${n}`, name: c.function.name, input: object(c.function.arguments) };
    });
    push(m.role, [...text(m.content), ...calls]);
  }
  const cache_control = { type: 'ephemeral' },
    last = out.at(-1)?.content;
  if (last) last[last.length - 1] = { ...last.at(-1), cache_control };
  const system = messages
    .filter((m) => m.role === 'system')
    .map((m) => m.content)
    .join('\n\n');
  return {
    max_tokens: MAX_TOKENS,
    output_config: { effort: 'medium' },
    ...(system ? { system: [{ type: 'text', text: system, cache_control }] } : {}),
    messages: out,
    ...(tools.length
      ? {
          tools: tools.map(({ function: f }) => ({ name: f.name, description: f.description, input_schema: f.parameters })),
          tool_choice: tool_choice?.function ? { type: 'tool', name: tool_choice.function.name } : { type: 'auto' },
        }
      : {}),
  };
}

export const fromClaude = (res) => {
  const of = (type) => res.content.filter((b) => b.type === type),
    calls = of('tool_use').map((b) => ({
      id: b.id,
      type: 'function',
      function: { name: b.name, arguments: JSON.stringify(b.input) },
    }));
  return {
    role: 'assistant',
    content: of('text')
      .map((b) => b.text)
      .join('\n'),
    ...(calls.length ? { tool_calls: calls } : {}),
  };
};

/** No credit, a spending limit reached, or access taken away. Asking again won't help, so the rescue waits for the free models. */
export class Unavailable extends Error {}
const closed = (e) =>
  [400, 401, 402, 403].includes(e.status) ||
  /connection_refresh_on_hold/.test(e.message) || // the link has to be renewed in the dashboard
  (e.status === 429 && e.error?.error?.details?.error_code === 'enforced_spend_limit_reached');

/** One call. `settle` is told what it cost, once an answer or a refusal has arrived. */
export async function askClaude(model, body, { signal, fetchImpl, settle }) {
  const client = new Anthropic({ baseURL: config.claudeGateway, apiKey: 'sprites', maxRetries: 0, fetch: fetchImpl });
  let res;
  try {
    res = await client.messages.create({ model, ...toClaude(body) }, { signal });
  } catch (e) {
    if (e instanceof Anthropic.APIError && e.status) settle(0);
    if (!(e instanceof Anthropic.APIError) || !closed(e)) throw e;
    console.error('claude', e.status, e.message);
    throw new Unavailable('Claude is not available');
  }
  const cost = costOf(res.usage);
  settle(cost);
  if (res.stop_reason === 'refusal') throw new Unavailable('Claude declined');
  if (res.stop_reason === 'max_tokens') throw new Error(`${model}: the answer was cut off`);
  return { message: fromClaude(res), model, cost };
}
