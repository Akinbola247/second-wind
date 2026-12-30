// Paid models: never without a cap, never past it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'sw-model-'));
const { config } = await import('../src/config.js'),
  { chat, spent, most, NoAllowance } = await import('../src/model.js');

const world = (paid) => {
  const asked = [];
  return {
    asked,
    fetchImpl: async (_, o) => {
      const b = JSON.parse(o.body);
      asked.push(b);
      return b.model.endsWith(':free')
        ? { status: 429, json: async () => ({ error: { message: 'Rate limit exceeded: free-models-per-day. ' } }) }
        : paid(b, o);
    },
  };
};
const answer = (cost) => async () => ({
  status: 200,
  json: async () => ({ choices: [{ message: { content: 'hi' } }], usage: { cost } }),
});
const go = (w, o = {}) => chat([{ role: 'user', content: 'hi' }], [], { pauseMs: 1, fetchImpl: w.fetchImpl, ...o });
const body = { model: 'x', max_tokens: 8000 };

test('with no cap set, a paid model is never asked', async () => {
  const w = world(answer(0.01));
  await assert.rejects(go(w), NoAllowance);
  assert.ok(w.asked.length && w.asked.every((b) => b.model.endsWith(':free')));
  assert.equal(spent(), 0);
});
test('with a cap, paid models take over, at a limited price, and stop before the cap', async () => {
  config.paidCap = 0.05;
  const w = world(answer(0.012));
  let n = 0;
  try {
    for (; n < 50; n++) await go(w);
  } catch (e) {
    assert.ok(e instanceof NoAllowance);
  }
  assert.ok(n >= 3 && n < 5, `${n} calls`);
  assert.ok(spent() <= config.paidCap);
  assert.ok(Math.abs(spent() - n * 0.012) < 1e-9);
  assert.equal(w.asked.filter((b) => b.model.endsWith(':free')).length, 1);
  assert.deepEqual(w.asked[1].provider, { max_price: config.paidPrice });
});
test('without credit, or after the last day, a rescue waits for the free models', async () => {
  config.paidCap = 1;
  const before = spent(),
    broke = world(async () => ({
      status: 403,
      json: async () => ({ error: { code: 403, message: 'credits are exhausted', metadata: { reason: 'credits_exhausted' } } }),
    }));
  await assert.rejects(go(broke), NoAllowance);
  assert.ok(Math.abs(spent() - before) < 1e-9);
  config.paidUntil = '2020-01-01';
  const late = world(answer(0.01));
  await assert.rejects(go(late), NoAllowance);
  assert.ok(late.asked.every((b) => b.model.endsWith(':free')));
  config.paidUntil = '';
});
test('a call that never answers still counts, a refused one does not, and a new day starts at zero', async () => {
  const f = path.join(config.dataDir, 'spend.json');
  fs.writeFileSync(f, JSON.stringify({ day: '2020-01-01', usd: 9 }));
  assert.equal(spent(), 0);
  config.paidCap = 1;
  const refuses = world(async () => ({ status: 502, json: async () => ({ error: { message: 'busy' } }) }));
  await assert.rejects(go(refuses), /no model answered/);
  assert.ok(spent() < 1e-9);
  let first = true;
  const slow = world((b, o) =>
    first
      ? ((first = false), new Promise((_, no) => o.signal.addEventListener('abort', () => no(new Error('cut')))))
      : answer(0)(),
  );
  await go(slow, { hedgeMs: 20 });
  assert.ok(spent() >= most(body) * 0.9, String(spent()));
  fs.rmSync(config.dataDir, { recursive: true });
});
