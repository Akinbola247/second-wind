// PHP projects: which PHP, which database, which folder is the site. The survey's facts go in, a first recipe comes out. No AI here.
import path from 'node:path';
import { mongoFor, mysqlFor, postgresFor, schemaFix } from './services.js';
import { nodeFor } from './recipe.js';

// [first day most projects had moved to it, line]. 5.4 is the oldest with a web server of its own, and runs most of what was written for 5.2 and 5.3.
export const PHP_BY_DATE = [['2000-01-01', '5.4'], ['2014-03-01', '5.5'], ['2015-03-01', '5.6'], ['2016-06-01', '7.0'], ['2017-03-01', '7.1'], ['2018-03-01', '7.2'], ['2019-03-01', '7.3'], ['2020-03-01', '7.4'], ['2021-06-01', '8.0'], ['2022-04-01', '8.1'], ['2023-04-01', '8.2'], ['2024-04-01', '8.3'], ['2025-04-01', '8.4']];
export const PHPS = PHP_BY_DATE.map((x) => x[1]);
const num = (v) => Number(v);

/** Functions that only one line has decide first, then what the author wrote down, then the date. */
export function phpFor(date, { hint, old, floor } = {}) {
  let pick = PHPS[0]; for (const [from, v] of PHP_BY_DATE) if (date >= from) pick = v;
  if (old) return num(pick) > 5.6 ? '5.6' : pick;
  const m = /([578])(?:\.(\d))?/.exec(hint || '');
  if (m) { const v = `${m[1]}.${m[2] || 0}`; if (/^\s*([~^=]|\d|v)/.test(hint) && !/\|\|?.*\d/.test(hint)) { if (m[1] === '5') return PHPS.includes(v) ? v : num(v) < 5.4 ? '5.4' : '5.6'; const top = hint.trim()[0] === '^' ? PHPS.filter((x) => x[0] === m[1]).at(-1) : null; pick = PHPS.includes(v) && num(pick) < num(v) ? v : top && num(pick) > num(top) ? top : num(pick) >= num(v) && !/^\s*\d/.test(hint) ? pick : PHPS.includes(v) ? v : pick; } else if (num(pick) < num(v) && PHPS.includes(v)) pick = v; }
  return floor && num(pick) < num(floor) ? floor : pick;
}

