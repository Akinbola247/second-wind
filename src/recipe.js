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

