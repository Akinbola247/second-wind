import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { randomBytes, timingSafeEqual, createHash } from 'node:crypto';
import { config } from './config.js';
import { parseRepo, lookup, openPr } from './github.js';
import { findProjects } from './finder.js';
import { rescue, prove } from './pipeline.js';
import { NoAllowance } from './model.js';

const jobsDir = path.join(config.dataDir, 'jobs'), pub = new URL('../public/', import.meta.url).pathname;
fs.mkdirSync(jobsDir, { recursive: true }); fs.mkdirSync(path.join(config.dataDir, 'shots'), { recursive: true });

const jobs = new Map();
for (const f of fs.readdirSync(jobsDir)) {
  try { const j = JSON.parse(fs.readFileSync(path.join(jobsDir, f), 'utf8')); jobs.set(j.id, j); } catch { /* skip a damaged file */ }
}
const save = (j) => { const f = path.join(jobsDir, `${j.id}.json`); fs.writeFileSync(f + '.tmp', JSON.stringify(j)); fs.renameSync(f + '.tmp', f); };

const queue = []; let current = null; let live = null;
const liveFile = path.join(config.dataDir, 'live');
try { live = fs.readFileSync(liveFile, 'utf8') || null; } catch { /* nothing live yet */ }
const setLive = (id) => { live = id; fs.writeFileSync(liveFile, id || ''); };

const asleep = (q) => q.kind === 'rescue' && q.job.waitUntil > Date.now(), ahead = () => queue.filter((q) => !asleep(q)).length;
async function pump() {
  // Rescues wait while the free models have no allowance left. Replays need no AI, so they go ahead.
  const next = queue.findIndex((q) => !asleep(q));
  if (current || next < 0) return;
  [current] = queue.splice(next, 1); delete current.job.waitUntil;
  const { job, kind } = current, run = { kind, id: randomBytes(4).toString('hex'), events: [], startedAt: Date.now() };
  job.run = run; setLive(null);
  const say = (k, text, extra = {}) => { run.events.push({ t: Date.now() - run.startedAt, k, text, ...extra }); if (run.events.length % 4 === 0) save(job); };
  try {
    if (kind === 'rescue') { job.status = 'running'; await rescue(job, say); job.story = run.events; } else await prove(job, say);
    if (job.status === 'revived' && run.events.at(-1)?.ok) setLive(job.id);
    if (kind === 'rescue') agreed(job);
  } catch (e) {
    console.error(job.id, e);
    if (e instanceof NoAllowance) {
      Object.assign(job, { status: 'queued', waitUntil: e.until, attempts: 0 }); delete job.run; delete job.found;
      for (const q of queue) if (q.kind === 'rescue') { q.job.waitUntil = e.until; save(q.job); }
      queue.unshift({ job, kind: 'rescue' }); save(job); current = null; setTimeout(pump, e.until - Date.now() + 1000).unref(); return pump();
    }
    if (kind === 'rescue') { job.status = 'beyond'; job.reason = e.message; }
    say('done', `Stopped: ${e.message}`, { phase: 'done', ok: false });
  }
  run.finished = true; save(job); current = null; pump();
}

// Work that a restart cut short starts over, oldest first. A job that keeps getting cut short is dropped.
for (const job of [...jobs.values()].filter((j) => ['queued', 'running'].includes(j.status)).sort((a, b) => a.at.localeCompare(b.at))) {
  if (job.status === 'running') job.restarts = (job.restarts || 0) + 1; job.attempts = 0;
  if (job.restarts > 5) { job.status = 'beyond'; job.reason = 'Interrupted by restarts'; } else { job.status = 'queued'; queue.push({ job, kind: 'rescue' }); }
  save(job);
}
setImmediate(pump); setInterval(pump, 60_000).unref();

// Starts one, and returns the reason if it may not. One per project, whichever rescue it came from.
function sendPull(j) {
  if (j.pr && j.pr.state !== 'failed') return '';
  const twin = [...jobs.values()].find((x) => x !== j && x.pr?.kind === 'pull' && x.repo.full === j.repo.full);
  if (twin) { j.pr = { ...twin.pr, again: true }; save(j); return ''; }
  if ([...jobs.values()].filter((x) => x.pr?.at > Date.now() - 86_400_000).length >= config.maxPrs) { const error = `That is ${config.maxPrs} pull requests in a day, which is the limit. Try again tomorrow.`; j.pr = { state: 'failed', error }; save(j); return error; }
  offer(j); return '';
}
// Asked for when the project was submitted. A page that only opens is too little to bother an owner with, so that waits for a person.
export const agreed = (j) => !!j.sendPr && j.status === 'revived' && j.proof.grade !== 'opens' && !sendPull(j);
// Forking can take GitHub minutes, so this runs on its own and the page asks how it is going.
async function offer(j) {
  j.pr = { state: 'working', step: 'Starting', at: Date.now() }; save(j);
  try { const r = await openPr(j, j.script, { say: (step) => { j.pr.step = step; save(j); } }); j.pr = { state: 'done', at: j.pr.at, ...r }; } catch (e) { console.error('pr', j.id, e.message); j.pr = { state: 'failed', error: e.message }; }
  save(j);
}
for (const j of jobs.values()) if (j.pr?.state === 'working') offer(j); // cut short by a restart; every step checks what is already there

const same = (a, b) => timingSafeEqual(createHash('sha256').update(String(a)).digest(), createHash('sha256').update(String(b)).digest());
const allowed = (code) => !!config.accessCode && same(code || '', config.accessCode);
const hits = new Map();
const limited = (ip, max, ms) => { const now = Date.now(), h = (hits.get(ip) || []).filter((t) => now - t < ms); if (h.length >= max) return true; h.push(now); if (hits.size > 5000) hits.clear(); hits.set(ip, h); return false; }; // a refused try is not counted, so waiting always helps

// Anyone may start a rescue. The limits keep a visitor from filling the machine or using up the free models for everyone else.
const OLD = 180 * 86_400_000;
const known = (full) => { const l = [...jobs.values()].filter((j) => j.repo.full.toLowerCase() === full.toLowerCase()); return l.find((j) => j.status === 'revived') || l.find((j) => ['queued', 'running'].includes(j.status)); };
function refused(repo, ip) {
  if (!(Date.now() - Date.parse(repo.born) > OLD)) return 'That repo is less than six months old. Second Wind is for projects that time has broken.';
  if ([...jobs.values()].filter((j) => j.guest && Date.parse(j.at) > Date.now() - 86_400_000).length >= config.openRescues) return 'All of today\'s open rescues are taken. Try again tomorrow, or use an access code.';
  if (limited(`${ip}:new`, config.eachRescues, 86_400_000)) return `You have started ${config.eachRescues} rescues today, which is the most without an access code. Try again tomorrow.`;
  return '';
}

// One person's old projects. A search takes dozens of GitHub requests, so an answer is kept for an hour.
const people = new Map();
function person(login, ip) {
  const key = login.toLowerCase(), had = people.get(key); if (had?.until > Date.now()) return had.answer;
  if (limited(`${ip}:who`, 10, 600_000) || limited('who', 60, 3_600_000)) return Promise.reject(new Error('Too many searches just now. Try again in a few minutes, or paste one repo.'));
  const answer = findProjects(login); if (people.size > 500) people.clear(); people.set(key, { answer, until: Date.now() + 3_600_000 });
  answer.catch(() => people.delete(key)); return answer;
}

const card = (j) => ({ id: j.id, repo: j.repo, status: j.status, reason: j.reason, codeDate: j.codeDate, attempts: j.attempts, waitUntil: j.waitUntil, check: j.check && { name: j.check.name }, proof: j.proof && { seconds: j.proof.seconds, grade: j.proof.grade, at: j.proof.at }, control: j.control && { why: j.control.why }, live: live === j.id, liveUrl: live === j.id ? config.liveUrl : null, at: j.at });
const full = (j) => ({ ...card(j), found: j.found, control: j.control, recipe: j.recipe, check: j.check, proof: j.proof, model: j.model, story: j.story, stretch: j.stretch, pr: j.pr, sendPr: j.sendPr, run: j.run, canPr: !!config.githubGateway });

const send = (res, code, body, type = 'application/json') => {
  const raw = Buffer.from(type === 'application/json' ? JSON.stringify(body) : body), zip = raw.length > 1000 && !/^(image\/(png|jpeg)|font)/.test(type) && /\bgzip\b/.test(res.req.headers['accept-encoding'] || '');
  res.writeHead(code, { 'content-type': type, ...(zip && { 'content-encoding': 'gzip' }), vary: 'accept-encoding', 'cache-control': /^(font|image\/(png|jpeg))/.test(type) ? 'public, max-age=604800' : 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'content-security-policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'" });
  res.end(zip ? gzipSync(raw) : raw);
};
const readBody = (req) => new Promise((ok, no) => { let b = ''; req.on('data', (d) => { b += d; if (b.length > 10_000) { no(new Error('too large')); req.destroy(); } }); req.on('end', () => { try { ok(JSON.parse(b || '{}')); } catch { no(new Error('bad JSON')); } }); });
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };

export const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x'), p = url.pathname, ip = req.headers['fly-client-ip'] || req.socket.remoteAddress;
  try {
    let m;
    if (!current && queue.length) pump(); // the clock stops while this Sprite sleeps, so a visit also gets things going
    if (p === '/api/state') return send(res, 200, { now: Date.now(), busy: current && { id: current.job.id, repo: current.job.repo.full, kind: current.kind }, canPr: !!config.githubGateway, waiting: ahead(), live, jobs: [...jobs.values()].sort((a, b) => b.at.localeCompare(a.at)).map(card) });
    if ((m = /^\/api\/people\/([A-Za-z0-9-]{1,39})$/.exec(p))) return send(res, 200, await person(m[1], ip));
    if (req.method === 'POST' && p === '/api/jobs') {
      if (limited(ip, 12, 60_000)) return send(res, 429, { error: 'Too many tries. Wait a minute.' });
      const b = await readBody(req);
      const owner = allowed(b.code);
      if (b.code && !owner) return send(res, 403, { error: 'That access code didn\'t work.' });
      if (b.pr === true && !owner) return send(res, 403, { error: 'Sending a pull request needs the access code.' });
      let repo, twin; try { const full = parseRepo(b.repo); twin = !owner && known(full); if (!twin) repo = await lookup(full); } catch (e) { return send(res, 400, { error: e.message }); }
      twin ||= !owner && known(repo.full); // it may have been renamed
      if (twin) return send(res, 200, { id: twin.id, known: true });
      if (owner ? queue.length >= 20 : ahead() >= 3 || queue.length >= 8) return send(res, 429, { error: 'The queue is full. Try again in a few minutes.' });
      const no = !owner && refused(repo, ip); if (no) return send(res, 429, { error: no });
      const job = { id: randomBytes(5).toString('hex'), at: new Date().toISOString(), repo, status: 'queued', ...(!owner && { guest: true }), ...(b.pr === true && config.githubGateway && { sendPr: true }) };
      jobs.set(job.id, job); save(job); queue.push({ job, kind: 'rescue' }); pump();
      return send(res, 202, { id: job.id });
    }
    if ((m = /^\/api\/jobs\/([a-f0-9]{10})(\/[a-z.]+)?$/.exec(p))) {
      const j = jobs.get(m[1]);
      if (!j) return send(res, 404, { error: 'No such project' });
      if (!m[2]) return send(res, 200, full(j));
      if (m[2] === '/recover.sh' && j.script) return send(res, 200, j.script, 'text/plain; charset=utf-8');
      if (req.method === 'POST' && m[2] === '/replay') {
        if (j.status !== 'revived') return send(res, 409, { error: 'Only revived projects can be replayed' });
        if (current?.job === j || queue.some((q) => q.job === j)) return send(res, 202, { id: j.id });
        if (limited(ip + ':r', 20, 600_000) || ahead() >= 3) return send(res, 429, { error: 'The machine is busy. Try again in a few minutes.' });
        const at = queue.findIndex((q) => q.kind === 'rescue'); queue.splice(at < 0 ? queue.length : at, 0, { job: j, kind: 'replay' }); pump(); // a minute's work goes ahead of ten
        return send(res, 202, { id: j.id });
      }
      if (req.method === 'POST' && m[2] === '/pr') {
        const b = await readBody(req);
        if (limited(ip, 12, 60_000) || !allowed(b.code)) return send(res, 403, { error: 'Opening a pull request needs the access code' });
        if (j.status !== 'revived') return send(res, 409, { error: 'Nothing proven to send yet' });
        if (!config.githubGateway) return send(res, 409, { error: 'GitHub is not connected yet' });
        const no = sendPull(j);
        return no ? send(res, 429, { error: no }) : send(res, 202, { pr: j.pr });
      }
      return send(res, 404, { error: 'Not found' });
    }
    if ((m = /^\/shots\/([a-f0-9]{10}-(?:found|alive))\.jpg$/.exec(p))) {
      const f = ['.jpg', '.png'].map((x) => path.join(config.dataDir, 'shots', m[1] + x)).find((x) => fs.existsSync(x)); // older rescues saved PNG
      return f ? send(res, 200, fs.readFileSync(f), TYPES[path.extname(f)]) : send(res, 404, { error: 'No picture' });
    }
    const f = path.normalize(path.join(pub, p === '/' ? 'index.html' : p));
    if (f.startsWith(pub) && fs.existsSync(f) && fs.statSync(f).isFile()) return send(res, 200, fs.readFileSync(f), TYPES[path.extname(f)] || 'application/octet-stream');
    return send(res, 404, { error: 'Not found' });
  } catch (e) { if (!res.headersSent) send(res, 400, { error: e.message }); }
});
if (process.argv[1] === new URL(import.meta.url).pathname) server.listen(config.port, '0.0.0.0', () => console.log(`Second Wind on ${config.port}`));
