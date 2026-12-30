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

export function firstRuby(s, repoDate) {
  const r = s.rb, date = r.date || s.codeDate || repoDate, why = [], gems = new Set([...r.gems, ...Object.keys(r.locked)]), has = (...n) => n.some((k) => gems.has(k)), rails = r.locked.rails || r.rails || null, modern = rails && !older(rails, '3.0');
  // RubyGems took over at the end of 2009. What it knows about earlier days is not reliable.
  const gemDay = day(date < '2010-01-01' ? '2010-01-01' : date, 3), ruby = rubyFor(date, { hint: r.hint?.version, rails });
  why.push(`Code last changed ${date}, so Ruby ${ruby.replace(/-p\d+$/, '')}${r.hint ? ` (${path.posix.basename(r.hint.from)} says ${r.hint.version})` : ''}`);
  if (rails) why.push(`It is a Rails ${rails} app`);
  if (r.bare) why.push(`It never wrote down its packages. Its code loads ${r.gems.join(', ')}, so ${r.gems.length > 1 ? 'those are' : 'that is'} installed`);
  why.push(r.hasLock ? 'Package versions come from its own Gemfile.lock' : `Packages as RubyGems offered them on ${gemDay}`);
  const word = (v) => !!v && /^\w[\w-]*$/.test(v), services = [], fixes = [], env = { LANG: 'C.UTF-8', BUNDLE_WITHOUT: WITHOUT }, db = r.db || {};
  const adapter = db.adapter || (!rails && r.link && { postgres: 'postgresql', postgresql: 'postgresql', mysql: 'mysql2', mysql2: 'mysql2', sqlite: 'sqlite3', sqlite3: 'sqlite3' }[r.link.kind]) || (r.migrates ? (has('pg') && !has('sqlite3') ? 'postgresql' : has('mysql2') && !has('sqlite3') ? 'mysql2' : has('sqlite3') ? 'sqlite3' : null) : null);
  if (/^postg/.test(adapter || '')) { const v = postgresFor(date); services.push(`postgres@${v}`); why.push(`It talks to PostgreSQL, so PostgreSQL ${v} from the same era`); }
  else if (/^mysql/.test(adapter || '')) { const v = mysqlFor(date); services.push(v); why.push(v.includes('@') ? `It talks to MySQL, so MySQL ${v.slice(6)} from the same era` : 'It talks to MySQL'); }
  // Old Rubies load every library into one shared space, and MySQL's client has names in common with OpenSSL. First come, first served.
  if (/^mysql/.test(adapter || '') && line(ruby) < 301) env.RUBYOPT = '-ropenssl';
  if (has('mongoid', 'mongo_mapper', 'mongo') || r.link?.kind === 'mongodb') { const v = mongoFor(date); services.push(`mongodb@${v}`); why.push(`It talks to MongoDB, so MongoDB ${v} from the same era`); }
  if (has('redis', 'sidekiq', 'resque', 'redis-rails')) { services.push('redis'); why.push('It talks to Redis'); }
  const sql = services.some((x) => /^(postgres|mysql)/.test(x));
  // Settings everybody had to write for themselves.
  for (const { from, to } of r.samples) fixes.push({ why: `It ships ${from} for you to copy to ${to}`, sh: `cp -n '${from}' '${to}'`, setup: true });
  if (r.migrates && !db.file && adapter && (rails || !r.link) && !r.samples.some((x) => x.to === 'config/database.yml')) fixes.push({ why: 'It never says which database it wants, so its settings file is written', sh: `printf 'development:\\n  adapter: ${adapter}\\n  database: ${adapter === 'sqlite3' ? 'db/development.sqlite3' : 'app_development'}\\n' > config/database.yml`, setup: true });
  const rake = 'old bundle exec rake';
  if (r.webpacker) fixes.push({ why: 'Its browser packages are installed', sh: 'old npx -y yarn@1.22.22 install --ignore-engines --non-interactive --network-timeout 60000', setup: true });
  if (r.rakefile && r.migrates && adapter) {
    if (rails || !r.link) fixes.push({ why: r.schema ? 'Rails creates its database from the schema in the repo' : 'Rails creates its database', sh: `${rake} db:create${r.schema ? ` db:${r.schema}:load` : ' db:migrate'}`, setup: true });
    else fixes.push({ why: 'Its own rake task creates the tables', sh: `${rake} db:migrate`, setup: true });
    if (r.seeds) fixes.push({ why: 'Its own starting data is loaded', sh: `${rake} db:seed || echo "the starting data did not load"`, setup: true });
  }
  // Early versions of this gem forgot to say that they need ActiveRecord itself.
  if (r.bare && has('sinatra-activerecord') && !has('activerecord')) { r.gems.push('activerecord', 'rake'); gems.add('activerecord'); }
  // Nobody wrote down the database driver either.
  if (r.bare && adapter) { const kind = { postgresql: 'postgres', mysql2: 'mysql', sqlite3: 'sqlite' }[adapter], old = date < '2010-07-01'; for (const g of has('dm-core', 'data_mapper') ? [old ? { postgres: 'do_postgres', mysql: 'do_mysql', sqlite: 'do_sqlite3' }[kind] : `dm-${kind}-adapter`] : [{ postgres: 'pg', mysql: 'mysql2', sqlite: 'sqlite3' }[kind]]) if (g && !has(g)) { r.gems.push(g); gems.add(g); } }
  // Ruby 1.8 looked for a project's own files in the current folder. Later ones do not.
  if (!rails && r.local) env.RUBYLIB = '.';
  // A JavaScript engine compiled into Ruby, only used to build scripts. Node does the same job.
  const drop = has('therubyracer') && !has('less', 'less-rails') ? ['therubyracer', 'libv8'] : [];
  if (drop.length) why.push('therubyracer no longer compiles. It only builds scripts, and Node does that instead');
  const native = [...new Set(Object.keys(LIBS).filter((g) => has(g) && !(sql === false && /^(pg|mysql2?|do_postgres)$/.test(g) && r.production.includes(g))).flatMap((g) => LIBS[g].split(' ')))];
  const node = r.webpacker ? nodeFor(date) : null; if (node) { why.push(`Its pages are built with webpack, so Node ${node} comes along`); }
  const direct = r.entry && (r.bare || !r.config), port = rails ? 3000 : direct ? 4567 : 9292;
  const start = rails ? `rm -f tmp/pids/server.pid; exec bundle exec ${modern ? 'rails server' : 'ruby script/server'} -b 0.0.0.0 -p ${port}` : direct ? `bundle exec ruby ${r.entry}${(r.locked.sinatra || (gemDay < '2010-03-23' ? '0.9' : '1')).startsWith('0') && !r.hasLock ? '' : ' -o 0.0.0.0'} -p ${port}` : `bundle exec rackup -o 0.0.0.0 -p ${port} config.ru`;
  return { recipe: { ruby, node, before: r.hasLock ? null : gemDay, manager: 'npm', native, drop, bare: !!r.bare, add: r.bare ? r.gems : [], services, databases: sql && word(rails ? !r.rakefile && db.database : db.database || r.link?.name) ? [db.database || r.link.name] : [], users: sql && word(db.username || (!rails && r.link?.user)) ? [db.username || r.link.user] : [], hosts: sql && db.host && !/^(localhost|[\d.]+)$/.test(db.host) && /^[a-z][\w-]*$/i.test(db.host) ? [db.host] : [], dir: r.root, fixes, env, start, port, home: true }, why };
}
const day = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);

/** Gems that have been withdrawn since the lock file was written. The nearest later version takes their place. */
export async function gemCheck(locked, { fetchImpl = fetch } = {}) {
  const swaps = [], notes = [], num = (v) => v.split('.').map((x) => (/^\d+$/.test(x) ? Number(x) : -1)), cmp = (a, b) => { const x = num(a), y = num(b); for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); return 0; };
  const names = Object.entries(locked).filter(([n]) => /^[\w.-]+$/.test(n));
  for (let i = 0; i < names.length; i += 25) await Promise.all(names.slice(i, i + 25).map(async ([n, v]) => {
    let text; try { const r = await fetchImpl(`https://index.rubygems.org/info/${n}`); if (!r.ok) return; text = await r.text(); } catch { return; }
    const have = [...new Set(text.split('\n').map((l) => l.split(' ')[0].split('-')[0]).filter((x) => /^\d/.test(x)))];
    if (!have.length || have.includes(v)) return;
    const next = have.filter((x) => cmp(x, v) > 0 && !/[a-z]/i.test(x)).sort(cmp)[0];
    if (next) { swaps.push([n, v, next]); notes.push(`${n} ${v} was withdrawn from RubyGems, so ${next} takes its place`); }
  }));
  return { swaps, notes };
}

