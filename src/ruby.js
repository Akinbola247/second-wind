// Ruby projects: which Ruby, which gems, how it starts. The survey's facts go in, a first recipe comes out. No AI here.
import path from 'node:path';
import { MYSQL, mongoFor, mysqlFor, postgresFor } from './services.js';
import { nodeFor } from './recipe.js';

// [first day most projects had moved to it, last release of the line, the Ubuntu its ready-built copy was made on]
export const RUBY_BY_DATE = [
  ['2008-01-01', '1.9.3-p551', '22.04'],
  ['2013-06-01', '2.0.0-p648'],
  ['2014-03-01', '2.1.9'],
  ['2015-03-01', '2.2.10'],
  ['2016-03-01', '2.3.8'],
  ['2017-04-01', '2.4.10'],
  ['2018-04-01', '2.5.9'],
  ['2019-04-01', '2.6.10'],
  ['2020-04-01', '2.7.8'],
  ['2021-06-01', '3.0.7'],
  ['2022-04-01', '3.1.7'],
  ['2023-04-01', '3.2.9'],
  ['2024-04-01', '3.3.9'],
  ['2025-04-01', '3.4.6'],
];
export const RUBIES = RUBY_BY_DATE.map((x) => x[1]);
const line = (v) => Number(v.split('.')[0]) * 100 + Number(v.split('.')[1] || 0),
  inLine = (n) => RUBIES.find((v) => line(v) === n);
// The newest Ruby each Rails still runs on. Later ones removed things it uses.
const RAILS_TOP = [
  ['3.2', 109],
  ['4.0', 201],
  ['4.2', 203],
  ['5.0', 204],
  ['5.2', 206],
  ['6.1', 207],
  ['7.0', 300],
  ['7.1', 302],
];
const older = (a, b) => {
  const x = a.split('.').map(Number),
    y = b.split('.').map(Number);
  return x[0] !== y[0] ? x[0] < y[0] : (x[1] || 0) < (y[1] || 0);
};

/** What the author wrote down wins, then the date, held back to what its Rails can run on. */
export function rubyFor(date, { hint, rails } = {}) {
  const m = /(\d)\.(\d+)/.exec(hint || '');
  if (m) return inLine(line(m[0])) || (line(m[0]) < 109 ? RUBIES[0] : RUBIES.at(-1));
  let pick = RUBIES[0];
  for (const [from, v] of RUBY_BY_DATE) if (date >= from) pick = v;
  const top = rails && RAILS_TOP.find(([v]) => older(rails, v))?.[1];
  return top && line(pick) > top ? inLine(top) : pick;
}

// What a gem with C parts needs from the system to be compiled.
const LIBS = {
  pg: 'libpq-dev',
  sqlite3: 'libsqlite3-dev',
  'sqlite3-ruby': 'libsqlite3-dev',
  do_sqlite3: 'libsqlite3-dev',
  'dm-sqlite-adapter': 'libsqlite3-dev',
  'dm-postgres-adapter': 'libpq-dev',
  do_postgres: 'libpq-dev',
  mysql2: 'libmariadb-dev libmariadb-dev-compat',
  mysql: 'libmariadb-dev libmariadb-dev-compat',
  rmagick: 'libmagickwand-dev',
  ffi: 'libffi-dev',
  curb: 'libcurl4-openssl-dev',
  charlock_holmes: 'libicu-dev',
  nokogiri: 'libxml2-dev libxslt1-dev',
  'ruby-vips': 'libvips-dev',
};
// Groups a visitor never needs. The project runs the way its author ran it at home.
const WITHOUT = 'production:staging:test:doc';

export function firstRuby(s, repoDate) {
  const r = s.rb,
    date = r.date || s.codeDate || repoDate,
    why = [],
    gems = new Set([...r.gems, ...Object.keys(r.locked)]),
    has = (...n) => n.some((k) => gems.has(k)),
    rails = r.locked.rails || r.rails || null,
    modern = rails && !older(rails, '3.0');
  // RubyGems took over at the end of 2009. What it knows about earlier days is not reliable.
  const gemDay = day(date < '2010-01-01' ? '2010-01-01' : date, 3),
    ruby = rubyFor(date, { hint: r.hint?.version, rails });
  why.push(
    `Code last changed ${date}, so Ruby ${ruby.replace(/-p\d+$/, '')}${r.hint ? ` (${path.posix.basename(r.hint.from)} says ${r.hint.version})` : ''}`,
  );
  if (rails) why.push(`It is a Rails ${rails} app`);
  if (r.bare)
    why.push(
      `It never wrote down its packages. Its code loads ${r.gems.join(', ')}, so ${r.gems.length > 1 ? 'those are' : 'that is'} installed`,
    );
  why.push(r.hasLock ? 'Package versions come from its own Gemfile.lock' : `Packages as RubyGems offered them on ${gemDay}`);
  const word = (v) => !!v && /^\w[\w-]*$/.test(v),
    services = [],
    fixes = [],
    env = { LANG: 'C.UTF-8', BUNDLE_WITHOUT: WITHOUT },
    db = r.db || {};
  const adapter =
    db.adapter ||
    (!rails &&
      r.link &&
      {
        postgres: 'postgresql',
        postgresql: 'postgresql',
        mysql: 'mysql2',
        mysql2: 'mysql2',
        sqlite: 'sqlite3',
        sqlite3: 'sqlite3',
      }[r.link.kind]) ||
    (r.migrates
      ? has('pg') && !has('sqlite3')
        ? 'postgresql'
        : has('mysql2') && !has('sqlite3')
          ? 'mysql2'
          : has('sqlite3')
            ? 'sqlite3'
            : null
      : null);
  if (/^postg/.test(adapter || '')) {
    const v = postgresFor(date);
    services.push(`postgres@${v}`);
    why.push(`It talks to PostgreSQL, so PostgreSQL ${v} from the same era`);
  } else if (/^mysql/.test(adapter || '')) {
    const v = mysqlFor(date);
    services.push(v);
    why.push(v.includes('@') ? `It talks to MySQL, so MySQL ${v.slice(6)} from the same era` : 'It talks to MySQL');
  }
  // Old Rubies load every library into one shared space, and MySQL's client has names in common with OpenSSL. First come, first served.
  if (/^mysql/.test(adapter || '') && line(ruby) < 301) env.RUBYOPT = '-ropenssl';
  if (has('mongoid', 'mongo_mapper', 'mongo') || r.link?.kind === 'mongodb') {
    const v = mongoFor(date);
    services.push(`mongodb@${v}`);
    why.push(`It talks to MongoDB, so MongoDB ${v} from the same era`);
  }
  if (has('redis', 'sidekiq', 'resque', 'redis-rails')) {
    services.push('redis');
    why.push('It talks to Redis');
  }
  const sql = services.some((x) => /^(postgres|mysql)/.test(x));
  // Settings everybody had to write for themselves.
  for (const { from, to } of r.samples)
    fixes.push({ why: `It ships ${from} for you to copy to ${to}`, sh: `cp -n '${from}' '${to}'`, setup: true });
  if (r.migrates && !db.file && adapter && (rails || !r.link) && !r.samples.some((x) => x.to === 'config/database.yml'))
    fixes.push({
      why: 'It never says which database it wants, so its settings file is written',
      sh: `printf 'development:\\n  adapter: ${adapter}\\n  database: ${adapter === 'sqlite3' ? 'db/development.sqlite3' : 'app_development'}\\n' > config/database.yml`,
      setup: true,
    });
  const rake = 'old bundle exec rake';
  if (r.webpacker)
    fixes.push({
      why: 'Its browser packages are installed',
      sh: 'old npx -y yarn@1.22.22 install --ignore-engines --non-interactive --network-timeout 60000',
      setup: true,
    });
  if (r.rakefile && r.migrates && adapter) {
    if (rails || !r.link)
      fixes.push({
        why: r.schema ? 'Rails creates its database from the schema in the repo' : 'Rails creates its database',
        sh: `${rake} db:create${r.schema ? ` db:${r.schema}:load` : ' db:migrate'}`,
        setup: true,
      });
    else fixes.push({ why: 'Its own rake task creates the tables', sh: `${rake} db:migrate`, setup: true });
    if (r.seeds)
      fixes.push({
        why: 'Its own starting data is loaded',
        sh: `${rake} db:seed || echo "the starting data did not load"`,
        setup: true,
      });
  }
  // Early versions of this gem forgot to say that they need ActiveRecord itself.
  if (r.bare && has('sinatra-activerecord') && !has('activerecord')) {
    r.gems.push('activerecord', 'rake');
    gems.add('activerecord');
  }
  // Nobody wrote down the database driver either.
  if (r.bare && adapter) {
    const kind = { postgresql: 'postgres', mysql2: 'mysql', sqlite3: 'sqlite' }[adapter],
      old = date < '2010-07-01';
    for (const g of has('dm-core', 'data_mapper')
      ? [old ? { postgres: 'do_postgres', mysql: 'do_mysql', sqlite: 'do_sqlite3' }[kind] : `dm-${kind}-adapter`]
      : [{ postgres: 'pg', mysql: 'mysql2', sqlite: 'sqlite3' }[kind]])
      if (g && !has(g)) {
        r.gems.push(g);
        gems.add(g);
      }
  }
  // Ruby 1.8 looked for a project's own files in the current folder. Later ones do not.
  if (!rails && r.local) env.RUBYLIB = '.';
  // A JavaScript engine compiled into Ruby, only used to build scripts. Node does the same job.
  const drop = has('therubyracer') && !has('less', 'less-rails') ? ['therubyracer', 'libv8'] : [];
  if (drop.length) why.push('therubyracer no longer compiles. It only builds scripts, and Node does that instead');
  const native = [
    ...new Set(
      Object.keys(LIBS)
        .filter((g) => has(g) && !(sql === false && /^(pg|mysql2?|do_postgres)$/.test(g) && r.production.includes(g)))
        .flatMap((g) => LIBS[g].split(' ')),
    ),
  ];
  const node = r.webpacker ? nodeFor(date) : null;
  if (node) {
    why.push(`Its pages are built with webpack, so Node ${node} comes along`);
  }
  const direct = r.entry && (r.bare || !r.config),
    port = rails ? 3000 : direct ? 4567 : 9292;
  const start = rails
    ? `rm -f tmp/pids/server.pid; exec bundle exec ${modern ? 'rails server' : 'ruby script/server'} -b 0.0.0.0 -p ${port}`
    : direct
      ? `bundle exec ruby ${r.entry}${(r.locked.sinatra || (gemDay < '2010-03-23' ? '0.9' : '1')).startsWith('0') && !r.hasLock ? '' : ' -o 0.0.0.0'} -p ${port}`
      : `bundle exec rackup -o 0.0.0.0 -p ${port} config.ru`;
  return {
    recipe: {
      ruby,
      node,
      before: r.hasLock ? null : gemDay,
      manager: 'npm',
      native,
      drop,
      bare: !!r.bare,
      add: r.bare ? r.gems : [],
      services,
      databases:
        sql && word(rails ? !r.rakefile && db.database : db.database || r.link?.name) ? [db.database || r.link.name] : [],
      users: sql && word(db.username || (!rails && r.link?.user)) ? [db.username || r.link.user] : [],
      hosts: sql && db.host && !/^(localhost|[\d.]+)$/.test(db.host) && /^[a-z][\w-]*$/i.test(db.host) ? [db.host] : [],
      dir: r.root,
      fixes,
      env,
      start,
      port,
      home: true,
    },
    why,
  };
}
const day = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);

/** Gems that have been withdrawn since the lock file was written. The nearest later version takes their place. */
export async function gemCheck(locked, { fetchImpl = fetch } = {}) {
  const swaps = [],
    notes = [],
    num = (v) => v.split('.').map((x) => (/^\d+$/.test(x) ? Number(x) : -1)),
    cmp = (a, b) => {
      const x = num(a),
        y = num(b);
      for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
      return 0;
    };
  const names = Object.entries(locked).filter(([n]) => /^[\w.-]+$/.test(n));
  for (let i = 0; i < names.length; i += 25)
    await Promise.all(
      names.slice(i, i + 25).map(async ([n, v]) => {
        let text;
        try {
          const r = await fetchImpl(`https://index.rubygems.org/info/${n}`);
          if (!r.ok) return;
          text = await r.text();
        } catch {
          return;
        }
        const have = [
          ...new Set(
            text
              .split('\n')
              .map((l) => l.split(' ')[0].split('-')[0])
              .filter((x) => /^\d/.test(x)),
          ),
        ];
        if (!have.length || have.includes(v)) return;
        const next = have.filter((x) => cmp(x, v) > 0 && !/[a-z]/i.test(x)).sort(cmp)[0];
        if (next) {
          swaps.push([n, v, next]);
          notes.push(`${n} ${v} was withdrawn from RubyGems, so ${next} takes its place`);
        }
      }),
    );
  return { swaps, notes };
}

/** RubyGems as it was on a day. It answers the question old bundlers ask: which versions of these gems exist, and what do they need? */
export const GEMS_ASOF = `// RubyGems as it was on a day. Usage: node rubygems-asof.mjs DATE PORT
import http from 'node:http';
const [day, port] = process.argv.slice(2), known = new Map();
const versions = (name) => { if (!known.has(name)) known.set(name, (async () => {
  const r = await fetch('https://index.rubygems.org/info/' + name); if (!r.ok) return [];
  const all = (await r.text()).split('\\n').filter((l) => /^\\d/.test(l)).map((l) => { const [a, rest = ''] = l.split('|'), [v, ...d] = a.split(' '), [number, ...p] = v.split('-'); return { name, number, platform: p.join('-') || 'ruby', at: (/created_at:([\\d-]{10})/.exec(rest) || [])[1] || '9', dependencies: d.join(' ').split(',').filter(Boolean).map((x) => { const i = x.indexOf(':'); return [x.slice(0, i), x.slice(i + 1).split('&').join(', ')]; }) }; }).filter((v) => v.platform === 'ruby' || v.platform === 'x86_64-linux');
  const then = all.filter((v) => v.at <= day); if (then.length || !all.length) return then;
  const first = all.map((v) => v.at).sort()[0]; return all.filter((v) => v.at === first); // it only moved here later: the first upload is the closest there is
})()); return known.get(name); };
// Ruby's own binary format, as far as a list of versions needs it.
const long = (n) => n === 0 ? [0] : n < 123 ? [n + 5] : n < 256 ? [1, n] : n < 65536 ? [2, n & 255, n >> 8] : [3, n & 255, (n >> 8) & 255, n >> 16];
const dump = (list) => { const out = [Buffer.from([4, 8])], syms = [], put = (...b) => out.push(Buffer.from(b)), str = (s) => { const b = Buffer.from(s); put(34, ...long(b.length)); out.push(b); }, sym = (s) => { const i = syms.indexOf(s); if (i >= 0) return put(59, ...long(i)); syms.push(s); put(58, ...long(s.length)); out.push(Buffer.from(s)); };
  put(91, ...long(list.length)); for (const v of list) { put(123, ...long(4)); for (const k of ['name', 'number', 'platform']) { sym(k); str(v[k]); } sym('dependencies'); put(91, ...long(v.dependencies.length)); for (const [n, r] of v.dependencies) { put(91, ...long(2)); str(n); str(r); } } return Buffer.concat(out); };
http.createServer(async (q, s) => { const u = new URL(q.url, 'http://x'); try {
  if (u.pathname === '/api/v1/dependencies') { const names = (u.searchParams.get('gems') || '').split(',').filter(Boolean); return s.end(names.length ? dump((await Promise.all(names.map(versions))).flat()) : ''); }
  if (!/^\\/(gems|quick)\\//.test(u.pathname)) { s.writeHead(404); return s.end(); }
  const r = await fetch('https://rubygems.org' + u.pathname); s.writeHead(r.status); s.end(Buffer.from(await r.arrayBuffer()));
} catch (e) { s.writeHead(502); s.end(e.message); } }).listen(Number(port), '127.0.0.1');`;

const q = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;
/** The runtime: that Ruby, ready built, at the address it was built for. */
export function rubyRuntime(r) {
  const at = RUBY_BY_DATE.find((x) => x[1] === r.ruby),
    v = r.ruby;
  return [
    `echo "-- runtime: ruby ${v}"`,
    `mkdir -p "$ROOT/ruby" && curl -fsSL https://github.com/ruby/ruby-builder/releases/download/toolcache/ruby-${v}-ubuntu-${at[2] || '24.04'}.tar.gz | tar xz -C "$ROOT/ruby" --strip-components=1`,
    `sudo mkdir -p /opt/hostedtoolcache/Ruby/${v} && sudo ln -sfn "$ROOT/ruby" /opt/hostedtoolcache/Ruby/${v}/x64`,
  ];
}
const GIT = [
  '# the old git:// addresses were switched off in 2022',
  'export GIT_CONFIG_COUNT=2 GIT_CONFIG_KEY_0=url.https://github.com/.insteadOf GIT_CONFIG_VALUE_0=git://github.com/ GIT_CONFIG_KEY_1=url.https://github.com/.insteadOf GIT_CONFIG_VALUE_1=git@github.com:',
];
export function rubyPackages(r) {
  const n = line(r.ruby),
    L = [],
    own = n < 301,
    sqlGem = r.native.some((x) => x.startsWith('libmariadb')),
    my = own && sqlGem ? r.services.find((x) => x.startsWith('mysql@'))?.slice(6) || '5.7.42' : null,
    libs = [
      'build-essential',
      'zlib1g-dev',
      'libyaml-dev',
      'libgmp-dev',
      ...r.native.filter((x) => !my || !x.startsWith('libmariadb')),
    ];
  L.push(
    `dpkg -s ${libs.join(' ')} >/dev/null 2>&1 || { sudo apt-get update -qq && sudo env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends ${libs.join(' ')} >/dev/null 2>&1; }`,
  );
  // Compilers have grown stricter since. These ask for the older rules, unless a gem sets its own.
  // Old Rubies carry their own OpenSSL. A gem linked to the system's newer one would crash them, so gems get the same copy.
  L.push(
    'mkdir -p "$ROOT/tools"',
    `for c in "gcc gnu11" "g++ gnu++${n < 207 ? '14' : '17'}"; do set -- $c; printf '#!/bin/sh\\nS=%s; X=; Y=; [ -d "$S/include" ] && X="-I$S/include -L$S/lib" && Y="-Wl,-rpath,$S/lib"\\nexec /usr/bin/%s -std=%s $X "$@" -w -fpermissive -U_GLIBCXX_ASSERTIONS -D_GLIBCXX_NO_ASSERTIONS -U_FORTIFY_SOURCE -Wl,-Bsymbolic-functions $Y\\n' "$ROOT/ruby/openssl" $1 $2 > "$ROOT/tools/$1"; chmod +x "$ROOT/tools/$1"; done; set --`,
  );
  // Old MySQL gems only know Oracle's own client library, not today's MariaDB one.
  if (my)
    L.push(
      'mkdir -p "$ROOT/mysql-client"',
      `for d in libmysqlclient-dev libmysqlclient${my < '5.7' ? 18 : 20}; do curl -fsSL "https://repo.mysql.com/apt/debian/pool/mysql-${my.slice(0, 3)}/m/mysql-community/\${d}_${MYSQL[my]}_amd64.deb" -o "$ROOT/client.deb"; dpkg-deb -x "$ROOT/client.deb" "$ROOT/mysql-client"; done`,
      'C="$ROOT/mysql-client/usr"; sed -i "s# -w -fpermissive# -w -fpermissive -Wl,-rpath,$C/lib/x86_64-linux-gnu#" "$ROOT/tools/gcc"; M="--with-mysql-include=$C/include/mysql --with-mysql-lib=$C/lib/x86_64-linux-gnu"; export BUNDLE_BUILD__MYSQL2="$M" BUNDLE_BUILD__MYSQL="$M"',
    );
  L.push('export LANG=C.UTF-8 SSL_CERT_FILE=/etc/ssl/certs/ca-certificates.crt BUNDLE_WITHOUT=' + WITHOUT, ...GIT);
  if (r.bare) L.push(`[ -f Gemfile ] || printf ${q("source 'https://rubygems.org'\\n")} > Gemfile`);
  L.push(
    '# the exact patch release does not matter, and bundler would refuse this one',
    'sed -i -E \'/^[[:space:]]*ruby[[:space:](]/d; s#http://rubygems.org#https://rubygems.org#; s#^([[:space:]]*source[[:space:](]+):(rubygems|rubyforge|gemcutter)#\\1"https://rubygems.org"#\' Gemfile',
    "[ -f Gemfile.lock ] && sed -i -E '/^RUBY VERSION/,/^$/d; s#http://rubygems.org#https://rubygems.org#' Gemfile.lock",
  );
  for (const [g, from, to] of r.swaps)
    L.push(`sed -i -E 's/^(    ${g.replace(/\./g, '\\.')}) \\(${from.replace(/\./g, '\\.')}\\)/\\1 (${to})/' Gemfile.lock`);
  if (r.drop.length) L.push(`sed -i -E ${q(`/^[[:space:]]*gem[[:space:](]+['"](${r.drop.join('|')})['"]/d`)} Gemfile`);
  for (const a of r.add) {
    const [g, v] = a.split(/@|:(?=\d)/);
    L.push(
      `sed -i -E ${q(`/^[[:space:]]*gem[[:space:](]+['"]${g}['"]/d`)} Gemfile; echo ${q(`gem '${g}'${v ? `, '${v}'` : ''}`)} >> Gemfile`,
    );
  }
  const bundler = n < 206 ? '1.17.3' : n < 300 ? '2.1.4' : null;
  if (bundler)
    L.push(
      `B=$(sed -n '/^BUNDLED WITH/{n;s/ //g;p;}' Gemfile.lock 2>/dev/null || true); case "$B" in 2*) B=${n < 203 ? '1.17.3' : n < 300 ? '2.1.4' : bundler};; *) B=1.17.3;; esac; sed -i '/^BUNDLED WITH/,$d' Gemfile.lock 2>/dev/null || true`,
      `curl -fsSL "https://rubygems.org/downloads/bundler-$B.gem" -o "$ROOT/bundler.gem"; old gem install --local "$ROOT/bundler.gem" --force ${n < 206 ? '--no-rdoc --no-ri' : '--no-document'} >/dev/null 2>&1`,
    );
  if (r.before)
    L.push(
      'cat > "$ROOT/rubygems-asof.mjs" <<\'ASOF\'',
      GEMS_ASOF,
      'ASOF',
      `node "$ROOT/rubygems-asof.mjs" ${r.before} 8098 & ASOF_PID=$!; trap 'kill $ASOF_PID 2>/dev/null || true' EXIT`,
      'for i in $(seq 1 40); do (exec 3<>/dev/tcp/127.0.0.1/8098) 2>/dev/null && break; sleep 0.25; done',
      "sed -i 's#https://rubygems.org#http://127.0.0.1:8098#' Gemfile",
    );
  L.push(
    `(export PATH="$ROOT/tools:$PATH" MAKEFLAGS=-j8; old bundle install --jobs 8 --retry 3 > "$ROOT/bundle.log" 2>&1) || { grep -nE "rror|cannot|not found|Could not" "$ROOT/bundle.log" | head -12 || true; tail -n 30 "$ROOT/bundle.log"; exit 1; }`,
    'tail -n 2 "$ROOT/bundle.log"',
    ...(r.before ? ["sed -i 's#http://127.0.0.1:8098#https://rubygems.org#' Gemfile Gemfile.lock"] : []),
  );
  return L;
}
/** The control: what anyone would do today. */
export const rubyUntouched = (r) => [
  ...(r.native.length
    ? [
        `sudo apt-get update -qq; sudo env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends ${r.native.join(' ')} >/dev/null 2>&1`,
      ]
    : []),
  ...(r.bare
    ? [`printf ${q("source 'https://rubygems.org'\\n" + r.add.map((a) => `gem '${a.split('@')[0]}'\\n`).join(''))} > Gemfile`]
    : []),
  'export LANG=C.UTF-8; bundle install --jobs 8 > "$ROOT/install.log" 2>&1; echo "install exit $?"; grep -m6 -iE "error|could not|but your" "$ROOT/install.log"',
];
