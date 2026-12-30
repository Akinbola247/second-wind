// Who works on which lab, and in what order.
// With more than one lab, the first is kept free of rescues, so bringing a finished project back never waits behind a ten-minute rescue.
import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { config } from './config.js';
import { on } from './lab.js';
import { jobs, save, remember, recall } from './store.js';
import { rescue, prove } from './pipeline.js';
import { NoAllowance } from './model.js';
import { agreed } from './pulls.js';

const MAX_RESTARTS = 5;
export const steps = { rescue, prove }; // tests put their own here
const wasLive = recall('live-on', {});
const lanes = config.labs.map((lab, i) => ({
  lab,
  i,
  entry: null,
  live: wasLive[lab.name]?.id || null,
  since: wasLive[lab.name]?.since || 0,
}));
const queue = []; // { job, kind: 'rescue' | 'replay' }

const asleep = (q) => q.kind === 'rescue' && q.job.waitUntil > Date.now();
const awake = () => queue.filter((q) => !asleep(q));
export const ahead = () => awake().length;
export const length = () => queue.length;
export const placeOf = (job) => awake().findIndex((q) => q.job === job);
export const running = () =>
  lanes.filter((l) => l.entry).map(({ entry: { job, kind } }) => ({ id: job.id, repo: job.repo.full, kind }));
export const isBusy = (job) => lanes.some((l) => l.entry?.job === job) || queue.some((q) => q.job === job && q.kind === 'replay');
export const liveUrl = (job) => lanes.find((l) => l.live === job.id)?.lab.live || null;
export const isLive = (job) => lanes.some((l) => l.live === job.id);

function setLive(lane, id) {
  Object.assign(lane, { live: id, since: Date.now() });
  remember('live-on', Object.fromEntries(lanes.map((l) => [l.lab.name, { id: l.live, since: l.since }])));
}

/** The free lab this entry should use: where it is live already, then an empty one, then the one whose app has been up longest. */
function laneFor({ job, kind }) {
  const free = lanes.filter((l) => !l.entry && (kind === 'replay' || lanes.length === 1 || l.i > 0));
  return free.sort((a, b) => (b.live === job.id) - (a.live === job.id) || !!a.live - !!b.live || a.since - b.since)[0];
}

/** Closing the page must not stop a rescue, and this Sprite dozes off after ten minutes without a visitor. */
let holding = false;
function stayAwake(want) {
  if (!want && !holding) return;
  holding = want;
  const args = want ? ['--for', '15m'] : ['--release'];
  spawn('sprite-env', ['keep-awake', ...args], { stdio: 'ignore' }).on('error', () => {
    /* not on a Sprite */
  });
}
setInterval(() => {
  if (lanes.some((l) => l.entry)) stayAwake(true);
}, 5 * 60_000).unref();

export function pump() {
  for (const q of awake()) {
    if (lanes.some((l) => l.entry?.job === q.job)) continue; // one thing at a time for each project
    const lane = laneFor(q);
    if (!lane) continue;
    queue.splice(queue.indexOf(q), 1);
    lane.entry = q;
    work(lane, q)
      .catch((e) => console.error('queue', e))
      .finally(() => {
        lane.entry = null;
        pump();
      });
  }
  stayAwake(lanes.some((l) => l.entry));
}

/** The models are spent until midnight UTC. Everything that needs them waits together. */
function waitForModels(until) {
  for (const q of queue)
    if (q.kind === 'rescue') {
      q.job.waitUntil = until;
      save(q.job);
    }
  setTimeout(pump, until - Date.now() + 1000).unref();
}

async function work(lane, { job, kind }) {
  delete job.waitUntil;
  delete job.asIs;
  const run = { kind, id: randomBytes(4).toString('hex'), events: [], startedAt: Date.now() };
  job.run = run;
  setLive(lane, null);
  const say = (k, text, extra = {}) => {
    run.events.push({ t: Date.now() - run.startedAt, k, text, ...extra });
    if (run.events.length % 4 === 0) save(job);
  };
  try {
    await on(lane.lab, () => (kind === 'replay' ? steps.prove(job, say) : job.deepen ? deepen(job, say) : first(job, say)));
    if (['revived', 'partial'].includes(job.status) && run.events.at(-1)?.ok) setLive(lane, job.id);
    if (kind === 'rescue') agreed(job);
  } catch (e) {
    console.error(job.id, e);
    if (e instanceof NoAllowance) {
      if (job.status !== 'partial') {
        job.status = 'queued';
        job.attempts = 0;
      }
      job.asIs = !!job.found?.ok; // the untouched copy opens, and it is still up
      if (job.asIs) setLive(lane, job.id);
      delete job.run;
      delete job.found;
      job.waitUntil = e.until;
    } else {
      if (kind === 'rescue' && job.status !== 'partial') {
        job.status = 'beyond';
        job.reason = e.message;
      }
      delete job.deepen;
      say('done', `Stopped: ${e.message}`, { phase: 'done', ok: false });
    }
  }
  run.finished = true;
  if (kind === 'rescue' && !job.waitUntil) job.doneAt = Date.now();
  if (kind === 'rescue' && job.waitUntil) {
    job.deepen = job.status === 'partial';
    queue.unshift({ job, kind });
    waitForModels(job.waitUntil);
  }
  save(job);
}

async function first(job, say) {
  job.status = 'running';
  await steps.rescue(job, say);
  job.story = job.run.events;
}

/** The page is back, but the models ran out before the agent could use it. It gets its turn now, and what is already there is kept unless the result is better. */
async function deepen(job, say) {
  const { id, at, repo, guest, sendPr } = job,
    next = { id, at, repo, guest, sendPr };
  await steps.rescue(next, say);
  delete job.deepen;
  if (next.waitUntil) {
    job.waitUntil = next.waitUntil;
    return;
  }
  job.story = job.run.events;
  job.attempts = next.attempts;
  job.reason = next.reason;
  if (next.status !== 'beyond') Object.assign(job, next, { run: job.run, story: job.story });
}

export function addRescue(job) {
  save(job);
  queue.push({ job, kind: 'rescue' });
  pump();
}
/** A minute's work goes ahead of ten. */
export function addReplay(job) {
  const at = queue.findIndex((q) => q.kind === 'rescue');
  queue.splice(at < 0 ? queue.length : at, 0, { job, kind: 'replay' });
  pump();
}

/** Work that a restart cut short starts over, oldest first. A job that keeps getting cut short is dropped. */
export function resume() {
  const cut = [...jobs.values()]
    .filter((j) => ['queued', 'running'].includes(j.status) || j.deepen)
    .sort((a, b) => a.at.localeCompare(b.at));
  for (const job of cut) {
    if (job.status === 'running') job.restarts = (job.restarts || 0) + 1;
    if (job.restarts > MAX_RESTARTS) {
      job.status = 'beyond';
      job.reason = 'Interrupted by restarts';
      save(job);
      continue;
    }
    if (!job.deepen) {
      job.attempts = 0;
      job.status = 'queued';
    }
    save(job);
    queue.push({ job, kind: 'rescue' });
  }
  setImmediate(pump);
  setInterval(pump, 60_000).unref();
}
