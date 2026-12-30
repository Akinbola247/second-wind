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
