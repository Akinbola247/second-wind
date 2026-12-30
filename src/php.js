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

const day = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
export function firstPhp(s, repoDate) {
  const p = s.php, date = p.date || s.codeDate || repoDate, why = [], services = [], fixes = [], env = {}, root = p.root || '.', laravel = p.laravel && Number(p.laravel);
  const php = phpFor(date, { hint: p.hint?.version, old: p.old, floor: p.floor });
  why.push(`Code last changed ${date}, so PHP ${php}${p.old ? ` (it uses ${p.old}, which newer PHP has dropped)` : p.hint ? ` (${path.posix.basename(p.hint.from)} says ${p.hint.version})` : ''}`);
  if (p.framework) why.push(`It is built on ${p.framework}`);
  if (p.composer) why.push(p.lock ? 'Package versions come from its own composer.lock' : `Packages as Packagist offered them on ${day(date, 3)}`);
  if (p.db === 'mysql') { const v = mysqlFor(date); services.push(v); why.push(v.includes('@') ? `It talks to MySQL, so MySQL ${v.slice(6)} from the same era` : 'It talks to MySQL'); }
  if (p.db === 'pgsql') { const v = postgresFor(date); services.push(`postgres@${v}`); why.push(`It talks to PostgreSQL, so PostgreSQL ${v} from the same era`); }
  if (p.mongo) { const v = mongoFor(date); services.push(`mongodb@${v}`); why.push(`It talks to MongoDB, so MongoDB ${v} from the same era`); }
  if (p.redis) { services.push('redis'); why.push('It talks to Redis'); }
  const sql = !!p.db && p.db !== 'sqlite', dotenv = laravel >= 5, databases = sql ? (p.databases.length ? p.databases.slice(0, 2) : dotenv ? ['app'] : []) : [], users = p.db === 'pgsql' ? p.users : [];
  if (databases.length) why.push(`Its settings name the database ${databases.join(', ')}, so ${databases.length > 1 ? 'they are' : 'it is'} created`);
  for (const { from, to } of p.samples) fixes.push({ why: `It ships ${from} for you to copy to ${to}`, sh: `cp -n '${from}' '${to}'`, setup: true });
  if (dotenv && sql) Object.assign(env, { DB_HOST: '127.0.0.1', DB_DATABASE: databases[0], DB_USERNAME: p.db === 'pgsql' ? 'postgres' : 'root', DB_PASSWORD: 'root' });
  if (dotenv && p.samples.some((x) => x.to === '.env')) fixes.push({ why: 'Laravel makes its own secret key', sh: 'old php artisan key:generate', setup: true });
  if (laravel && p.migrates) {
    if (p.db === 'sqlite' && p.sqlite) fixes.push({ why: 'Its database is one file, which has to exist first', sh: `mkdir -p '${path.posix.dirname(p.sqlite)}' && touch '${p.sqlite}'`, setup: true });
    fixes.push({ why: 'Laravel creates its database tables', sh: laravel < 4 ? 'old php artisan migrate:install || true; old php artisan migrate' : `old php artisan migrate --no-interaction${laravel >= 4.2 ? ' --force' : ''}`, setup: true });
    if (p.seeds) fixes.push({ why: 'Its own starting data is loaded', sh: 'old php artisan db:seed --no-interaction || echo "the starting data did not load"', setup: true });
  } else fixes.push(...schemaFix(s, services, databases, root));
  if (p.rewrites) why.push('Its addresses are rewritten by Apache rules in .htaccess, so a small router follows the same rules');
  const native = [], node = p.mix && s.pkg ? nodeFor(date) : null, port = 8000, site = p.site === '.' ? '.' : `'${p.site}'`;
  return { recipe: { php, node, before: p.composer && !p.lock ? day(date, 3) : null, manager: 'npm', native, dropDev: false, composer: !!p.composer && !p.vendored, databases, users, hosts: (p.hosts || []).filter((h) => /^[a-z][\w-]*$/i.test(h) && h !== 'localhost'), add: [], services, dir: root, fixes, env, start: `php -S 0.0.0.0:${port} -t ${site} "$ROOT/router.php"`, port, home: true }, why };
}

