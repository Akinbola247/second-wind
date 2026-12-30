// Python projects: which Python, which packages, how it starts. The survey's facts go in, a first recipe comes out. No AI here.
import path from 'node:path';
import { mongoFor, mysqlFor, postgresFor, schemaFix } from './services.js';

export const PYTHON_BY_DATE = [
  // [first day most projects had moved to it, line]
  ['2008-01-01', '2.7'],
  ['2016-09-01', '3.5'],
  ['2017-06-01', '3.6'],
  ['2018-12-01', '3.7'],
  ['2020-03-01', '3.8'],
  ['2021-03-01', '3.9'],
  ['2022-04-01', '3.10'],
  ['2023-04-01', '3.11'],
  ['2024-04-01', '3.12'],
  ['2025-04-01', '3.13'],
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

// Import name to package name, for projects that never wrote their packages down.
const PIP = {
  yaml: 'PyYAML',
  PIL: 'Pillow',
  Image: 'Pillow',
  MySQLdb: 'MySQL-python',
  psycopg2: 'psycopg2',
  web: 'web.py',
  bs4: 'beautifulsoup4',
  BeautifulSoup: 'BeautifulSoup',
  cv2: 'opencv-python',
  sklearn: 'scikit-learn',
  dateutil: 'python-dateutil',
  flask_sqlalchemy: 'Flask-SQLAlchemy',
  flask_login: 'Flask-Login',
  flask_wtf: 'Flask-WTF',
  flask_script: 'Flask-Script',
  flask_socketio: 'Flask-SocketIO',
  socketio: 'python-socketio',
  wtforms: 'WTForms',
  memcache: 'python-memcached',
  dotenv: 'python-dotenv',
  jwt: 'PyJWT',
  markdown: 'Markdown',
  Crypto: 'pycrypto',
  gridfs: 'pymongo',
  bson: 'pymongo',
  rest_framework: 'djangorestframework',
  south: 'South',
  corsheaders: 'django-cors-headers',
  crispy_forms: 'django-crispy-forms',
  sqlalchemy: 'SQLAlchemy',
  jinja2: 'Jinja2',
  werkzeug: 'Werkzeug',
  docutils: 'docutils',
  cherrypy: 'CherryPy',
  attr: 'attrs',
  serial: 'pyserial',
  zmq: 'pyzmq',
};
const STD = new Set(
  '__future__ __builtin__ abc argparse array ast asyncio atexit base64 binascii bisect builtins calendar cgi cgitb cmd code codecs collections colorsys concurrent configparser ConfigParser contextlib Cookie cookielib copy copy_reg cPickle cProfile csv cStringIO ctypes curses dataclasses datetime dbm decimal difflib dis distutils doctest email encodings enum errno fcntl filecmp fileinput fnmatch fractions ftplib functools gc getopt getpass gettext glob grp gzip hashlib heapq hmac html HTMLParser htmlentitydefs http httplib imaplib imghdr imp importlib inspect io ipaddress itertools json keyword linecache locale logging lzma mailbox marshal math md5 mimetypes mmap multiprocessing netrc numbers operator optparse os parser pathlib pdb pickle pipes pkgutil platform plistlib poplib posixpath pprint profile pstats pwd py_compile pydoc Queue queue quopri random re readline resource sched secrets select selectors sets shelve shlex shutil signal site smtpd smtplib SocketServer socket socketserver sqlite3 ssl stat statistics string StringIO stringprep struct subprocess symtable sys sysconfig syslog tarfile telnetlib tempfile termios textwrap thread threading time timeit Tkinter tkinter token tokenize trace traceback tty types typing unicodedata unittest urllib urllib2 urlparse uu uuid venv warnings wave weakref webbrowser winreg wsgiref xml xmlrpclib xmlrpc zipfile zipimport zlib zoneinfo pkg_resources setuptools UserDict UserList UserString commands dummy_thread dummy_threading exceptions user sgmllib whichdb anydbm dbhash gdbm popen2 new xdrlib robotparser mimetools rfc822 BaseHTTPServer SimpleHTTPServer CGIHTTPServer _winreg sre'.split(
    ' ',
  ),
);
export const fromImports = (imports, own) =>
  [
    ...new Set(
      imports
        .filter((n) => !STD.has(n) && !own.includes(n))
        .map((n) => PIP[n] || (/^flask_\w+$/.test(n) ? n.replace(/_/g, '-') : n)),
    ),
  ].filter((n) => /^[\w.-]+$/.test(n));

// Packages with C parts. They come ready built, because compiling them needs libraries of their own time.
const C_ALWAYS = {
  'mysql-python': 'mysql-python',
  mysqlclient: 'mysqlclient',
  psycopg2: 'psycopg2',
  pycrypto: 'pycrypto',
  'python-ldap': 'python-ldap',
  pylibmc: 'pylibmc',
  uwsgi: 'uwsgi',
  pygraphviz: 'pygraphviz',
};
const C_EARLY = {
  ...C_ALWAYS,
  'psycopg2-binary': 'psycopg2',
  pillow: 'pillow',
  pil: 'pillow',
  lxml: 'lxml',
  numpy: 'numpy',
  scipy: 'scipy',
  pandas: 'pandas',
  matplotlib: 'matplotlib',
  'scikit-learn': 'scikit-learn',
  gevent: 'gevent',
  greenlet: 'greenlet',
  cffi: 'cffi',
  cryptography: 'cryptography',
  bcrypt: 'bcrypt',
  'py-bcrypt': 'py-bcrypt',
  pyzmq: 'pyzmq',
  ujson: 'ujson',
  cython: 'cython',
  twisted: 'twisted',
  regex: 'regex',
};
const plain = (n) => n.toLowerCase().replace(/_/g, '-');

export function firstPython(s, repoDate, repoName = '') {
  const p = s.py,
    date = p.date || s.codeDate || repoDate,
    why = [],
    root = p.root || '.',
    rel = (f) => path.posix.relative(root, f);
  const python = pythonFor(date, { hint: p.hint?.version, py2: p.py2, floor: p.floor });
  why.push(
    `Code last changed ${date}, so Python ${python}${p.hint ? ` (${path.posix.basename(p.hint.from)} says ${p.hint.version})` : p.py2 ? ' (it is written in Python 2)' : ''}`,
  );
  const files = p.requirements.map(rel),
    listed = p.listed.map(plain);
  const loose = !files.length && !p.project ? fromImports(p.imports, p.modules) : [];
  if (loose.length)
    why.push(
      `It never wrote down its packages. Its code loads ${loose.join(', ')}, so ${loose.length > 1 ? 'those are' : 'that is'} installed`,
    );
  const all = new Set([...listed, ...loose.map(plain), ...p.imports.map((n) => plain(PIP[n] || n))]),
    has = (...n) => n.some((k) => all.has(k));
  // Some libraries load the database driver by name, so it never shows up as an import.
  const text = p.dbText || '',
    spoken = /dbn\s*=\s*['"]mysql|mysql(\+mysqldb)?:\/\/|backends\.mysql/.test(text)
      ? ['mysql-python', 'mysqlclient']
      : /dbn\s*=\s*['"]postgres|postgres(ql)?(\+psycopg2)?:\/\/|backends\.postgresql/.test(text)
        ? ['psycopg2', 'psycopg2-binary']
        : [];
  const driver =
    spoken.length && !has(...spoken, 'pymysql', 'psycopg')
      ? spoken[0] === 'mysql-python' && python !== '2.7'
        ? 'mysqlclient'
        : spoken[0]
      : null;
  if (driver) all.add(driver);
  const table = date < '2016-07-01' ? C_EARLY : C_ALWAYS,
    native = [
      ...new Set([...listed, ...loose.map(plain), ...(driver ? [driver] : [])].filter((k) => table[k]).map((k) => table[k])),
    ];
  if (native.length)
    why.push(
      `${native.join(', ')} ${native.length > 1 ? 'have' : 'has'} C parts, so ${native.length > 1 ? 'they come' : 'it comes'} ready built for that Python`,
    );
  const services = [];
  if (has('pymongo', 'mongoengine', 'flask-pymongo', 'flask-mongoengine', 'mongokit', 'motor')) {
    const v = mongoFor(date);
    services.push(`mongodb@${v}`);
    why.push(`It talks to MongoDB, so MongoDB ${v} from the same era`);
  }
  if (has('redis', 'celery', 'rq', 'flask-redis', 'django-redis') && /redis/i.test(text + [...all].join(' '))) {
    services.push('redis');
    why.push('It talks to Redis');
  }
  // Django projects list drivers they may not use, so the settings decide.
  const django = !!p.manage,
    sqlite = django && /sqlite3/.test(text) && !/postgresql|\.mysql/.test(text);
  if (!sqlite && has('psycopg2', 'psycopg2-binary', 'psycopg', 'asyncpg')) {
    const v = postgresFor(date);
    services.push(`postgres@${v}`);
    why.push(`It talks to PostgreSQL, so PostgreSQL ${v} from the same era`);
  } else if (!sqlite && has('mysql-python', 'mysqlclient', 'pymysql', 'mysql-connector-python', 'flask-mysql')) {
    const v = mysqlFor(date);
    services.push(v);
    why.push(v.includes('@') ? `It talks to MySQL, so MySQL ${v.slice(6)} from the same era` : 'It talks to MySQL');
  }
  const sql = services.some((x) => /^(postgres|mysql)/.test(x)),
    databases = sql ? [...new Set([...(p.databases || []), ...(s.databases || [])])] : [],
    users = sql ? s.users || [] : [];
  if (databases.length)
    why.push(`Its settings name the database ${databases.join(', ')}, so ${databases.length > 1 ? 'they are' : 'it is'} created`);
  const setup = [],
    port = django
      ? 8000
      : p.ports.find((x) => x >= 1024 && ![27017, 6379, 5432, 3306].includes(x)) ||
        (has('web.py', 'bottle', 'cherrypy') ? 8080 : has('tornado') ? 8888 : has('fastapi', 'uvicorn') ? 8000 : 5000);
  let start = p.entry ? `python ${rel(p.entry)}` : 'python app.py';
  if (django) {
    start = `python ${rel(p.manage)} runserver 0.0.0.0:${port} --noreload`;
    const modern = p.migrations || (date >= '2015-01-01' && !listed.includes('south'));
    // Some keep everything elsewhere and leave Django's own database empty.
    const none = /DATABASE_ENGINE\s*=\s*['"]['"]/.test(text) && !/['"]ENGINE['"]\s*:\s*['"]\w/.test(text);
    if (!none)
      setup.push({
        why: 'Django creates its database tables',
        sh:
          modern && !listed.includes('south')
            ? `old python ${rel(p.manage)} migrate --noinput`
            : `old python ${rel(p.manage)} syncdb --noinput${listed.includes('south') ? ` --migrate || { echo "its migrations run in the wrong order, so the tables are made from its models instead"; old python ${rel(p.manage)} syncdb --noinput --all && old python ${rel(p.manage)} migrate --fake; }` : ''}`,
        setup: true,
      });
  } else if (p.web && !p.runs) start = p.web.replaceAll('$PORT', port).replaceAll('${PORT}', port);
  if (/^gunicorn\b/.test(start) && !/(-b|--bind)\b/.test(start)) start += ` --bind 0.0.0.0:${port}`;
  if (p.makesDb && !django)
    setup.push({
      why: `Its own ${path.posix.basename(p.makesDb)} creates the database`,
      sh: `old python ${rel(p.makesDb)}`,
      setup: true,
    });
  // Django projects used to be imported by the name of their folder, which is the name of the repo.
  const folder =
      /^[A-Za-z_]\w*$/.test(repoName) && root === '.' && (p.names || []).includes(repoName) && !p.modules.includes(repoName),
    env = folder ? { PYTHONPATH: '..' } : {};
  if (folder)
    setup.unshift({
      why: `Its code expects to live in a folder called ${repoName}`,
      sh: `ln -sfn app ../${repoName}`,
      setup: true,
    });
  setup.splice(folder ? 1 : 0, 0, ...schemaFix(s, services, databases, root));
  why.push(`Packages as PyPI offered them on ${day(date, 3)}`);
  return {
    recipe: {
      python,
      node: null,
      before: day(date, 3),
      requirements: files,
      project: !files.length && !!p.project,
      native,
      databases,
      users,
      hosts: (s.hosts || []).filter((h) => h !== 'localhost'),
      add: loose.filter((n) => !table[plain(n)]),
      services,
      dir: root,
      fixes: setup,
      env,
      start,
      port,
      home: true,
    },
    why,
  };
}
const day = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);

/** PyPI as it was on a day: the same pages, without the files uploaded later. Runs only while the project is being rebuilt. */
export const ASOF = `// PyPI as it was on a day. Usage: node pypi-asof.mjs DATE PORT
import http from 'node:http';
const [day, port] = process.argv.slice(2), esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
http.createServer(async (q, s) => {
  const name = q.url.split('/').filter(Boolean).pop() || '';
  try {
    const r = await fetch('https://pypi.org/simple/' + name.toLowerCase().replace(/[-_.]+/g, '-') + '/', { headers: { accept: 'application/vnd.pypi.simple.v1+json' } });
    if (!r.ok) { s.writeHead(r.status); return s.end(); }
    const all = (await r.json()).files.filter((f) => !f.yanked); let files = all.filter((f) => f['upload-time'].slice(0, 10) <= day);
    // Some projects only moved to PyPI later. Then their first upload is the closest there is.
    if (!files.length && all.length) { const first = all.map((f) => f['upload-time']).sort()[0].slice(0, 10); files = all.filter((f) => f['upload-time'].slice(0, 10) === first); }
    s.setHeader('content-type', 'text/html'); s.end('<!DOCTYPE html><html><body>' + files.map((f) => '<a href="' + esc(f.url) + (f.hashes.sha256 ? '#sha256=' + f.hashes.sha256 : '') + '"' + (f['requires-python'] ? ' data-requires-python="' + esc(f['requires-python']) + '"' : '') + '>' + esc(f.filename) + '</a><br>').join('\\n') + '</body></html>');
  } catch (e) { s.writeHead(502); s.end(e.message); }
}).listen(Number(port), '127.0.0.1');`;

const q = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;
/** The runtime: a private copy of that Python, with its C packages ready built. */
export function pythonRuntime(r) {
  const v = r.python,
    old = num(v) < 310;
  return [
    `echo "-- runtime: python ${v}"`,
    'curl -fsSL https://github.com/mamba-org/micromamba-releases/releases/latest/download/micromamba-linux-64 -o "$ROOT/micromamba"; chmod +x "$ROOT/micromamba"',
    `"$ROOT/micromamba" create -y -q --no-rc -r "$ROOT/mamba" -p "$ROOT/py" --override-channels -c conda-forge ${[`python=${v}`, `pip${num(v) <= 308 ? '<20.3' : ''}`, `setuptools${old ? '<58' : '<70'}`, 'wheel', ...r.native].map(q).join(' ')} > "$ROOT/python.log" 2>&1 || { grep -vE "^ *$" "$ROOT/python.log" | tail -n 25; exit 1; }`,
  ];
}
/** Packages with ready-built copies are taken out of the lists, so pip does not try to compile them. */
export function pythonPackages(r) {
  const L = [],
    pip = `old python -m pip install -q --disable-pip-version-check --prefer-binary${r.before ? ' --index-url http://127.0.0.1:8099/simple/' : ''}`;
  if (r.before)
    L.push(
      'cat > "$ROOT/pypi-asof.mjs" <<\'ASOF\'',
      ASOF,
      'ASOF',
      `node "$ROOT/pypi-asof.mjs" ${r.before} 8099 & ASOF_PID=$!; trap 'kill $ASOF_PID 2>/dev/null || true' EXIT`,
      'for i in $(seq 1 40); do (exec 3<>/dev/tcp/127.0.0.1/8099) 2>/dev/null && break; sleep 0.25; done',
    );
  const names = [...r.native, ...r.drop].map((n) => n.split(/[<>=]/)[0]),
    also = {
      pillow: ['PIL', 'Pillow'],
      psycopg2: ['psycopg2-binary', 'psycopg2'],
      'mysql-python': ['MySQL-python'],
      bcrypt: ['bcrypt'],
    };
  const drop = [
    ...new Set([...names.flatMap((n) => also[n] || [n]), 'argparse', 'wsgiref']),
  ] /* the last two are part of Python itself, and PyPI no longer has some of their versions */
    .map((n) => n.replace(/[-_.]/g, '[-_.]'))
    .join('|');
  if (drop && r.requirements.length)
    L.push(
      `git ls-files '*requirements*.txt' '*requirements*.pip' '*requirements/*.txt' | xargs -r sed -i -E '/^(${drop})( *[=<>~!;#[].*)?$/Id'`,
    );
  // Lists written on Windows or with a private index still work.
  for (const f of r.requirements) L.push(`${pip} -r ${q(f)} 2>&1 | tail -n 40`);
  if (r.project) L.push(`${pip} -e . 2>&1 | tail -n 40`);
  if (r.add.length) L.push(`${pip} ${r.add.map(q).join(' ')} 2>&1 | tail -n 40`);
  return L;
}
/** The control: what anyone would do today. */
export const pythonUntouched = (r) => [
  'python3 -m venv "$ROOT/venv" && export PATH="$ROOT/venv/bin:$PATH"',
  ...r.requirements.map(
    (f) =>
      `python -m pip install -q -r ${q(f)} > "$ROOT/install.log" 2>&1; echo "install exit $?"; grep -m6 -iE "error" "$ROOT/install.log"`,
  ),
  ...(r.project
    ? [
        'python -m pip install -q -e . > "$ROOT/install.log" 2>&1; echo "install exit $?"; grep -m6 -iE "error" "$ROOT/install.log"',
      ]
    : []),
  ...(!r.requirements.length && !r.project
    ? [
        `python -m pip install -q ${[...r.add.map((a) => a.split(/[<>=~!;\[]/)[0]), ...r.native.map((a) => a.split(/[<>=]/)[0])].map(q).join(' ')} > "$ROOT/install.log" 2>&1; echo "install exit $?"; grep -m6 -iE "error" "$ROOT/install.log"`,
      ]
    : []),
];
