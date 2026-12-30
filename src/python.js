// Python projects: which Python, which packages, how it starts. The survey's facts go in, a first recipe comes out. No AI here.
import path from 'node:path';
import { mongoFor, mysqlFor, postgresFor, schemaFix } from './services.js';

export const PYTHON_BY_DATE = [ // [first day most projects had moved to it, line]
  ['2008-01-01', '2.7'], ['2016-09-01', '3.5'], ['2017-06-01', '3.6'], ['2018-12-01', '3.7'], ['2020-03-01', '3.8'], ['2021-03-01', '3.9'],
  ['2022-04-01', '3.10'], ['2023-04-01', '3.11'], ['2024-04-01', '3.12'], ['2025-04-01', '3.13'],
];
export const PYTHONS = PYTHON_BY_DATE.map((x) => x[1]);
const num = (v) => Number(v.split('.')[1]) + 100 * Number(v[0]);

/** What the author wrote down wins, then Python 2 syntax, then the date. */
export function pythonFor(date, { hint, py2, floor } = {}) {
  const m = /([23])(?:\.(\d+))?/.exec(hint || '');
  let pick = PYTHONS[0];
  for (const [from, v] of PYTHON_BY_DATE) if (date >= from) pick = v;
  if (m?.[1] === '2' || (!m && py2)) return '2.7';
  if (m?.[2]) return PYTHONS.find((v) => v === `3.${m[2]}`) || (Number(m[2]) < 5 ? '3.5' : PYTHONS.at(-1));
  if ((m || floor) && pick === '2.7') pick = '3.5';
  return floor && num(pick) < num(floor) ? floor : pick;
}

