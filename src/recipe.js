// A recipe is data. recover.sh is rendered from it, so what is proven is exactly what you download.
import { serviceLines, SERVICES } from './services.js';
import { PYTHONS, pythonRuntime, pythonPackages, pythonUntouched } from './python.js';
import { PHPS, phpRuntime, phpPackages, phpUntouched, routerLines } from './php.js';
import { RUBIES, rubyRuntime, rubyPackages, rubyUntouched } from './ruby.js';
export { MONGO, serviceLines } from './services.js';

export const NODE_BY_DATE = [
  // [first day this line was current, last release of the line]
  ['2011-01-01', '0.10.48'],
  ['2015-02-06', '0.12.18'],
  ['2015-09-08', '4.9.1'],
  ['2016-04-26', '6.17.1'],
  ['2017-05-30', '8.17.0'],
  ['2018-04-24', '10.24.1'],
  ['2019-04-23', '12.22.12'],
  ['2020-04-21', '14.21.3'],
  ['2021-04-20', '16.20.2'],
  ['2022-04-19', '18.20.8'],
  ['2023-04-18', '20.19.0'],
  ['2024-04-24', '22.24.0'],
  ['2025-05-06', '24.24.0'],
];
export const NODES = NODE_BY_DATE.map((x) => x[1]);
const major = (v) => (v.startsWith('0.') ? 0 : Number(v.split('.')[0]));

export function nodeFor(date, engines) {
  const m = /(\d+)(?:\.(\d+))?/.exec(engines || '');
  const exact =
    m && !/[>]/.test(engines) && NODES.find((v) => (m[1] === '0' ? v.startsWith(`0.${m[2]}.`) : v.startsWith(`${m[1]}.`)));
  if (exact) return exact;
  // An odd line, such as 5 or 7, was short-lived. The next even one runs its code and got years of fixes.
  const next =
    m &&
    m[1] !== '0' &&
    !/[>]/.test(engines) &&
    NODES.find((v) => major(v) > Number(m[1]) && major(v) <= Math.max(4, Number(m[1]) + 1));
  if (next) return next;
  const below = Number(/<\s*v?(\d+)/.exec(engines || '')?.[1] || Infinity);
  let pick = NODES[0];
  for (const [from, v] of NODE_BY_DATE) if (date >= from && major(v) < Math.max(1, below)) pick = v;
  return pick;
}

const str = (v) => typeof v === 'string' && v.trim().length > 0;
const list = (v, what, re, hint) => {
  const l = (Array.isArray(v) ? v : v ? [v] : []).filter(str).map((x) => x.trim());
  const bad = l.find((x) => !re.test(x));
  if (bad) throw new Error(`${what}: "${bad.slice(0, 60)}" is not ${hint}`);
  return [...new Set(l)];
};
const DIR = /^(?!\/)(?!.*\.\.)[\w./@-]+$/,
  NPM = /^[@\w./~^:<>=*#-]+$/;
/** Work anyone would do to set the project up: load its schema, seed it, build it, copy its sample config. The untouched copy gets it too, or the comparison would be unfair. */
const SETUP =
  /\b(psql|mariadb|mysql|mysqldump|mongoimport|mongorestore|migrate|migrations?|seeds?|db:\w+|sync(db)?)\b|\bcp\s+(-\w+\s+)*\S*(example|sample|dist|default|template)|\bnpm run [\w:.-]*(build|compile|bundle|migrate|seed)|\bnode\s+\S*(database|schema|setup|init|install|migrat|seed|fixture|create|populate)\S*/i;

/** Returns a clean recipe or throws with a message the agent can act on. */
export function normalise(input) {
  const r = { ...input };
  if (r.python != null && !PYTHONS.includes(String(r.python))) throw new Error(`python must be one of ${PYTHONS.join(', ')}`);
  r.python = r.python ? String(r.python) : null;
  r.node = r.node || null;
  if (r.ruby != null && !RUBIES.includes(String(r.ruby))) throw new Error(`ruby must be one of ${RUBIES.join(', ')}`);
  r.ruby = r.ruby ? String(r.ruby) : null;
  if (r.php != null && !PHPS.includes(String(r.php))) throw new Error(`php must be one of ${PHPS.join(', ')}`);
  r.php = r.php ? String(r.php) : null;
  r.composer = !!r.composer;
  if ([r.ruby, r.python, r.php].filter(Boolean).length > 1) throw new Error('one of ruby, python and php, not two');
  r.swaps = (Array.isArray(r.swaps) ? r.swaps : []).filter(
    (x) => Array.isArray(x) && x.length === 3 && x.every((v) => /^[\w.-]+$/.test(v)),
  );
  if ((r.node || !(r.python || r.ruby || r.php)) && !NODES.includes(r.node))
    throw new Error(`node must be one of ${NODES.join(', ')}`);
  if (r.before != null && !/^\d{4}-\d{2}-\d{2}$/.test(r.before)) throw new Error('before must be YYYY-MM-DD or null');
  if (!str(r.start) || /[\n]/.test(r.start)) throw new Error('start must be a single command, such as "node app.js"');
  r.port = Number(r.port);
  if (!Number.isInteger(r.port) || r.port < 1024 || r.port > 65535)
    throw new Error('port must be the number the app listens on, 1024-65535');
  r.add = (r.add || []).filter(str);
  if (r.add.some((a) => !NPM.test(a))) throw new Error('add must be plain npm specs, such as "underscore@1.5.2"');
  r.services = [...new Set((r.services || []).filter(str))];
  for (const s of r.services)
    if (!SERVICES.includes(s)) throw new Error(`unknown service ${s}; use one of ${SERVICES.join(', ')}`);
  r.databases = list(r.databases, 'databases', /^\w[\w-]{0,60}$/, 'a plain database name');
  r.users = list(r.users, 'users', /^\w[\w-]{0,60}$/, 'a plain user name');
  r.hosts = list(r.hosts, 'hosts', /^(?!localhost$)[a-z][a-z0-9_-]{0,40}$/i, 'a plain host name, such as "db"');
  r.native = list(r.native, 'native', NPM, 'an npm package name');
  r.installs = list(r.installs, 'installs', DIR, 'a folder inside the project').filter((d) => d !== '.');
  r.requirements = list(r.requirements, 'requirements', DIR, 'a file inside the project');
  r.project = !!r.project;
  r.home = !!r.home;
  r.drop = list(r.drop, 'drop', NPM, 'a package name');
  r.manager = ['yarn', 'pnpm'].includes(r.manager) ? r.manager : 'npm';
  r.fixes = (r.fixes || []).map((f) => (str(f) ? { why: 'fix', sh: f } : f));
  if (r.fixes.some((f) => !f || !str(f.sh))) throw new Error('each fix needs {why, sh}');
  r.fixes = r.fixes.map((f) => (f.setup || SETUP.test(f.sh) ? { ...f, setup: true } : f));
  const env = (e) =>
    Object.fromEntries(
      Object.entries(e || {})
        .filter(([k]) => /^[A-Z_][A-Z0-9_]*$/i.test(k))
        .map(([k, v]) => [k, String(v)]),
    );
  r.env = env(r.env);
  r.dropDev = r.dropDev !== false;
  r.bower = !!r.bower;
  r.bare = !!r.bare;
  r.dir = str(r.dir) && /^[\w./-]+$/.test(r.dir) && !r.dir.includes('..') ? r.dir : '.';
  r.also = (Array.isArray(r.also) ? r.also : [])
    .map((a) => (str(a) ? { start: a } : a))
    .filter((a) => a && str(a.start))
    .slice(0, 3)
    .map((a) => {
      if (/\n/.test(a.start)) throw new Error('also: each start must be a single command');
      return { start: a.start, dir: str(a.dir) && DIR.test(a.dir) ? a.dir : r.dir, env: env(a.env) };
    });
  // Several ports, one address: a small front door sends each request to the right one.
  r.front = (Array.isArray(r.front) ? r.front : [])
    .filter(Boolean)
    .slice(0, 5)
    .map((f) => {
      if (f.dir != null) {
        if (!DIR.test(f.dir) || !/^\/[\w./-]*$/.test(f.path || ''))
          throw new Error('front: an entry that serves files needs {"path":"/prefix","dir":"folder inside the project"}');
        return { path: f.path, dir: f.dir };
      }
      const p = Number(f.port);
      if (!(f.path === 'ws' || /^\/[\w./-]*$/.test(f.path || '')) || !Number.isInteger(p) || p < 1024 || p > 65535 || p === FRONT)
        throw new Error(
          'front: each entry needs {"path":"/prefix" or "ws","port":number}, or {"path":"/prefix","dir":"folder"} to serve files',
        );
      return { path: f.path, port: p };
    });
  return r;
}
export const FRONT = 8088;
/** The port a browser should be sent to. */
export const doorOf = (recipe) => (recipe.front?.length || recipe.home ? FRONT : Number(recipe.port));

const q = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;
const oneLine = (s) =>
  String(s || '')
    .replace(/[\r\n]+/g, ' ')
    .slice(0, 160);
const inApp = (d) => (d === '.' ? '"$ROOT/app"' : `"$ROOT/app"/${q(d)}`);
const startLine = (start) => (/[;&|<>$`*]|^\w+=/.test(start) ? `exec bash -c ${q(start)}` : `exec ${start}`);
const hostLines = (hosts) =>
  hosts.length
    ? [
        '',
        `echo "-- names from its docker setup: ${hosts.join(', ')}"`,
        `for h in ${hosts.join(' ')}; do grep -qw "$h" /etc/hosts || echo "127.0.0.1 $h" | sudo tee -a /etc/hosts >/dev/null; done`,
      ]
    : [];
/** services.sh starts the databases. The build uses it to load schemas, and run.sh uses it at every start. */
const serviceFile = (svc) =>
  svc.run.length
    ? [
        'printf \'#!/usr/bin/env bash\\nROOT=%q\\n\' "$ROOT" > "$ROOT/services.sh"',
        'cat >> "$ROOT/services.sh" <<\'SERVICES\'',
        ...svc.run,
        'SERVICES',
      ]
    : [];
const DB_ENV =
  'export PGHOST=127.0.0.1 PGUSER=postgres MYSQL_HOST=127.0.0.1 MYSQL_UNIX_PORT=/tmp/mysql.sock USER="${USER:-$(id -un)}"';

function installLines(r, dir) {
  const L = [],
    extra = dir === r.dir ? r.add : [];
  if (r.manager === 'npm') {
    if (r.bare && dir === r.dir) L.push('[ -f package.json ] || npm init -y >/dev/null');
    if (r.dropDev) L.push('npm pkg delete devDependencies');
    if (r.drop.length)
      L.push(
        `node -e ${q(`const f='package.json',p=JSON.parse(fs.readFileSync(f));for(const k of ${JSON.stringify(r.drop)})for(const d of ['dependencies','devDependencies','optionalDependencies'])if(p[d])delete p[d][k];fs.writeFileSync(f,JSON.stringify(p,null,2))`)}`,
      );
    L.push(
      `npm install --no-audit --no-fund --ignore-scripts --legacy-peer-deps${r.before ? ` --before=${r.before}` : ''}${extra.length ? ' ' + extra.map(q).join(' ') : ''}`,
    );
  } else {
    const run =
      r.manager === 'yarn'
        ? 'npx -y yarn@1.22.22 install --frozen-lockfile --ignore-scripts --ignore-engines --non-interactive --network-timeout 60000'
        : `npx -y pnpm@${major(r.node) < 16 ? '6.35.1' : '8.15.9'} install --frozen-lockfile --ignore-scripts`;
    L.push(run + (r.dropDev ? (r.manager === 'yarn' ? ' --production' : ' --prod') : ''));
    if (extra.length)
      L.push(
        r.manager === 'yarn'
          ? `npx -y yarn@1.22.22 add -W --ignore-scripts --ignore-engines --non-interactive ${extra.map(q).join(' ')}`
          : `npx -y pnpm@8.15.9 add --ignore-scripts ${extra.map(q).join(' ')}`,
      );
  }
  return L;
}

/** The front door, in plain Node: by path, and everything that asks to become a web socket can go to its own port. */
const door = (r) => r.front.length > 0 || r.home;
const frontFile = (r) =>
  door(r)
    ? [
        '',
        r.front.length
          ? 'echo "-- front door: several ports behind one address"'
          : 'echo "-- front door: the app is told it is on localhost, as it was for its author"',
        'cat > "$ROOT/front.cjs" <<\'FRONT\'',
        `const http = require('http'), net = require('net'), fs = require('fs'), path = require('path'), main = ${r.port}, routes = ${JSON.stringify(r.front)}, home = ${r.home};
// With "home" on, addresses are rewritten both ways, so an app that only trusts localhost can be opened from anywhere.
const ask = (h, port) => { if (!home) return h; const o = { ...h, host: 'localhost:' + port }; for (const k of ['origin', 'referer']) if (o[k]) o[k] = o[k].replace(/^https?:\\/\\/[^\\/]+/, 'http://localhost:' + port); delete o['x-forwarded-host']; delete o['accept-encoding']; delete o['x-forwarded-proto']; return o; };
const reply = (h) => { if (home && h.location) h.location = h.location.replace(/^https?:\\/\\/(localhost|127\\.0\\.0\\.1)(:\\d+)?(?=\\/|$)/, '') || '/'; return h; };
const to = (url, ws) => ((ws && routes.find((r) => r.path === 'ws')) || routes.find((r) => r.port && r.path !== 'ws' && url.startsWith(r.path)) || { port: main }).port;
// Folders of plain files. Whatever is not a file there is a question for the app.
// Pages often spell out their own address. Anywhere but on the author's machine that leads nowhere, so it is taken out.
const own = new RegExp('https?://(?:localhost|127[.]0[.]0[.]1):' + main + '(?=([/"\\']))', 'g'), tidy = (t) => t.replace(own, (m, next, i) => (next !== '/' && /(href|action|src)=["\\']?$/i.test(t.slice(Math.max(0, i - 8), i)) ? '/' : ''));
const page = (a, s) => { const h = reply(a.headers), whole = h['content-length']; if (!home || !/text\\/html/.test(h['content-type'] || '') || h['content-encoding']) return false; delete h['content-length']; delete h['transfer-encoding'];
  if (!whole) { s.writeHead(a.statusCode, h); a.on('data', (d) => s.write(Buffer.from(tidy(d.toString('latin1')), 'latin1'))); a.on('end', () => s.end()); return true; }
  const all = []; a.on('data', (d) => all.push(d)); a.on('end', () => { const b = Buffer.from(tidy(Buffer.concat(all).toString('latin1')), 'latin1'); if (b.length || Number(whole) === 0) h['content-length'] = b.length; else h['content-length'] = whole; s.writeHead(a.statusCode, h); s.end(b); }); return true; };
const TYPES = { html: 'text/html', htm: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', ico: 'image/x-icon', mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', appcache: 'text/cache-manifest' };
const file = (q, s) => { if (!/^(GET|HEAD)$/.test(q.method)) return false; for (const r of routes) { if (!r.dir || !q.url.startsWith(r.path)) continue; let want; try { want = decodeURIComponent(q.url.split('?')[0].slice(r.path.length)); } catch { return false; }
  const top = path.join(__dirname, 'app', r.dir), is = (f) => { try { return fs.statSync(f); } catch { return null; } }; let f = path.join(top, want), st = f === top || f.startsWith(top + path.sep) || f + path.sep === top ? is(f) : null;
  if (st && st.isDirectory()) { const page = is(path.join(f, 'index.html')); if (page && !q.url.split('?')[0].endsWith('/')) { s.writeHead(302, { location: q.url.split('?')[0] + '/' }); s.end(); return true; }
    if (!page && !want.replace(/\\//g, '')) { const sub = fs.readdirSync(top).find((d) => /^(client|public|www|app|web|site|html)$/i.test(d) && is(path.join(top, d, 'index.html'))); if (sub) { s.writeHead(302, { location: r.path.replace(/\\/$/, '') + '/' + sub + '/' }); s.end(); return true; } }
    f = path.join(f, 'index.html'); st = page; }
  if (!st || !st.isFile() || f.includes('/.git/')) continue; s.writeHead(200, { 'content-type': TYPES[f.split('.').pop().toLowerCase()] || 'application/octet-stream', 'content-length': st.size }); if (q.method === 'HEAD') s.end(); else fs.createReadStream(f).pipe(s); return true; } return false; };
const door = http.createServer((q, s) => { if (file(q, s)) return; const port = to(q.url), p = http.request({ agent: false, host: 'localhost', port, path: q.url, method: q.method, headers: ask(q.headers, port) }, (a) => { a.on('error', () => s.destroy()); if (page(a, s)) return; s.writeHead(a.statusCode, reply(a.headers)); a.pipe(s); }); p.on('error', () => { if (!s.headersSent) s.writeHead(502); s.end('The app is not answering'); }); q.on('error', () => p.destroy()); s.on('error', () => p.destroy()); q.pipe(p); });
// One broken connection must not take the door down with it.
process.on('uncaughtException', (e) => console.error('front door:', e.message));
door.on('upgrade', (q, a, head) => { const b = net.connect({ port: to(q.url, true), host: 'localhost' }, () => { b.write(q.method + ' ' + q.url + ' HTTP/1.1\\r\\n' + (home ? Object.entries(ask(q.headers, to(q.url, true))).flat() : q.rawHeaders).reduce((t, v, i) => t + v + (i % 2 ? '\\r\\n' : ': '), '') + '\\r\\n'); b.write(head); a.pipe(b); b.pipe(a); }); a.on('error', () => b.destroy()); b.on('error', () => a.destroy()); });
door.listen(${FRONT});`.replaceAll('\\\\', '\\'),
        'FRONT',
      ]
    : [];
const frontLines = (r) =>
  door(r) ? ['pkill -f front.cjs; setsid node "$ROOT/front.cjs" >> "$HOME/app.log" 2>&1 < /dev/null &'] : [];

/** Packages with C or C++ parts, built from source with the tools of their time. */
function nativeLines(r) {
  if (!r.native.length) return [];
  const old = major(r.node) < 16,
    dir = old ? 'pypy2.7-v7.3.17-linux64' : 'python';
  return [
    '',
    `echo "-- compiled packages: ${r.native.join(', ')}"`,
    'command -v g++ >/dev/null && command -v make >/dev/null || { sudo apt-get update -qq && sudo apt-get install -y -qq build-essential >/dev/null; }',
    old
      ? 'curl -fsSL https://downloads.python.org/pypy/pypy2.7-v7.3.17-linux64.tar.bz2 | tar xj -C "$ROOT"'
      : 'curl -fsSL https://github.com/astral-sh/python-build-standalone/releases/download/20240814/cpython-3.11.9+20240814-x86_64-unknown-linux-gnu-install_only.tar.gz | tar xz -C "$ROOT"',
    ...(major(r.node) < 6
      ? [
          "# this Node no longer trusts today's certificates, so it is given its own source instead of fetching it",
          `mkdir -p "$ROOT/node-src" && curl -fsSL https://nodejs.org/dist/v${r.node}/node-v${r.node}.tar.gz | tar xz -C "$ROOT/node-src" --strip-components=1`,
        ]
      : []),
    // Compilers have grown stricter since. These flags ask for the older rules.
    `(export npm_config_python="$ROOT/${dir}/bin/${old ? 'pypy' : 'python3'}" PYTHON="$ROOT/${dir}/bin/${old ? 'pypy' : 'python3'}" CFLAGS="-std=gnu11 -w -fpermissive" CXXFLAGS="${major(r.node) >= 16 ? '' : major(r.node) >= 10 ? '-std=gnu++14 ' : '-std=gnu++11 '}-w -fpermissive" JOBS=4 npm_config_jobs=4 npm_config_unsafe_perm=true${major(r.node) < 6 ? ' npm_config_nodedir="$ROOT/node-src"' : ''}`,
    `for p in ${r.native.map(q).join(' ')}; do old npm rebuild "$p" > "$ROOT/native.log" 2>&1 || { echo "could not compile $p"; grep -iE "error" "$ROOT/native.log" | head -12; tail -n 15 "$ROOT/native.log"; grep -q node-waf "$ROOT/native.log" && echo "HINT: this version of $p is built with node-waf, which is gone since Node 0.8. Take the first version of $p from later in 2012 or 2013 through add, and leave it out of native if it has a JavaScript fallback."; exit 1; }; done)`,
  ];
}

/** Install scripts are skipped, because the old ones mostly fetch things from sites that have gone. A few packages write their own files that way, so those get their turn. */
const ownSteps = `const f=require('fs'),d='node_modules/';if(f.existsSync(d))for(const n of f.readdirSync(d).flatMap(x=>x[0]==='@'?f.readdirSync(d+x).map(y=>x+'/'+y):[x])){try{const s=JSON.parse(f.readFileSync(d+n+'/package.json')).scripts||{};if([s.install,s.postinstall].some(c=>/^node [\\w./-]+$/.test(c||'')&&!/post-?install|collective|message|thank|donat|fund/.test(c))&&!f.existsSync(d+n+'/binding.gyp')&&!/phantom|driver|selenium|puppeteer|playwright|electron|cypress|slimer|casper|pandoc|ngrok|flow-bin|esbuild|sentry/.test(n))console.log(n)}catch{}}`;
const stepLines = [
  '',
  '[ -d node_modules/unicode ] && { sudo apt-get update -qq && sudo apt-get install -y -qq unicode-data; } >/dev/null 2>&1 || true # its tables come from Ubuntu',
  `for p in $(node -e ${q(ownSteps)}); do echo "-- install step of $p"; env PATH="$OLDBIN:$PATH" timeout 60 npm rebuild "$p" >/dev/null 2>&1 || echo "it failed, carrying on without it"; done`,
];

const alsoLines = (r, env) =>
  r.also.flatMap((a, i) => [
    `[ -f "$ROOT/also${i}.pid" ] && kill -- -"$(cat "$ROOT/also${i}.pid")" 2>/dev/null`,
    `setsid bash -c ${q(
      `cd "$1" && export PATH="$PWD/node_modules/.bin:$PATH" && ${Object.entries({ ...env, ...a.env })
        .map(([k, v]) => `export ${k}=${q(v)} && `)
        .join('')}${a.start}`,
    )} _ ${inApp(a.dir)} >> "$HOME/app.log" 2>&1 < /dev/null &`,
    `echo $! > "$ROOT/also${i}.pid"`,
  ]);
const runLines = (r, svc, env) => [
  ...(r.php ? ['export ROOT'] : []),
  'cd "$ROOT"',
  ...(svc.run.length ? ['bash "$ROOT/services.sh"', DB_ENV] : []),
  ...frontLines(r),
  ...alsoLines(r, env),
  `cd ${inApp(r.dir)}`,
  'export PATH="$PWD/node_modules/.bin:$PATH"',
];

export function render(repo, recipe) {
  const r = normalise(recipe),
    svc = serviceLines(r.services, r);
  const L = [
    '#!/usr/bin/env bash',
    `# recover.sh for ${repo.full} at ${repo.sha.slice(0, 10)}`,
    '# Rebuilds the project on a blank 64-bit Linux machine with git, curl, node and npm. Then: bash ~/revived/run.sh',
    '# Written by Second Wind. It runs old, unpatched software: keep it away from real data and secrets.',
    'set -euo pipefail',
    'ROOT="${ROOT:-$HOME/revived}"; mkdir -p "$ROOT"; cd "$ROOT"',
    '',
    ...(r.python ? pythonRuntime(r) : []),
    ...(r.ruby ? rubyRuntime(r) : []),
    ...(r.php ? phpRuntime(r) : []),
    ...(r.node
      ? [
          `echo "-- runtime: node ${r.node}"`,
          `curl -fsSL https://nodejs.org/dist/v${r.node}/node-v${r.node}-linux-x64.tar.gz | tar xz`,
        ]
      : []),
    `OLDBIN="${[r.python && '$ROOT/py/bin', r.ruby && '$ROOT/ruby/bin:$ROOT/tools', r.php && '$ROOT/php-bin', r.node && `$ROOT/node-v${r.node}-linux-x64/bin`].filter(Boolean).join(':')}"`,
    `# old CMD runs a command under the old runtime. Plain ${r.python ? 'python, ' : r.ruby ? 'ruby, ' : r.php ? 'php, ' : ''}node and npm stay modern.`,
    'old() { PATH="$OLDBIN:$PATH" "$@"; }',
  ];
  if (svc.install.length) L.push('', ...svc.install, ...serviceFile(svc));
  L.push(
    ...hostLines(r.hosts),
    '',
    'echo "-- source"',
    `git clone -q https://github.com/${repo.full}.git app`,
    'cd app',
    `git checkout -q ${repo.sha}`,
  );
  if (r.dir !== '.') L.push(`cd ${q(r.dir)}`);
  L.push(
    '',
    `echo "-- packages${r.before ? ` as of ${r.before}` : ''}"`,
    ...(r.python
      ? pythonPackages(r)
      : r.ruby
        ? rubyPackages(r)
        : r.php
          ? [...phpPackages(r), ...routerLines]
          : installLines(r, r.dir)),
  );
  for (const d of r.installs)
    L.push('', `echo ${q(`-- packages in ${d}`)}`, `cd ${inApp(d)}`, ...installLines(r, d), `cd ${inApp(r.dir)}`);
  if (r.bower)
    L.push('', 'echo "-- browser packages"', 'npx -y bower@1.8.14 install --allow-root --production --config.interactive=false');
  if (!r.python && !r.ruby && !r.php) L.push(...stepLines, ...nativeLines(r));
  if (r.fixes.length && svc.run.length) L.push('', DB_ENV, 'bash "$ROOT/services.sh"');
  if (r.fixes.length && Object.keys(r.env).length) L.push('', ...Object.entries(r.env).map(([k, v]) => `export ${k}=${q(v)}`));
  for (const f of r.fixes)
    L.push('', `echo ${q(`-- ${f.setup ? 'setup' : 'fix'}: ` + oneLine(f.why))}`, f.sh, `cd ${inApp(r.dir)}`);
  L.push(...frontFile(r));
  // The first line of run.sh bakes in paths; the quoted heredoc keeps every value exactly as written.
  const env = { PORT: String(r.port), ...r.env };
  L.push(
    '',
    'printf \'#!/usr/bin/env bash\\nROOT=%q\\nOLDBIN=%q\\n\' "$ROOT" "$OLDBIN" > "$ROOT/run.sh"',
    'cat >> "$ROOT/run.sh" <<\'RUN\'',
    ...frontLines(r),
    'export PATH="$OLDBIN:$PATH"',
    ...runLines({ ...r, front: [], home: false }, svc, r.env),
    ...Object.entries(env).map(([k, v]) => `export ${k}=${q(v)}`),
    startLine(r.start),
    'RUN',
    'echo "-- built"',
  );
  return L.join('\n') + '\n';
}

/** The control: clone, install, set up and start on today's software, with the same databases and settings, and nothing repaired. */
export function renderUntouched(repo, recipe, own = {}) {
  const r = normalise(recipe),
    svc = serviceLines(r.services, r),
    setup = r.fixes.filter((f) => f.setup);
  const env = Object.fromEntries(Object.entries(r.env).filter(([k, v]) => !/^NODE_(OPTIONS|PATH)$/.test(k) || own[k] === v)); // those two are repairs, unless the project sets them itself
  const install =
    r.manager === 'yarn'
      ? 'npx -y yarn@1.22.22 install --non-interactive'
      : r.manager === 'pnpm'
        ? 'npx -y pnpm@latest install'
        : 'npm install --no-audit --no-fund';
  return (
    [
      '#!/usr/bin/env bash',
      'ROOT="$HOME/found"; mkdir -p "$ROOT"; cd "$ROOT"',
      ...svc.install,
      ...serviceFile(svc),
      ...hostLines(r.hosts),
      `git clone -q https://github.com/${repo.full}.git app && cd app && git checkout -q ${repo.sha}`,
      `cd ${inApp(r.dir)}`,
      // With nothing written down, a person would install what the code loads. So does the control.
      ...(r.python
        ? pythonUntouched(r)
        : r.ruby
          ? rubyUntouched(r)
          : r.php
            ? [...phpUntouched(r), ...routerLines]
            : [
                ...(r.bare ? ['npm init -y >/dev/null 2>&1'] : []),
                `${install}${r.bare ? ' ' + r.add.map((a) => q(a.replace(/(.)@.*$/, '$1'))).join(' ') : ''} > "$ROOT/install.log" 2>&1; echo "install exit $?"; grep -m6 "npm error" "$ROOT/install.log"`,
              ]),
      ...r.installs.map((d) => `(cd ${inApp(d)} && ${install} >> "$ROOT/install.log" 2>&1)`),
      // The steps any new user of the project would follow, on today's Node.
      ...(setup.length
        ? [
            ...(svc.run.length ? [DB_ENV, 'bash "$ROOT/services.sh"'] : []),
            'old() { "$@"; }; export -f old',
            ...Object.entries(env).map(([k, v]) => `export ${k}=${q(v)}`),
            ...setup.map(
              (f) =>
                `timeout 240 bash -c ${q(f.sh)} > "$ROOT/setup.log" 2>&1 || { echo "setup step failed: "${q(oneLine(f.why))}; grep -m4 -iE "error" "$ROOT/setup.log"; }`,
            ),
          ]
        : []),
      ...frontFile(r),
      'printf \'#!/usr/bin/env bash\\nROOT=%q\\n\' "$ROOT" > "$ROOT/run.sh"',
      'cat >> "$ROOT/run.sh" <<\'RUN\'',
      ...(r.python ? ['export PATH="$ROOT/venv/bin:$PATH"'] : []),
      // Old apps bind to "localhost" and expect IPv4. Without this the control could fail for a reason that is not the project's.
      'export NODE_OPTIONS=--dns-result-order=ipv4first',
      ...runLines(r, svc, env),
      ...Object.entries({ PORT: String(r.port), ...env }).map(([k, v]) => `export ${k}=${q(v)}`),
      startLine(r.start),
      'RUN',
      'exit 0',
    ].join('\n') + '\n'
  );
}

/** "Node 8.17.0", "Python 2.7", or both. */
export const runtimeOf = (r) =>
  [
    r.python && `Python ${r.python}`,
    r.ruby && `Ruby ${r.ruby.replace(/-p\d+$/, '')}`,
    r.php && `PHP ${r.php}`,
    r.node && `Node ${r.node}`,
  ]
    .filter(Boolean)
    .join(' and ');
