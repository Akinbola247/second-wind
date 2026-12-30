// Ruby projects: which Ruby, which gems, how it starts. The survey's facts go in, a first recipe comes out. No AI here.
import path from 'node:path';
import { MYSQL, mongoFor, mysqlFor, postgresFor } from './services.js';
import { nodeFor } from './recipe.js';

// [first day most projects had moved to it, last release of the line, the Ubuntu its ready-built copy was made on]
export const RUBY_BY_DATE = [
  ['2008-01-01', '1.9.3-p551', '22.04'], ['2013-06-01', '2.0.0-p648'], ['2014-03-01', '2.1.9'], ['2015-03-01', '2.2.10'], ['2016-03-01', '2.3.8'], ['2017-04-01', '2.4.10'],
  ['2018-04-01', '2.5.9'], ['2019-04-01', '2.6.10'], ['2020-04-01', '2.7.8'], ['2021-06-01', '3.0.7'], ['2022-04-01', '3.1.7'], ['2023-04-01', '3.2.9'], ['2024-04-01', '3.3.9'], ['2025-04-01', '3.4.6'],
];
export const RUBIES = RUBY_BY_DATE.map((x) => x[1]);
const line = (v) => Number(v.split('.')[0]) * 100 + Number(v.split('.')[1] || 0), inLine = (n) => RUBIES.find((v) => line(v) === n);
// The newest Ruby each Rails still runs on. Later ones removed things it uses.
const RAILS_TOP = [['3.2', 109], ['4.0', 201], ['4.2', 203], ['5.0', 204], ['5.2', 206], ['6.1', 207], ['7.0', 300], ['7.1', 302]];
const older = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); return x[0] !== y[0] ? x[0] < y[0] : (x[1] || 0) < (y[1] || 0); };

/** What the author wrote down wins, then the date, held back to what its Rails can run on. */
export function rubyFor(date, { hint, rails } = {}) {
  const m = /(\d)\.(\d+)/.exec(hint || '');
  if (m) return inLine(line(m[0])) || (line(m[0]) < 109 ? RUBIES[0] : RUBIES.at(-1));
  let pick = RUBIES[0]; for (const [from, v] of RUBY_BY_DATE) if (date >= from) pick = v;
  const top = rails && RAILS_TOP.find(([v]) => older(rails, v))?.[1];
  return top && line(pick) > top ? inLine(top) : pick;
}

// What a gem with C parts needs from the system to be compiled.
const LIBS = { pg: 'libpq-dev', sqlite3: 'libsqlite3-dev', 'sqlite3-ruby': 'libsqlite3-dev', do_sqlite3: 'libsqlite3-dev', 'dm-sqlite-adapter': 'libsqlite3-dev', 'dm-postgres-adapter': 'libpq-dev', do_postgres: 'libpq-dev', mysql2: 'libmariadb-dev libmariadb-dev-compat', mysql: 'libmariadb-dev libmariadb-dev-compat', rmagick: 'libmagickwand-dev', ffi: 'libffi-dev', curb: 'libcurl4-openssl-dev', 'charlock_holmes': 'libicu-dev', nokogiri: 'libxml2-dev libxslt1-dev', 'ruby-vips': 'libvips-dev' };
// Groups a visitor never needs. The project runs the way its author ran it at home.
const WITHOUT = 'production:staging:test:doc';

