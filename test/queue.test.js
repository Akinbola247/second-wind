// Two labs, the wait for the models, and the list that is worked through at night. No machine and no GitHub.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'sw-queue-'));
process.env.LABS = 'show,v1,https://show.example work,v1,https://work.example';
const line = await import('../src/queue.js');
const { url } = await import('../src/lab.js');
const { NoAllowance } = await import('../src/model.js');
const { jobs, save } = await import('../src/store.js');
const { newJob } = await import('../src/limits.js');
const { planAll, planFor, tonight } = await import('../src/night.js');

const old = '2015-01-01T00:00:00Z';
const make = (full, extra) => newJob({ full, born: old }, extra);
const settle = () => new Promise((ok) => setTimeout(ok, 15));
/** Holds every step open until the test lets it go, and notes which lab it ran on. */
function hold() {
  const open = [];
  const step = (kind) => (job, say) =>
    new Promise((ok, no) => {
      open.push({
        kind,
        job,
        name: job.repo.full,
        lab: url(),
        end: (status = 'revived', extra = {}) => {
          Object.assign(job, { status, proof: { grade: 'strong', seconds: 1 }, ...extra });
          say('done', 'Alive', { ok: status !== 'beyond' });
          ok(job);
        },
        fail: no,
      });
    });
  line.steps.rescue = step('rescue');
  line.steps.prove = step('replay');
  return open;
}

test('a replay runs at once while a rescue is going, and neither takes the other one down', async () => {
  const open = hold(),
    a = make('x/a'),
    b = make('x/b'),
    done = make('x/done', { status: 'revived', proof: {} });
  save(done);
  line.addRescue(a);
  line.addRescue(b);
  line.addReplay(done);
  assert.deepEqual(
    open.map((o) => [o.name, o.lab]),
    [
      ['x/a', 'http://app--work.sprite.internal'],
      ['x/done', 'http://app--show.sprite.internal'],
    ],
  );
  assert.equal(line.placeOf(b), 0);
  open[1].end();
  await settle();
  assert.equal(open.length, 2); // the free lab is not for rescues
  assert.equal(line.liveUrl(done), 'https://show.example');
  open[0].end();
  await settle();
  assert.equal(open[2].name, 'x/b');
  assert.ok(line.isLive(done));
  open[2].end();
  await settle();
  assert.deepEqual([line.isLive(a), line.isLive(b), line.isLive(done)], [false, true, true]);
});

test('a page that opens is kept while the agent waits, and only a better result replaces it', async () => {
  const open = hold(),
    job = make('x/half');
  line.addRescue(job);
  open[0].end('partial', { waitUntil: Date.now() + 60, script: 'one' });
  await settle();
  assert.deepEqual([job.status, job.deepen, line.running().length], ['partial', true, 0]);
  assert.ok(line.isLive(job));
  await new Promise((ok) => setTimeout(ok, 60));
  line.pump();
  assert.equal(job.status, 'partial');
  open[1].end('beyond', { reason: 'no' });
  await settle();
  assert.deepEqual([job.status, job.script, job.deepen], ['partial', 'one', undefined]);

  const again = make('x/better');
  line.addRescue(again);
  open[2].end('partial', { waitUntil: Date.now() + 30 });
  await settle();
  await new Promise((ok) => setTimeout(ok, 40));
  line.pump();
  open[3].end('revived', { script: 'two' });
  await settle();
  assert.deepEqual([again.status, again.script, again.waitUntil, again.run.finished], ['revived', 'two', undefined, true]);
});

test('when the models are spent, a rescue goes back in line and replays carry on', async () => {
  const open = hold(),
    job = make('x/wait'),
    done = jobs.get([...jobs.keys()].find((k) => jobs.get(k).repo.full === 'x/done'));
  line.addRescue(job);
  open[0].fail(new NoAllowance());
  await settle();
  assert.equal(job.status, 'queued');
  assert.ok(job.waitUntil > Date.now());
  assert.equal(line.ahead(), 0);
  line.addReplay(done);
  assert.equal(open[1].kind, 'replay');
  open[1].end();
  await settle();
});

test('a list is done three at a time, and the rest on the nights that follow', async () => {
  hold();
  const projects = ['one', 'gone', 'two', 'three', 'four', 'five'].map((n) => ({ full: `mara/${n}` })),
    find = async () => ({ projects });
  const look = async (full) => {
    if (/gone/.test(full)) throw new Error('GitHub has no public repo at that address');
    return { full, born: old };
  };
  const mine = () => [...jobs.values()].filter((j) => j.repo.full.startsWith('mara/')).map((j) => j.repo.full.slice(5));
  await tonight(new Date(), { look }); // the first day on record
  await planAll('Mara', '1.1.1.1', { find, look });
  assert.deepEqual(
    [mine(), planFor('mara')],
    [
      ['one', 'two', 'three'],
      ['mara/four', 'mara/five'],
    ],
  );
  await planAll('mara', '1.1.1.1', { find, look });
  assert.equal(mine().length, 3); // asking twice changes nothing
  await tonight(new Date(), { look });
  assert.equal(mine().length, 3);
  const morrow = new Date(Date.now() + 86_400_000);
  morrow.setUTCHours(0, 1);
  await tonight(morrow, { look });
  assert.equal(mine().length, 3); // too early
  morrow.setUTCHours(0, 3);
  await tonight(morrow, { look });
  assert.deepEqual([mine().length, planFor('mara')], [5, null]);
  assert.ok([...jobs.values()].find((j) => j.repo.full === 'mara/five').night);
  fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true });
});
