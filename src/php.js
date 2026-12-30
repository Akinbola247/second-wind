// PHP projects: which PHP, which database, which folder is the site. The survey's facts go in, a first recipe comes out. No AI here.
import path from 'node:path';
import { mongoFor, mysqlFor, postgresFor, schemaFix } from './services.js';
import { nodeFor } from './recipe.js';

// [first day most projects had moved to it, line]. 5.4 is the oldest with a web server of its own, and runs most of what was written for 5.2 and 5.3.
export const PHP_BY_DATE = [
  ['2000-01-01', '5.4'],
  ['2014-03-01', '5.5'],
  ['2015-03-01', '5.6'],
  ['2016-06-01', '7.0'],
  ['2017-03-01', '7.1'],
  ['2018-03-01', '7.2'],
  ['2019-03-01', '7.3'],
  ['2020-03-01', '7.4'],
  ['2021-06-01', '8.0'],
  ['2022-04-01', '8.1'],
  ['2023-04-01', '8.2'],
  ['2024-04-01', '8.3'],
  ['2025-04-01', '8.4'],
];
export const PHPS = PHP_BY_DATE.map((x) => x[1]);
const num = (v) => Number(v);

/** Functions that only one line has decide first, then what the author wrote down, then the date. */
export function phpFor(date, { hint, old, floor } = {}) {
  let pick = PHPS[0];
  for (const [from, v] of PHP_BY_DATE) if (date >= from) pick = v;
  if (old) return num(pick) > 5.6 ? '5.6' : pick;
  const m = /([578])(?:\.(\d))?/.exec(hint || '');
  if (m) {
    const v = `${m[1]}.${m[2] || 0}`;
    if (/^\s*([~^=]|\d|v)/.test(hint) && !/\|\|?.*\d/.test(hint)) {
      if (m[1] === '5') return PHPS.includes(v) ? v : num(v) < 5.4 ? '5.4' : '5.6';
      const top = hint.trim()[0] === '^' ? PHPS.filter((x) => x[0] === m[1]).at(-1) : null;
      pick =
        PHPS.includes(v) && num(pick) < num(v)
          ? v
          : top && num(pick) > num(top)
            ? top
            : num(pick) >= num(v) && !/^\s*\d/.test(hint)
              ? pick
              : PHPS.includes(v)
                ? v
                : pick;
    } else if (num(pick) < num(v) && PHPS.includes(v)) pick = v;
  }
  return floor && num(pick) < num(floor) ? floor : pick;
}

const day = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
export function firstPhp(s, repoDate) {
  const p = s.php,
    date = p.date || s.codeDate || repoDate,
    why = [],
    services = [],
    fixes = [],
    env = {},
    root = p.root || '.',
    laravel = p.laravel && Number(p.laravel);
  const php = phpFor(date, { hint: p.hint?.version, old: p.old, floor: p.floor });
  why.push(
    `Code last changed ${date}, so PHP ${php}${p.old ? ` (it uses ${p.old}, which newer PHP has dropped)` : p.hint ? ` (${path.posix.basename(p.hint.from)} says ${p.hint.version})` : ''}`,
  );
  if (p.framework) why.push(`It is built on ${p.framework}`);
  if (p.composer)
    why.push(
      p.lock ? 'Package versions come from its own composer.lock' : `Packages as Packagist offered them on ${day(date, 3)}`,
    );
  if (p.db === 'mysql') {
    const v = mysqlFor(date);
    services.push(v);
    why.push(v.includes('@') ? `It talks to MySQL, so MySQL ${v.slice(6)} from the same era` : 'It talks to MySQL');
  }
  if (p.db === 'pgsql') {
    const v = postgresFor(date);
    services.push(`postgres@${v}`);
    why.push(`It talks to PostgreSQL, so PostgreSQL ${v} from the same era`);
  }
  if (p.mongo) {
    const v = mongoFor(date);
    services.push(`mongodb@${v}`);
    why.push(`It talks to MongoDB, so MongoDB ${v} from the same era`);
  }
  if (p.redis) {
    services.push('redis');
    why.push('It talks to Redis');
  }
  const sql = !!p.db && p.db !== 'sqlite',
    dotenv = laravel >= 5,
    databases = sql ? (p.databases.length ? p.databases.slice(0, 2) : dotenv ? ['app'] : []) : [],
    users = p.db === 'pgsql' ? p.users : [];
  if (databases.length)
    why.push(`Its settings name the database ${databases.join(', ')}, so ${databases.length > 1 ? 'they are' : 'it is'} created`);
  for (const { from, to } of p.samples)
    fixes.push({ why: `It ships ${from} for you to copy to ${to}`, sh: `cp -n '${from}' '${to}'`, setup: true });
  if (dotenv && sql)
    Object.assign(env, {
      DB_HOST: '127.0.0.1',
      DB_DATABASE: databases[0],
      DB_USERNAME: p.db === 'pgsql' ? 'postgres' : 'root',
      DB_PASSWORD: 'root',
    });
  if (dotenv && p.samples.some((x) => x.to === '.env'))
    fixes.push({ why: 'Laravel makes its own secret key', sh: 'old php artisan key:generate', setup: true });
  if (laravel && p.migrates) {
    if (p.db === 'sqlite' && p.sqlite)
      fixes.push({
        why: 'Its database is one file, which has to exist first',
        sh: `mkdir -p '${path.posix.dirname(p.sqlite)}' && touch '${p.sqlite}'`,
        setup: true,
      });
    fixes.push({
      why: 'Laravel creates its database tables',
      sh:
        laravel < 4
          ? 'old php artisan migrate:install || true; old php artisan migrate'
          : `old php artisan migrate --no-interaction${laravel >= 4.2 ? ' --force' : ''}`,
      setup: true,
    });
    if (p.seeds)
      fixes.push({
        why: 'Its own starting data is loaded',
        sh: 'old php artisan db:seed --no-interaction || echo "the starting data did not load"',
        setup: true,
      });
  } else fixes.push(...schemaFix(s, services, databases, root));
  if (p.rewrites) why.push('Its addresses are rewritten by Apache rules in .htaccess, so a small router follows the same rules');
  const native = [],
    node = p.mix && s.pkg ? nodeFor(date) : null,
    port = 8000,
    site = p.site === '.' ? '.' : `'${p.site}'`;
  return {
    recipe: {
      php,
      node,
      before: p.composer && !p.lock ? day(date, 3) : null,
      manager: 'npm',
      native,
      dropDev: false,
      composer: !!p.composer && !p.vendored,
      databases,
      users,
      hosts: (p.hosts || []).filter((h) => /^[a-z][\w-]*$/i.test(h) && h !== 'localhost'),
      add: [],
      services,
      dir: root,
      fixes,
      env,
      start: `php -S 0.0.0.0:${port} -t ${site} "$ROOT/router.php"`,
      port,
      home: true,
    },
    why,
  };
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
const EXT =
  'json ctype iconv tokenizer mbstring dom simplexml xml xmlreader xmlwriter curl fileinfo gd exif gettext intl bcmath calendar ftp gmp bz2 posix phar sockets soap xsl zip mysqlnd mysqli mysql pdo pdo_mysql sqlite3 pdo_sqlite pgsql pdo_pgsql mcrypt msgpack igbinary redis mongo mongodb tidy shmop sysvsem sysvshm sodium'.split(
    ' ',
  );
const LIBS =
  'libxml2 libicu74 libzip4t64 libpq5 libonig5 libargon2-1 libpng16-16t64 libjpeg-turbo8 libfreetype6 libfontconfig1 libtiff6 libwebp7 libwebpmux3 libwebpdemux2 libxpm4 libheif1 libavif16 libimagequant0 libraqm0 libmcrypt4 libcurl4t64 libxslt1.1 libtidy5deb1 libsodium23 libreadline8t64 libedit2 libgmp10 libsasl2-2';
const INI = [
  'date.timezone=UTC',
  'output_buffering=4096',
  'short_open_tag=On',
  'memory_limit=512M',
  'upload_max_filesize=20M',
  'post_max_size=25M',
  'display_errors=Off',
  'log_errors=On',
  'error_reporting=E_ALL & ~E_DEPRECATED & ~E_STRICT & ~E_NOTICE & ~E_WARNING',
];
const SOCK = [
  'mysql.default_socket=/tmp/mysql.sock',
  'mysqli.default_socket=/tmp/mysql.sock',
  'pdo_mysql.default_socket=/tmp/mysql.sock',
  'session.save_path=/tmp',
];

/** The runtime: that PHP, ready built, with the libraries it was built against in a folder of its own. */
export function phpRuntime(r) {
  const v = r.php,
    early = num(v) < 5.6,
    ini = `printf '%s\\n' "extension_dir=$E" ${[...INI, ...SOCK].map(q).join(' ')} > "$ROOT/php.ini"`,
    zstd =
      'command -v zstd >/dev/null || { sudo apt-get update -qq && sudo env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends zstd >/dev/null 2>&1; }',
    all = `for x in ${EXT.join(' ')}; do [ -f "$E/$x.so" ] && ! LD_LIBRARY_PATH="$L" ldd "$E/$x.so" | grep -q "not found" && echo "extension=$x.so" >> "$ROOT/php.ini"; done; true`,
    bin = (file) =>
      `printf '#!/bin/sh\\nLD_LIBRARY_PATH="%s" PHP_INI_SCAN_DIR= exec "%s" -c "%s" "$@"\\n' "$L" "${file}" "$ROOT/php.ini" > "$ROOT/php-bin/php"; chmod +x "$ROOT/php-bin/php"`;
  if (early)
    return [
      `echo "-- runtime: php ${v}"`,
      zstd,
      'sudo apt-get install -y -qq --no-install-recommends libpq5 libfreetype6 libxpm4 >/dev/null 2>&1 || true',
      '# It brings its own libraries. They go in a folder of their own, and nothing on this machine is replaced.',
      'mkdir -p "$ROOT/php/lib" "$ROOT/php-bin"',
      `curl -fsSL https://github.com/shivammathur/php5-ubuntu/releases/download/builds/php-${v}.tar.zst | tar --zstd -x -C "$ROOT/php"`,
      `D="$ROOT/php/php-${v}/deps"; V="$(. /etc/os-release; echo "$VERSION_ID")"; [ -d "$D/$V" ] || V=24.04; for d in "$D/$V"/*_amd64.deb "$D"/all/*_amd64.deb; do dpkg-deb -x "$d" "$ROOT/php/lib" 2>/dev/null || true; done`,
      `tar --zstd -xf "$ROOT/php/php-${v}/php-${v}-build.tar.zst" -C "$ROOT/php"; rm -rf "$ROOT/php/php-${v}"`,
      `L="$(find "$ROOT/php/lib" "$ROOT/php/${v}" -type d \\( -name x86_64-linux-gnu -o -name lib \\) | paste -sd:)"; E="$(ls -d "$ROOT"/php/${v}/lib/php/extensions/*/ | head -1)"`,
      ini,
      all,
      bin(`$ROOT/php/${v}/bin/php`),
    ];
  return [
    `echo "-- runtime: php ${v}"`,
    zstd,
    '# old names of time zones, such as PRC, moved to a package of their own',
    'sudo apt-get install -y -qq tzdata-legacy >/dev/null 2>&1 || true',
    '# Its libraries come from Ubuntu 24.04 and go in a folder of their own. Nothing on this machine is replaced.',
    'mkdir -p "$ROOT/apt/lists/partial" "$ROOT/apt/cache/archives/partial" "$ROOT/php" "$ROOT/php-bin"; : > "$ROOT/apt/status"',
    'echo "deb [signed-by=/usr/share/keyrings/ubuntu-archive-keyring.gpg] http://archive.ubuntu.com/ubuntu noble main universe" > "$ROOT/apt/sources.list"',
    'era() { apt-get -qq -o Dir::State="$ROOT/apt" -o Dir::State::status="$ROOT/apt/status" -o Dir::State::lists="$ROOT/apt/lists" -o Dir::Cache="$ROOT/apt/cache" -o Dir::Etc::sourcelist="$ROOT/apt/sources.list" -o Dir::Etc::sourceparts=- -o Dir::Etc::parts=- -o APT::Install-Recommends=false -o Debug::NoLocking=1 -o Acquire::Languages=none -o APT::Sandbox::User= -o APT::Update::Post-Invoke::= "$@" 2>/dev/null; }',
    `era update || true; era --download-only -y install ${LIBS} >/dev/null; (cd "$ROOT/apt/cache/archives" && era download libmcrypt-dev >/dev/null || true)`,
    'for d in "$ROOT"/apt/cache/archives/*.deb; do case "$(basename "$d")" in libc6_*|gcc-*|libgcc*|libstdc*|perl*|dpkg*|debconf*|libssl3*) ;; *) dpkg-deb -x "$d" "$ROOT/php";; esac; done; rm -rf "$ROOT/apt"',
    `curl -fsSL "https://github.com/shivammathur/php-builder/releases/download/${v}/php_${v}%2Bubuntu24.04.tar.zst" | tar --zstd -x -C "$ROOT/php"`,
    'L="$ROOT/php/usr/lib/x86_64-linux-gnu:$ROOT/php/lib/x86_64-linux-gnu"; E="$(ls -d "$ROOT"/php/usr/lib/php/20*/ | head -1)"',
    ...(v === '5.6'
      ? [
          '# this build left out two old extensions, so they are compiled from the source of the same PHP',
          'command -v gcc >/dev/null || sudo apt-get install -y -qq build-essential >/dev/null 2>&1',
          'mkdir -p "$ROOT/ext"; (cd "$ROOT/ext"; for f in mysql/php_mysql.c mysql/php_mysql.h mysql/php_mysql_structs.h mysql/mysql_mysqlnd.h mcrypt/mcrypt.c mcrypt/mcrypt_filter.c mcrypt/php_mcrypt.h mcrypt/php_mcrypt_filter.h; do mkdir -p "$(dirname "$f")"; curl -fsSL "https://raw.githubusercontent.com/php/php-src/php-5.6.40/ext/$f" -o "$f" & done; wait',
          '  I="$(ls -d "$ROOT"/php/usr/include/php/20*/)"; G="gcc -O2 -w -fpermissive -std=gnu11 -shared -fPIC -I$I -I${I}main -I${I}TSRM -I${I}Zend -I${I}ext -I$ROOT/php/usr/include"',
          '  $G -DCOMPILE_DL_MYSQL -DHAVE_MYSQL -DMYSQL_USE_MYSQLND mysql/php_mysql.c -o "$E/mysql.so"; $G -DCOMPILE_DL_MCRYPT -DHAVE_LIBMCRYPT -Imcrypt mcrypt/mcrypt.c mcrypt/mcrypt_filter.c -L"$ROOT/php/usr/lib/x86_64-linux-gnu" -l:libmcrypt.so.4 -o "$E/mcrypt.so")',
        ]
      : []),
    ini,
    all,
    bin(`$ROOT/php/usr/bin/php${v}`),
  ];
}

const COMPOSER = 'https://github.com/composer/composer/releases/download/';
export function phpPackages(r) {
  if (!r.composer && !r.add.length) return [];
  const L = [
    `curl -fsSL ${COMPOSER}${num(r.php) < 7.2 ? '2.2.25' : '2.8.12'}/composer.phar -o "$ROOT/composer.phar"; printf '#!/bin/sh\\nexec php "%s" "$@"\\n' "$ROOT/composer.phar" > "$ROOT/php-bin/composer"; chmod +x "$ROOT/php-bin/composer"`,
    'export COMPOSER_ALLOW_SUPERUSER=1 COMPOSER_MEMORY_LIMIT=-1 COMPOSER_NO_AUDIT=1',
    '# the address GitHub rations is swapped for the one it does not',
    "[ -f composer.lock ] && sed -i -E 's#https://api.github.com/repos/([^/]+/[^/]+)/zipball/#https://codeload.github.com/\\1/legacy.zip/#' composer.lock || true",
  ];
  if (r.drop.length)
    L.push(`old composer remove --no-update --no-interaction ${r.drop.map(q).join(' ')} >/dev/null 2>&1 || true`);
  if (r.before)
    L.push(
      'cat > "$ROOT/packagist-asof.mjs" <<\'ASOF\'',
      PACKAGES_ASOF,
      'ASOF',
      `node "$ROOT/packagist-asof.mjs" ${r.before} 8097 & ASOF_PID=$!; trap 'kill $ASOF_PID 2>/dev/null || true' EXIT`,
      'for i in $(seq 1 40); do (exec 3<>/dev/tcp/127.0.0.1/8097) 2>/dev/null && break; sleep 0.25; done',
      'old composer config secure-http false; old composer config repo.packagist false; old composer config repo.asof composer http://127.0.0.1:8097',
    );
  const flags = `--no-interaction --no-scripts --ignore-platform-reqs${r.dropDev ? ' --no-dev' : ''}`;
  L.push(
    `{ ${r.add.length ? `old composer require ${flags.replace(' --no-dev', ' --update-no-dev')} ${r.add.map(q).join(' ')}` : `old composer install ${flags}`} > "$ROOT/composer.log" 2>&1; } || { tail -n 40 "$ROOT/composer.log"; exit 1; }`,
  );
  if (r.before) L.push('git checkout -q composer.json 2>/dev/null || true');
  L.push('old composer run-script post-autoload-dump --no-interaction >/dev/null 2>&1 || true');
  return L;
}
/** Packagist as it was on a day: the same answers, without the versions tagged later. */
export const PACKAGES_ASOF = `// Packagist as it was on a day. Usage: node packagist-asof.mjs DATE PORT
import http from 'node:http';
const [day, port] = process.argv.slice(2);
http.createServer(async (q, s) => { try { s.setHeader('content-type', 'application/json');
  if (q.url === '/packages.json') return s.end(JSON.stringify({ packages: [], 'metadata-url': '/p2/%package%.json' }));
  const r = await fetch('https://repo.packagist.org' + q.url); if (!r.ok) { s.writeHead(r.status); return s.end('{}'); }
  const d = await r.json(); for (const [name, list] of Object.entries(d.packages || {})) {
    // Each entry only says what changed since the one before, so they are spelled out first.
    let now = {}; const full = list.map((v) => { now = { ...now, ...v }; for (const k of Object.keys(now)) if (now[k] === '__unset') delete now[k]; return { ...now }; }), then = full.filter((v) => /dev/.test(v.version) || !v.time || v.time.slice(0, 10) <= day);
    for (const v of then) if (v.dist && v.dist.url) v.dist = { ...v.dist, url: v.dist.url.replace(/^https:\\/\\/api\\.github\\.com\\/repos\\/([^/]+\\/[^/]+)\\/zipball\\//, 'https://codeload.github.com/$1/legacy.zip/') };
    d.packages[name] = then.some((v) => !/dev/.test(v.version)) || !full.length ? then : full.slice(-1); }
  delete d.minified; s.end(JSON.stringify(d));
} catch (e) { s.writeHead(502); s.end(JSON.stringify({ error: e.message })); } }).listen(Number(port), '127.0.0.1');`;

export const routerLines = ['cat > "$ROOT/router.php" <<\'ROUTER\'', ROUTER, 'ROUTER'];
/** The control: what anyone would do today. */
export const phpUntouched = (r) => [
  'command -v php >/dev/null || { sudo apt-get update -qq; sudo env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends php-cli php-mysql php-pgsql php-sqlite3 php-xml php-mbstring php-curl php-gd php-zip php-intl unzip >/dev/null 2>&1; }',
  `mkdir -p "$ROOT/ini"; printf '%s\\n' ${SOCK.filter((x) => !x.startsWith('mysql.'))
    .map(q)
    .join(' ')} > "$ROOT/ini/sockets.ini"; export PHP_INI_SCAN_DIR=":$ROOT/ini"`,
  ...(r.composer
    ? [
        `curl -fsSL ${COMPOSER}2.8.12/composer.phar -o "$ROOT/composer.phar"; COMPOSER_ALLOW_SUPERUSER=1 php "$ROOT/composer.phar" install --no-interaction > "$ROOT/install.log" 2>&1; echo "install exit $?"; grep -m6 -iE "problem|error|requires|your lock file" "$ROOT/install.log"`,
      ]
    : []),
];
