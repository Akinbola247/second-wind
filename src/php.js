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

/** Apache's rewrite rules, followed by PHP's own small web server. Files come first, then the nearest .htaccess decides. */
export const ROUTER = `<?php
// Written by Second Wind. PHP's own web server does not read .htaccess, so this follows the rewrite rules in it.
$sw = array('root' => rtrim(str_replace('\\\\', '/', $_SERVER['DOCUMENT_ROOT']), '/'), 'path' => ltrim(urldecode(parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH)), '/'));
if (preg_match('#(^|/)\\\\.(ht|git|env)#', $sw['path'])) { http_response_code(404); return true; }
if ($sw['path'] !== '' && is_file($sw['root'] . '/' . $sw['path'])) return false;
$sw['dir'] = trim($sw['path'], '/'); while ($sw['dir'] !== '' && !is_file($sw['root'] . '/' . $sw['dir'] . '/.htaccess')) $sw['dir'] = strpos($sw['dir'], '/') ? substr($sw['dir'], 0, strrpos($sw['dir'], '/')) : '';
$sw['file'] = $sw['root'] . ($sw['dir'] === '' ? '' : '/' . $sw['dir']) . '/.htaccess'; $sw['to'] = null; $sw['skip'] = false; $sw['cond'] = true; $sw['any'] = false; $sw['on'] = false;
$sw['here'] = $sw['dir'] === '' ? $sw['path'] : (string) substr($sw['path'], strlen($sw['dir']) + 1); $sw['q'] = isset($_SERVER['QUERY_STRING']) ? $_SERVER['QUERY_STRING'] : '';
if (is_file($sw['file']) && !is_file($sw['root'] . '/' . rtrim($sw['path'], '/') . '/index.php') || ($sw['path'] === '' && is_file($sw['file']) && !is_file($sw['root'] . '/index.php') && !is_file($sw['root'] . '/index.html'))) foreach (file($sw['file']) as $sw['line']) {
  $sw['p'] = preg_split('/\\\\s+/', trim($sw['line'])); $sw['w'] = strtolower($sw['p'][0]);
  if ($sw['w'] === 'rewriteengine') $sw['on'] = strtolower($sw['p'][1]) === 'on';
  if (!$sw['on']) continue;
  if ($sw['w'] === 'rewritecond' && count($sw['p']) > 2) {
    $sw['full'] = $sw['root'] . '/' . $sw['path']; $sw['subject'] = strtr(trim($sw['p'][1], '"'), array('%{REQUEST_FILENAME}' => $sw['full'], '%{SCRIPT_FILENAME}' => $sw['full'], '%{DOCUMENT_ROOT}' => $sw['root'], '%{REQUEST_URI}' => '/' . $sw['path'], '%{QUERY_STRING}' => $sw['q'], '%{HTTP_HOST}' => $_SERVER['HTTP_HOST'], '%{REQUEST_METHOD}' => $_SERVER['REQUEST_METHOD'], '%{HTTPS}' => 'off'));
    $sw['t'] = trim($sw['p'][2], '"'); $sw['not'] = $sw['t'][0] === '!'; if ($sw['not']) $sw['t'] = substr($sw['t'], 1);
    $sw['yes'] = $sw['t'] === '-f' ? is_file($sw['subject']) : ($sw['t'] === '-d' ? is_dir($sw['subject']) : ($sw['t'] === '-l' ? is_link($sw['subject']) : ($sw['t'] === '-s' ? is_file($sw['subject']) && filesize($sw['subject']) > 0 : (bool) @preg_match('#' . str_replace('#', '\\\\#', $sw['t']) . '#' . (isset($sw['p'][3]) && stripos($sw['p'][3], 'NC') !== false ? 'i' : ''), $sw['subject'])))); if ($sw['not']) $sw['yes'] = !$sw['yes'];
    $sw['or'] = isset($sw['p'][3]) && stripos($sw['p'][3], 'OR') !== false; if ($sw['yes']) $sw['any'] = true; if (!$sw['or']) { $sw['cond'] = $sw['cond'] && $sw['any']; $sw['any'] = false; }
  }
  if ($sw['w'] === 'rewriterule' && count($sw['p']) > 2) {
    $sw['flags'] = isset($sw['p'][3]) ? strtoupper($sw['p'][3]) : ''; $sw['t'] = trim($sw['p'][1], '"'); $sw['not'] = $sw['t'][0] === '!'; if ($sw['not']) $sw['t'] = substr($sw['t'], 1);
    $sw['yes'] = (bool) @preg_match('#' . str_replace('#', '\\\\#', $sw['t']) . '#' . (strpos($sw['flags'], 'NC') !== false ? 'i' : ''), $sw['here'], $sw['m']); if ($sw['not']) { $sw['yes'] = !$sw['yes']; $sw['m'] = array(); }
    if ($sw['cond'] && $sw['yes'] && $sw['p'][2] !== '-') {
      $sw['new'] = trim($sw['p'][2], '"'); for ($sw['i'] = 9; $sw['i'] >= 0; $sw['i']--) $sw['new'] = str_replace(array('$' . $sw['i'], '%{QUERY_STRING}'), array(isset($sw['m'][$sw['i']]) ? $sw['m'][$sw['i']] : '', $sw['q']), $sw['new']);
      if (preg_match('/\\\\bR(=\\\\d+)?\\\\b/', $sw['flags'])) { header('Location: ' . (preg_match('#^(https?:|/)#', $sw['new']) ? $sw['new'] : '/' . ($sw['dir'] === '' ? '' : $sw['dir'] . '/') . $sw['new']), true, 302); return true; }
      $sw['abs'] = $sw['new'] !== '' && $sw['new'][0] === '/'; $sw['b'] = explode('?', $sw['new'], 2); $sw['here'] = $sw['b'][0]; if (isset($sw['b'][1])) $sw['q'] = $sw['b'][1] . (strpos($sw['flags'], 'QSA') !== false && $sw['q'] !== '' ? '&' . $sw['q'] : ''); $sw['to'] = $sw['here'];
      if (strpos($sw['flags'], 'L') !== false || strpos($sw['flags'], 'END') !== false) break;
    } elseif ($sw['cond'] && $sw['yes'] && strpos($sw['flags'], 'L') !== false) break;
    $sw['cond'] = true; $sw['any'] = false;
  }
}
if ($sw['to'] === null) return false;
$sw['to'] = ltrim($sw['to'], '/'); $sw['info'] = ''; $sw['base'] = $sw['root'] . (($sw['dir'] === '' || $sw['abs']) ? '' : '/' . $sw['dir']);
if (preg_match('#^(.*?\\\\.php)(/.*)$#', $sw['to'], $sw['m'])) { $sw['to'] = $sw['m'][1]; $sw['info'] = $sw['m'][2]; }
if (is_dir($sw['base'] . '/' . $sw['to'])) $sw['to'] = rtrim($sw['to'], '/') . '/index.php';
$sw['run'] = $sw['base'] . '/' . ltrim($sw['to'], '/'); if (!is_file($sw['run'])) { http_response_code(404); echo 'Not found'; return true; }
if (strtolower(substr($sw['run'], -4)) !== '.php') { readfile($sw['run']); return true; }
$_SERVER['QUERY_STRING'] = $sw['q']; parse_str($sw['q'], $sw['get']); $_GET = $sw['get']; $_REQUEST = $_GET + $_POST + $_REQUEST;
$_SERVER['SCRIPT_FILENAME'] = $sw['run']; $_SERVER['SCRIPT_NAME'] = $_SERVER['PHP_SELF'] = substr($sw['run'], strlen($sw['root'])); if ($sw['info'] !== '') { $_SERVER['PATH_INFO'] = $sw['info']; $_SERVER['PHP_SELF'] .= $sw['info']; } else unset($_SERVER['PATH_INFO']);
chdir(dirname($sw['run'])); require $sw['run'];`;

const q = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;
const EXT = 'json ctype iconv tokenizer mbstring dom simplexml xml xmlreader xmlwriter curl fileinfo gd exif gettext intl bcmath calendar ftp gmp bz2 posix phar sockets soap xsl zip mysqlnd mysqli mysql pdo pdo_mysql sqlite3 pdo_sqlite pgsql pdo_pgsql mcrypt msgpack igbinary redis mongo mongodb tidy shmop sysvsem sysvshm sodium'.split(' ');
const LIBS = 'libxml2 libicu74 libzip4t64 libpq5 libonig5 libargon2-1 libpng16-16t64 libjpeg-turbo8 libfreetype6 libfontconfig1 libtiff6 libwebp7 libwebpmux3 libwebpdemux2 libxpm4 libheif1 libavif16 libimagequant0 libraqm0 libmcrypt4 libcurl4t64 libxslt1.1 libtidy5deb1 libsodium23 libreadline8t64 libedit2 libgmp10 libsasl2-2';
const INI = ['date.timezone=UTC', 'output_buffering=4096', 'short_open_tag=On', 'memory_limit=512M', 'upload_max_filesize=20M', 'post_max_size=25M', 'display_errors=Off', 'log_errors=On', 'error_reporting=E_ALL & ~E_DEPRECATED & ~E_STRICT & ~E_NOTICE & ~E_WARNING'];
const SOCK = ['mysql.default_socket=/tmp/mysql.sock', 'mysqli.default_socket=/tmp/mysql.sock', 'pdo_mysql.default_socket=/tmp/mysql.sock', 'session.save_path=/tmp'];

