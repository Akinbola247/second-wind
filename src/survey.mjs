// Runs inside the lab, next to a fresh clone. Prints one JSON object describing what is there.
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const sh = (c) => { try { return execSync(c, { encoding: 'utf8', maxBuffer: 1e8 }); } catch { return ''; } };
const read = (f, n = 6000) => { try { return fs.readFileSync(f, 'utf8').slice(0, n); } catch { return ''; } };
const files = sh('git ls-files').split('\n').filter(Boolean);
const own = files.filter((f) => !/(^|\/)(node_modules|bower_components|vendor)\//.test(f));
const lower = new Map(own.map((f) => [f.toLowerCase(), f]));
const pages = own.filter((f) => /\.(html?|jade|pug|ejs|hbs|handlebars)$/i.test(f)).slice(0, 25);
const front = /(^|\/)(public|static|client|www|assets|examples?|frontend|docs?)\//i;
// Server code first, so that large projects are read where it matters.
const code = own.filter((f) => /\.(js|mjs|cjs|ts|coffee|json)$/i.test(f) && !/\.(min\.js|d\.ts)$/.test(f) && !/(^|\/)(test|spec|__tests__|e2e)s?\/|(^|\/)(package-lock|npm-shrinkwrap)\.json$/.test(f)).sort((a, b) => front.test(a) - front.test(b) || a.split('/').length - b.split('/').length);
const external = new Set(), caseClash = [], unbuilt = [];
for (const f of pages) {
  const t = read(f, 40000);
  for (const m of t.matchAll(/(?:src|href)\s*=\s*["']?((?:https?:)?\/\/[^"'\s)>]+\.(?:js|css))/gi)) external.add(m[1]);
  // Styles the author generated on their own machine and never committed: the page asks for x.css, the repo only has x.scss.
  for (const m of t.matchAll(/href\s*=\s*["']([^"':?#{}<%]+)\.css["']/gi)) {
    const want = m[1].replace(/^\.?\//, '').toLowerCase();
    if (/(^|\/)bower_components\//.test(want) || own.some((x) => x.toLowerCase().endsWith(want + '.css'))) continue;
    const from = own.find((x) => /\.(scss|sass|less)$/i.test(x) && (x.toLowerCase().replace(/\.\w+$/, '') === want || x.toLowerCase().replace(/\.\w+$/, '').endsWith('/' + want)));
    if (from && !unbuilt.includes(from)) unbuilt.push(from);
  }
  for (const m of t.matchAll(/(?:src|href)\s*=\s*["']([^"':?#{}<%]+\.(?:js|css|png|jpg|gif))["']/gi)) {
    const want = m[1].replace(/^\.?\//, '').toLowerCase();
    for (const [lo, real] of lower) if (lo.endsWith('/' + want) || lo === want) { if (!real.endsWith(m[1].replace(/^\.?\//, ''))) caseClash.push({ page: f, asks: m[1], actual: real }); break; }
  }
}
// The same slip in code: import Nav from '../components/Nav', when the file is nav.js.
const known = new Set(own.flatMap((f) => { const p = f.split('/'); return p.map((_, i) => p.slice(0, i + 1).join('/')); })), folded = new Map([...known].map((f) => [f.toLowerCase(), f]));
for (const f of own.filter((x) => /\.(jsx?|tsx?|mjs|vue|coffee)$/i.test(x)).slice(0, 1500)) for (const m of read(f, 60000).matchAll(/(?:require\(\s*|from\s+|import\s+|import\(\s*)['"](\.\.?\/[^'"?!]+)['"]/g)) {
  const want = path.posix.normalize(path.posix.join(path.posix.dirname(f), m[1])).replace(/\/$/, ''), ends = ['', '.js', '.jsx', '.ts', '.tsx', '.json', '.vue', '.css', '.coffee'], end = ends.some((e) => known.has(want + e)) ? null : ends.find((e) => folded.has((want + e).toLowerCase()));
  if (end == null || want.startsWith('..')) continue;
  const real = folded.get((want + end).toLowerCase()).split('/');
  (want + end).split('/').forEach((part, i) => { const at = real.slice(0, i), actual = [...at, real[i]].join('/'); if (part !== real[i] && !caseClash.some((c) => c.actual === actual && c.asks === [...at, part].join('/'))) caseClash.push({ page: f, asks: [...at, part].join('/'), actual, code: true }); });
}
// Browser code that calls the author's own computer.
const homeCalls = own.filter((f) => pages.includes(f) || (/\.(js|coffee)$/i.test(f) && /(^|\/)(public|static|client|www|assets|resources|app\/scripts|js)\//i.test(f)))
  .flatMap((f) => [...new Set([...read(f, 400000).matchAll(/https?:\/\/(?:localhost|127\.0\.0\.1)(?::(\d+))?/g)].map((m) => Number(m[1] || 80)))].map((port) => ({ file: f, port }))).slice(0, 20);
// A socket address glued together from a host and a port only worked on the author's network.
const socketCalls = own.filter((f) => /\.(js|coffee|html?)$/i.test(f) && front.test(f) || pages.includes(f)).slice(0, 400)
  .flatMap((f) => [...read(f, 400000).matchAll(/(['"])wss?:\/\/\1\s*\+\s*[\w.]+\s*\+\s*(['"]):\2\s*\+\s*[\w.]+/g)].map((m) => ({ file: f, text: m[0] }))).slice(0, 5);
// Which Node the author ran, where they wrote it down.
const dig = (re, ...names) => { for (const f of own.filter((x) => names.some((n) => n.test(x))).sort((a, b) => a.length - b.length)) { const m = re.exec(read(f, 20000)); if (m) return { version: m[1], from: f }; } return null; };
const nodeHint = dig(/v?(\d+(?:\.\d+)*)/, /^\.(nvmrc|node-version)$/) || dig(/^FROM\s+(?:\S*\/)?node:(\d+(?:\.\d+)*)/mi, /(^|\/)Dockerfile[\w.-]*$/i) || dig(/node_js:\s*(?:\n\s*-\s*)?['"]?(\d+(?:\.\d+)*)/, /^\.travis\.yml$/);
const env = new Set(), required = new Set(), serverRequired = new Set(); let ports = [];
for (const f of code.slice(0, 500)) {
  const t = read(f, 60000);
  if (!/(^|\/)(gruntfile|gulpfile|karma|webpack)/i.test(f)) for (const m of t.matchAll(/(?:require\(\s*|from\s+|import\s+)['"]([^.'"\/][^'"]*)['"]/g)) {
    const name = m[1].startsWith('@') ? m[1].split('/').slice(0, 2).join('/') : m[1].split('/')[0];
    required.add(name); if (!front.test(f)) serverRequired.add(name);
  }
  for (const m of t.matchAll(/process\.env\.([A-Z_][A-Z0-9_]*)/g)) env.add(m[1]);
  for (const m of t.matchAll(/(?:listen\(\s*|\bport['"]?\s*[:=,]\s*(?:process\.env\.\w+\s*\|\|\s*)?)(\d{4,5})/gi)) ports.push(Number(m[1]));
}
// The port that serves the pages comes before one that only carries sockets.
const web = new Set(code.slice(0, 200).flatMap((f) => [...read(f, 60000).matchAll(/\b(?:app|server|httpServer)\.listen\(\s*(\d{4,5})/g)].map((m) => Number(m[1]))));
ports = [...ports.filter((p) => web.has(p)), ...ports.filter((p) => !web.has(p))];
