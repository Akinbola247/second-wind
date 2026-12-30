// Claude as the paid model: the conversation is translated faithfully, the money is counted, and a closed account only means waiting.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'sw-claude-'));
const { config } = await import('../src/config.js'),
  { toClaude, fromClaude, costOf, mostClaude } = await import('../src/claude.js'),
  { chat, spent, NoAllowance } = await import('../src/model.js'),
  { TOOLS } = await import('../src/agent.js');
config.paidCap = 1;
config.claudeGateway = 'http://gateway.test/claude/x';

const call = (id, name, args) => ({ id, type: 'function', function: { name, arguments: args } });
const talk = [
  { role: 'system', content: 'Be good' },
  { role: 'user', content: 'Revive it' },
  {
    role: 'assistant',
    content: 'Looking',
    tool_calls: [call('functions.look:0', 'look', '{"cmd":"ls"}'), call('b', 'look', '{bad')],
  },
  { role: 'tool', tool_call_id: 'functions.look:0', content: 'a b c' },
  { role: 'tool', tool_call_id: 'b', content: '' },
  { role: 'assistant', content: '' },
  { role: 'user', content: 'Use a tool' },
  { role: 'assistant', content: '', tool_calls: [call('functions.look:0', 'look', '{"cmd":"pwd"}')] },
  { role: 'tool', tool_call_id: 'functions.look:0', content: '/home' },
];
const usage = { input_tokens: 1000, output_tokens: 200, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
const reply = (o = {}) => ({
  id: 'm',
  type: 'message',
  role: 'assistant',
  model: 'claude-haiku-5-5',
  stop_reason: 'tool_use',
  content: [
    { type: 'thinking', thinking: '', signature: 's' },
    { type: 'text', text: 'On it' },
    { type: 'tool_use', id: 'toolu_1', name: 'look', input: { cmd: 'ls' } },
  ],
  usage,
  ...o,
});
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const world = (claude) => {
  const asked = [];
  return {
    asked,
    fetchImpl: async (url, o) => {
      const b = JSON.parse(o.body);
      asked.push({ url: String(url), ...b });
      return b.model.endsWith(':free')
        ? json(429, { error: { message: 'Rate limit exceeded: free-models-per-day. ' } })
        : claude(b, o);
    },
  };
};
const go = (w, o = {}) => chat(talk, TOOLS, { pauseMs: 1, fetchImpl: w.fetchImpl, ...o });

test('a conversation with the free models carries over to Claude', () => {
  const r = toClaude({ messages: talk, tools: TOOLS, tool_choice: { type: 'function', function: { name: 'attempt' } } });
  assert.equal(r.system[0].text, 'Be good');
  assert.deepEqual(
    r.messages.map((m) => m.role),
    ['user', 'assistant', 'user', 'assistant', 'user'],
  );
  const blocks = r.messages.flatMap((m) => m.content),
    uses = blocks.filter((b) => b.type === 'tool_use'),
    results = blocks.filter((b) => b.type === 'tool_result');
  assert.equal(new Set(uses.map((u) => u.id)).size, 3);
  assert.deepEqual(
    results.map((x) => x.tool_use_id),
    uses.map((u) => u.id),
  );
  assert.ok(uses.every((u) => /^[\w-]+$/.test(u.id) && typeof u.input === 'object'));
  assert.ok(blocks.every((b) => b.type !== 'text' || b.text.trim()));
  assert.deepEqual(r.tool_choice, { type: 'tool', name: 'attempt' });
  assert.ok(r.tools.every((t) => t.name && t.input_schema.type === 'object'));
  assert.ok(!('temperature' in r));
});
test('its answer comes back in the shape the agent reads, without the hidden thinking', () => {
  const m = fromClaude(reply());
  assert.equal(m.content, 'On it');
  assert.deepEqual(JSON.parse(m.tool_calls[0].function.arguments), { cmd: 'ls' });
});
test('what it costs is counted, never above what was set aside', async () => {
  assert.ok(Math.abs(costOf(usage) - 0.0002) < 1e-12);
  assert.ok(Math.abs(costOf({ ...usage, input_tokens: 200_000 }) - 0.1005) < 1e-9);
  assert.ok(
    mostClaude({ messages: [{ role: 'user', content: 'word '.repeat(800) }] }) > costOf({ ...usage, output_tokens: 16_000 }),
  );
  const w = world(async () => json(200, reply())),
    r = await go(w);
  assert.equal(r.model, 'claude-haiku-5-5');
  assert.ok(Math.abs(spent() - 0.0002) < 1e-9);
  assert.equal(w.asked.at(-1).url, 'http://gateway.test/claude/x/v1/messages');
});
test('it stops at the cap', async () => {
  const before = spent();
  config.paidCap = before + 0.0001;
  const w = world(async () => json(200, reply()));
  await assert.rejects(go(w), NoAllowance);
  assert.ok(w.asked.every((b) => b.model.endsWith(':free')));
  assert.equal(spent(), before);
  config.paidCap = 1;
});
test('no credit, a spending limit or a refusal means waiting, not a failed rescue', async () => {
  const error = (type, message, more = {}) => ({ type: 'error', error: { type, message, ...more } });
  const answers = [
    json(400, error('invalid_request_error', 'Your credit balance is too low')),
    json(402, error('billing_error', 'Billing')),
    json(403, error('forbidden', 'This Sprite may not')),
    json(503, error('connection_refresh_on_hold', 'connection_refresh_on_hold')),
    json(429, error('rate_limit_error', 'Cap', { details: { error_code: 'enforced_spend_limit_reached' } })),
    json(200, reply({ stop_reason: 'refusal', content: [] })),
  ];
  for (const a of answers) {
    const w = world(async () => a);
    await assert.rejects(go(w), NoAllowance);
    assert.equal(w.asked.filter((b) => !b.model.endsWith(':free')).length, 1, 'asked once');
  }
});
test('a passing hiccup is tried again', async () => {
  let n = 0;
  const w = world(async () =>
    n++ ? json(200, reply()) : json(529, { type: 'error', error: { type: 'overloaded_error', message: 'busy' } }),
  );
  assert.equal((await go(w)).message.content, 'On it');
  assert.equal(n, 2);
  fs.rmSync(config.dataDir, { recursive: true });
});
