// The web page and its API.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { timingSafeEqual, createHash } from 'node:crypto';
import { config } from './config.js';
import { jobs, known } from './store.js';
import { parseRepo, lookup } from './github.js';
import { limited, newJob, refused } from './limits.js';
import { person, planAll, planFor, tonight } from './night.js';
import { sendPull, resumePulls } from './pulls.js';
import * as line from './queue.js';

export { agreed } from './pulls.js';

const pub = new URL('../public/', import.meta.url).pathname;
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2',
};
const CSP = "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'";

const digest = (v) => createHash('sha256').update(String(v)).digest();
const allowed = (code) => !!config.accessCode && timingSafeEqual(digest(code || ''), digest(config.accessCode));

/** What the lists need to know about a project. */
const card = (j) => ({
  id: j.id,
  repo: j.repo,
  status: j.status,
  reason: j.reason,
  codeDate: j.codeDate,
  attempts: j.attempts,
  waitUntil: j.waitUntil,
  night: j.night,
  asIs: j.asIs,
  at: j.at,
  doneAt: j.doneAt,
  check: j.check && { name: j.check.name },
  proof: j.proof && { seconds: j.proof.seconds, grade: j.proof.grade, at: j.proof.at },
  control: j.control && { why: j.control.why },
  live: line.isLive(j),
  liveUrl: line.liveUrl(j),
});
/** What its own page needs. */
const full = (j) => ({
  ...card(j),
  found: j.found,
  control: j.control,
  recipe: j.recipe,
  check: j.check,
  proof: j.proof,
  model: j.model,
  story: j.story,
  stretch: j.stretch,
  pr: j.pr,
  sendPr: j.sendPr,
  run: j.run,
  place: line.placeOf(j),
  canPr: !!config.githubGateway,
});

function send(res, code, body, type = 'application/json') {
  const raw = Buffer.from(type === 'application/json' ? JSON.stringify(body) : body);
  const picture = /^(image\/(png|jpeg)|font)/.test(type);
  const zip = raw.length > 1000 && !picture && /\bgzip\b/.test(res.req.headers['accept-encoding'] || '');
  res.writeHead(code, {
    'content-type': type,
    ...(zip && { 'content-encoding': 'gzip' }),
    vary: 'accept-encoding',
    'cache-control': picture ? 'public, max-age=604800' : 'no-store',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
    'content-security-policy': CSP,
  });
  res.end(zip ? gzipSync(raw) : raw);
}

const readBody = (req) =>
  new Promise((ok, no) => {
    let text = '';
    req.on('data', (d) => {
      text += d;
      if (text.length > 10_000) {
        no(new Error('too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        ok(JSON.parse(text || '{}'));
      } catch {
        no(new Error('bad JSON'));
      }
    });
  });

const state = () => ({
  now: Date.now(),
  running: line.running(),
  waiting: line.ahead(),
  canPr: !!config.githubGateway,
  jobs: [...jobs.values()].sort((a, b) => b.at.localeCompare(a.at)).map(card),
});

async function submit(req, res, ip) {
  if (limited(ip, 12, 60_000)) return send(res, 429, { error: 'Too many tries. Wait a minute.' });
  const b = await readBody(req),
    owner = allowed(b.code);
  if (b.code && !owner) return send(res, 403, { error: "That access code didn't work." });
  if (b.pr === true && !owner) return send(res, 403, { error: 'Sending a pull request needs the access code.' });

  let repo, twin;
  try {
    const name = parseRepo(b.repo);
    twin = !owner && known(name);
    if (!twin) repo = await lookup(name);
  } catch (e) {
    return send(res, 400, { error: e.message });
  }
  twin ||= !owner && known(repo.full); // it may have been renamed
  if (twin) return send(res, 200, { id: twin.id, known: true });

  const crowded = owner ? line.length() >= 30 : line.ahead() >= 4 || line.length() >= 20;
  if (crowded) return send(res, 429, { error: 'The queue is full. Try again in a few minutes.' });
  const no = !owner && refused(repo, ip);
  if (no) return send(res, 429, { error: no });

  const job = newJob(repo, { ...(!owner && { guest: true }), ...(b.pr === true && config.githubGateway && { sendPr: true }) });
  line.addRescue(job);
  return send(res, 202, { id: job.id });
}

function replay(res, job, ip) {
  if (!['revived', 'partial'].includes(job.status))
    return send(res, 409, { error: 'Only projects that came back can be replayed' });
  if (line.isBusy(job)) return send(res, 202, { id: job.id });
  if (limited(ip + ':r', 20, 600_000) || line.ahead() >= 4)
    return send(res, 429, { error: 'The machines are busy. Try again in a few minutes.' });
  line.addReplay(job);
  return send(res, 202, { id: job.id });
}

async function pull(req, res, job, ip) {
  const b = await readBody(req);
  if (limited(ip, 12, 60_000) || !allowed(b.code))
    return send(res, 403, { error: 'Opening a pull request needs the access code' });
  if (job.status !== 'revived') return send(res, 409, { error: 'Nothing proven to send yet' });
  if (!config.githubGateway) return send(res, 409, { error: 'GitHub is not connected yet' });
  const no = sendPull(job);
  return no ? send(res, 429, { error: no }) : send(res, 202, { pr: job.pr });
}

/** An address for sharing one project. Sites that show a preview read the tags; people are taken to the project itself. */
function shareCard(res, job) {
  const safe = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const name = safe(job.repo.full.split('/')[1]),
    year = safe((job.codeDate || '').slice(0, 4)),
    back = job.status === 'revived';
  const title = back ? `${name}${year && `, from ${year},`} runs again` : `${name} on Second Wind`;
  const about = back
    ? `Rebuilt from a blank machine in ${Number(job.proof.seconds)} seconds and used in a real browser. The untouched copy fails the same test.`
    : 'An agent that brings old web projects back to life.';
  const image = back ? `${config.pageUrl}/shots/${job.id}-alive.jpg` : `${config.pageUrl}/og.jpg`;
  return send(
    res,
    200,
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
<meta name="description" content="${about}"><meta property="og:title" content="${title}"><meta property="og:description" content="${about}">
<meta property="og:image" content="${safe(image)}"><meta name="twitter:card" content="summary_large_image">
<meta http-equiv="refresh" content="0;url=/#${job.id}"></head><body><a href="/#${job.id}">${title}</a></body></html>`,
    TYPES['.html'],
  );
}

function shot(res, name) {
  // Older rescues saved PNG.
  const file = ['.jpg', '.png'].map((x) => path.join(config.dataDir, 'shots', name + x)).find((f) => fs.existsSync(f));
  return file ? send(res, 200, fs.readFileSync(file), TYPES[path.extname(file)]) : send(res, 404, { error: 'No picture' });
}

function page(res, p) {
  const file = path.normalize(path.join(pub, p === '/' ? 'index.html' : p));
  if (!file.startsWith(pub) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return send(res, 404, { error: 'Not found' });
  return send(res, 200, fs.readFileSync(file), TYPES[path.extname(file)] || 'application/octet-stream');
}

async function route(req, res) {
  const p = new URL(req.url, 'http://x').pathname,
    ip = req.headers['fly-client-ip'] || req.socket.remoteAddress,
    post = req.method === 'POST';
  let m;
  if (p === '/api/state') return send(res, 200, state());
  if (post && p === '/api/jobs') return submit(req, res, ip);

  if ((m = /^\/api\/people\/([A-Za-z0-9-]{1,39})(\/all)?$/.exec(p))) {
    if (m[2] && !post) return send(res, 404, { error: 'Not found' });
    const found = await person(m[1], ip);
    if (m[2]) await planAll(m[1], ip);
    return send(res, 200, { ...found, plan: planFor(m[1]) });
  }

  if ((m = /^\/api\/jobs\/([a-f0-9]{10})(\/[a-z.]+)?$/.exec(p))) {
    const job = jobs.get(m[1]);
    if (!job) return send(res, 404, { error: 'No such project' });
    if (!m[2]) return send(res, 200, full(job));
    if (m[2] === '/recover.sh' && job.script) return send(res, 200, job.script, 'text/plain; charset=utf-8');
    if (post && m[2] === '/replay') return replay(res, job, ip);
    if (post && m[2] === '/pr') return pull(req, res, job, ip);
    return send(res, 404, { error: 'Not found' });
  }

  if ((m = /^\/p\/([a-f0-9]{10})$/.exec(p)) && jobs.has(m[1])) return shareCard(res, jobs.get(m[1]));
  if ((m = /^\/shots\/([a-f0-9]{10}-(?:found|alive))\.jpg$/.exec(p))) return shot(res, m[1]);
  return page(res, p);
}

export const server = http.createServer(async (req, res) => {
  try {
    line.pump(); // the clock stops while this Sprite sleeps, so a visit also gets things going
    await route(req, res);
  } catch (e) {
    if (!res.headersSent) send(res, 400, { error: e.message });
  }
});

const night = () => tonight().catch((e) => console.error('night', e));
line.resume();
resumePulls();
night();
setInterval(night, 60_000).unref();
if (process.argv[1] === new URL(import.meta.url).pathname)
  server.listen(config.port, '0.0.0.0', () => console.log(`Second Wind on ${config.port}`));
