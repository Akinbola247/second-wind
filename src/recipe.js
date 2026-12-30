// A recipe is data. recover.sh is rendered from it, so what is proven is exactly what you download.
import { serviceLines, SERVICES } from './services.js';
import { PYTHONS, pythonRuntime, pythonPackages, pythonUntouched } from './python.js';
import { PHPS, phpRuntime, phpPackages, phpUntouched, routerLines } from './php.js';
import { RUBIES, rubyRuntime, rubyPackages, rubyUntouched } from './ruby.js';
export { MONGO, serviceLines } from './services.js';

export const NODE_BY_DATE = [ // [first day this line was current, last release of the line]
  ['2011-01-01', '0.10.48'], ['2015-02-06', '0.12.18'], ['2015-09-08', '4.9.1'], ['2016-04-26', '6.17.1'],
  ['2017-05-30', '8.17.0'], ['2018-04-24', '10.24.1'], ['2019-04-23', '12.22.12'], ['2020-04-21', '14.21.3'],
  ['2021-04-20', '16.20.2'], ['2022-04-19', '18.20.8'], ['2023-04-18', '20.19.0'], ['2024-04-24', '22.24.0'], ['2025-05-06', '24.24.0'],
];
export const NODES = NODE_BY_DATE.map((x) => x[1]);
const major = (v) => (v.startsWith('0.') ? 0 : Number(v.split('.')[0]));

export function nodeFor(date, engines) {
  const m = /(\d+)(?:\.(\d+))?/.exec(engines || '');
  const exact = m && !/[>]/.test(engines) &&
    NODES.find((v) => (m[1] === '0' ? v.startsWith(`0.${m[2]}.`) : v.startsWith(`${m[1]}.`)));
  if (exact) return exact;
  // An odd line, such as 5 or 7, was short-lived. The next even one runs its code and got years of fixes.
  const next = m && m[1] !== '0' && !/[>]/.test(engines) && NODES.find((v) => major(v) > Number(m[1]) && major(v) <= Math.max(4, Number(m[1]) + 1));
  if (next) return next;
  const below = Number(/<\s*v?(\d+)/.exec(engines || '')?.[1] || Infinity);
  let pick = NODES[0];
  for (const [from, v] of NODE_BY_DATE) if (date >= from && major(v) < Math.max(1, below)) pick = v;
  return pick;
}

const str = (v) => typeof v === 'string' && v.trim().length > 0;
const list = (v, what, re, hint) => { const l = (Array.isArray(v) ? v : v ? [v] : []).filter(str).map((x) => x.trim()); const bad = l.find((x) => !re.test(x)); if (bad) throw new Error(`${what}: "${bad.slice(0, 60)}" is not ${hint}`); return [...new Set(l)]; };
const DIR = /^(?!\/)(?!.*\.\.)[\w./@-]+$/, NPM = /^[@\w./~^:<>=*#-]+$/;
/** Work anyone would do to set the project up: load its schema, seed it, build it, copy its sample config. The untouched copy gets it too, or the comparison would be unfair. */
const SETUP = /\b(psql|mariadb|mysql|mysqldump|mongoimport|mongorestore|migrate|migrations?|seeds?|db:\w+|sync(db)?)\b|\bcp\s+(-\w+\s+)*\S*(example|sample|dist|default|template)|\bnpm run [\w:.-]*(build|compile|bundle|migrate|seed)|\bnode\s+\S*(database|schema|setup|init|install|migrat|seed|fixture|create|populate)\S*/i;

/** Returns a clean recipe or throws with a message the agent can act on. */
export function normalise(input) {
  const r = { ...input };
  if (r.python != null && !PYTHONS.includes(String(r.python))) throw new Error(`python must be one of ${PYTHONS.join(', ')}`);
  r.python = r.python ? String(r.python) : null; r.node = r.node || null;
  if (r.ruby != null && !RUBIES.includes(String(r.ruby))) throw new Error(`ruby must be one of ${RUBIES.join(', ')}`);
  r.ruby = r.ruby ? String(r.ruby) : null; if (r.php != null && !PHPS.includes(String(r.php))) throw new Error(`php must be one of ${PHPS.join(', ')}`);
  r.php = r.php ? String(r.php) : null; r.composer = !!r.composer; if ([r.ruby, r.python, r.php].filter(Boolean).length > 1) throw new Error('one of ruby, python and php, not two');
  r.swaps = (Array.isArray(r.swaps) ? r.swaps : []).filter((x) => Array.isArray(x) && x.length === 3 && x.every((v) => /^[\w.-]+$/.test(v)));
  if ((r.node || !(r.python || r.ruby || r.php)) && !NODES.includes(r.node)) throw new Error(`node must be one of ${NODES.join(', ')}`);
  if (r.before != null && !/^\d{4}-\d{2}-\d{2}$/.test(r.before)) throw new Error('before must be YYYY-MM-DD or null');
  if (!str(r.start) || /[\n]/.test(r.start)) throw new Error('start must be a single command, such as "node app.js"');
  r.port = Number(r.port);
  if (!Number.isInteger(r.port) || r.port < 1024 || r.port > 65535) throw new Error('port must be the number the app listens on, 1024-65535');
  r.add = (r.add || []).filter(str);
  if (r.add.some((a) => !NPM.test(a))) throw new Error('add must be plain npm specs, such as "underscore@1.5.2"');
  r.services = [...new Set((r.services || []).filter(str))];
  for (const s of r.services) if (!SERVICES.includes(s)) throw new Error(`unknown service ${s}; use one of ${SERVICES.join(', ')}`);
  r.databases = list(r.databases, 'databases', /^\w[\w-]{0,60}$/, 'a plain database name');
  r.users = list(r.users, 'users', /^\w[\w-]{0,60}$/, 'a plain user name');
  r.hosts = list(r.hosts, 'hosts', /^(?!localhost$)[a-z][a-z0-9_-]{0,40}$/i, 'a plain host name, such as "db"');
  r.native = list(r.native, 'native', NPM, 'an npm package name');
  r.installs = list(r.installs, 'installs', DIR, 'a folder inside the project').filter((d) => d !== '.');
  r.requirements = list(r.requirements, 'requirements', DIR, 'a file inside the project'); r.project = !!r.project; r.home = !!r.home;
  r.drop = list(r.drop, 'drop', NPM, 'a package name');
  r.manager = ['yarn', 'pnpm'].includes(r.manager) ? r.manager : 'npm';
  r.fixes = (r.fixes || []).map((f) => (str(f) ? { why: 'fix', sh: f } : f));
  if (r.fixes.some((f) => !f || !str(f.sh))) throw new Error('each fix needs {why, sh}');
  r.fixes = r.fixes.map((f) => (f.setup || SETUP.test(f.sh) ? { ...f, setup: true } : f));
  const env = (e) => Object.fromEntries(Object.entries(e || {}).filter(([k]) => /^[A-Z_][A-Z0-9_]*$/i.test(k)).map(([k, v]) => [k, String(v)]));
  r.env = env(r.env);
  r.dropDev = r.dropDev !== false;
  r.bower = !!r.bower; r.bare = !!r.bare;
  r.dir = str(r.dir) && /^[\w./-]+$/.test(r.dir) && !r.dir.includes('..') ? r.dir : '.';
  r.also = (Array.isArray(r.also) ? r.also : []).map((a) => (str(a) ? { start: a } : a)).filter((a) => a && str(a.start)).slice(0, 3)
    .map((a) => { if (/\n/.test(a.start)) throw new Error('also: each start must be a single command'); return { start: a.start, dir: str(a.dir) && DIR.test(a.dir) ? a.dir : r.dir, env: env(a.env) }; });
  // Several ports, one address: a small front door sends each request to the right one.
  r.front = (Array.isArray(r.front) ? r.front : []).filter(Boolean).slice(0, 5).map((f) => { if (f.dir != null) { if (!DIR.test(f.dir) || !/^\/[\w./-]*$/.test(f.path || '')) throw new Error('front: an entry that serves files needs {"path":"/prefix","dir":"folder inside the project"}'); return { path: f.path, dir: f.dir }; } const p = Number(f.port); if (!(f.path === 'ws' || /^\/[\w./-]*$/.test(f.path || '')) || !Number.isInteger(p) || p < 1024 || p > 65535 || p === FRONT) throw new Error('front: each entry needs {"path":"/prefix" or "ws","port":number}, or {"path":"/prefix","dir":"folder"} to serve files'); return { path: f.path, port: p }; });
  return r;
}
export const FRONT = 8088;
/** The port a browser should be sent to. */
export const doorOf = (recipe) => (recipe.front?.length || recipe.home ? FRONT : Number(recipe.port));

const q = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;
const oneLine = (s) => String(s || '').replace(/[\r\n]+/g, ' ').slice(0, 160);
const inApp = (d) => (d === '.' ? '"$ROOT/app"' : `"$ROOT/app"/${q(d)}`);
const startLine = (start) => (/[;&|<>$`*]|^\w+=/.test(start) ? `exec bash -c ${q(start)}` : `exec ${start}`);
const hostLines = (hosts) => (hosts.length ? ['', `echo "-- names from its docker setup: ${hosts.join(', ')}"`, `for h in ${hosts.join(' ')}; do grep -qw "$h" /etc/hosts || echo "127.0.0.1 $h" | sudo tee -a /etc/hosts >/dev/null; done`] : []);
/** services.sh starts the databases. The build uses it to load schemas, and run.sh uses it at every start. */
const serviceFile = (svc) => (svc.run.length ? ['printf \'#!/usr/bin/env bash\\nROOT=%q\\n\' "$ROOT" > "$ROOT/services.sh"', 'cat >> "$ROOT/services.sh" <<\'SERVICES\'', ...svc.run, 'SERVICES'] : []);
const DB_ENV = 'export PGHOST=127.0.0.1 PGUSER=postgres MYSQL_HOST=127.0.0.1 MYSQL_UNIX_PORT=/tmp/mysql.sock USER="${USER:-$(id -un)}"';

function installLines(r, dir) {
  const L = [], extra = dir === r.dir ? r.add : [];
  if (r.manager === 'npm') {
    if (r.bare && dir === r.dir) L.push('[ -f package.json ] || npm init -y >/dev/null');
    if (r.dropDev) L.push('npm pkg delete devDependencies');
    if (r.drop.length) L.push(`node -e ${q(`const f='package.json',p=JSON.parse(fs.readFileSync(f));for(const k of ${JSON.stringify(r.drop)})for(const d of ['dependencies','devDependencies','optionalDependencies'])if(p[d])delete p[d][k];fs.writeFileSync(f,JSON.stringify(p,null,2))`)}`);
    L.push(`npm install --no-audit --no-fund --ignore-scripts --legacy-peer-deps${r.before ? ` --before=${r.before}` : ''}${extra.length ? ' ' + extra.map(q).join(' ') : ''}`);
  } else {
    const run = r.manager === 'yarn' ? 'npx -y yarn@1.22.22 install --frozen-lockfile --ignore-scripts --ignore-engines --non-interactive --network-timeout 60000' : `npx -y pnpm@${major(r.node) < 16 ? '6.35.1' : '8.15.9'} install --frozen-lockfile --ignore-scripts`;
    L.push(run + (r.dropDev ? (r.manager === 'yarn' ? ' --production' : ' --prod') : ''));
    if (extra.length) L.push(r.manager === 'yarn' ? `npx -y yarn@1.22.22 add -W --ignore-scripts --ignore-engines --non-interactive ${extra.map(q).join(' ')}` : `npx -y pnpm@8.15.9 add --ignore-scripts ${extra.map(q).join(' ')}`);
  }
  return L;
}

