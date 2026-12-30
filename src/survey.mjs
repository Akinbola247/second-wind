// Runs inside the lab, next to a fresh clone. Prints one JSON object describing what is there.
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const sh = (c) => {
  try {
    return execSync(c, { encoding: 'utf8', maxBuffer: 1e8 });
  } catch {
    return '';
  }
};
const read = (f, n = 6000) => {
  try {
    return fs.readFileSync(f, 'utf8').slice(0, n);
  } catch {
    return '';
  }
};
const files = sh('git ls-files').split('\n').filter(Boolean);
const own = files.filter((f) => !/(^|\/)(node_modules|bower_components|vendor)\//.test(f));
const lower = new Map(own.map((f) => [f.toLowerCase(), f]));
const pages = own.filter((f) => /\.(html?|jade|pug|ejs|hbs|handlebars)$/i.test(f)).slice(0, 25);
const front = /(^|\/)(public|static|client|www|assets|examples?|frontend|docs?)\//i;
// Server code first, so that large projects are read where it matters.
const code = own
  .filter(
    (f) =>
      /\.(js|mjs|cjs|ts|coffee|json)$/i.test(f) &&
      !/\.(min\.js|d\.ts)$/.test(f) &&
      !/(^|\/)(test|spec|__tests__|e2e)s?\/|(^|\/)(package-lock|npm-shrinkwrap)\.json$/.test(f),
  )
  .sort((a, b) => front.test(a) - front.test(b) || a.split('/').length - b.split('/').length);
const external = new Set(),
  caseClash = [],
  unbuilt = [];
for (const f of pages) {
  const t = read(f, 40000);
  for (const m of t.matchAll(/(?:src|href)\s*=\s*["']?((?:https?:)?\/\/[^"'\s)>]+\.(?:js|css))/gi)) external.add(m[1]);
  // Styles the author generated on their own machine and never committed: the page asks for x.css, the repo only has x.scss.
  for (const m of t.matchAll(/href\s*=\s*["']([^"':?#{}<%]+)\.css["']/gi)) {
    const want = m[1].replace(/^\.?\//, '').toLowerCase();
    if (/(^|\/)bower_components\//.test(want) || own.some((x) => x.toLowerCase().endsWith(want + '.css'))) continue;
    const from = own.find(
      (x) =>
        /\.(scss|sass|less)$/i.test(x) &&
        (x.toLowerCase().replace(/\.\w+$/, '') === want ||
          x
            .toLowerCase()
            .replace(/\.\w+$/, '')
            .endsWith('/' + want)),
    );
    if (from && !unbuilt.includes(from)) unbuilt.push(from);
  }
  for (const m of t.matchAll(/(?:src|href)\s*=\s*["']([^"':?#{}<%]+\.(?:js|css|png|jpg|gif))["']/gi)) {
    const want = m[1].replace(/^\.?\//, '').toLowerCase();
    for (const [lo, real] of lower)
      if (lo.endsWith('/' + want) || lo === want) {
        if (!real.endsWith(m[1].replace(/^\.?\//, ''))) caseClash.push({ page: f, asks: m[1], actual: real });
        break;
      }
  }
}
// The same slip in code: import Nav from '../components/Nav', when the file is nav.js.
const known = new Set(
    own.flatMap((f) => {
      const p = f.split('/');
      return p.map((_, i) => p.slice(0, i + 1).join('/'));
    }),
  ),
  folded = new Map([...known].map((f) => [f.toLowerCase(), f]));
for (const f of own.filter((x) => /\.(jsx?|tsx?|mjs|vue|coffee)$/i.test(x)).slice(0, 1500))
  for (const m of read(f, 60000).matchAll(/(?:require\(\s*|from\s+|import\s+|import\(\s*)['"](\.\.?\/[^'"?!]+)['"]/g)) {
    const want = path.posix.normalize(path.posix.join(path.posix.dirname(f), m[1])).replace(/\/$/, ''),
      ends = ['', '.js', '.jsx', '.ts', '.tsx', '.json', '.vue', '.css', '.coffee'],
      end = ends.some((e) => known.has(want + e)) ? null : ends.find((e) => folded.has((want + e).toLowerCase()));
    if (end == null || want.startsWith('..')) continue;
    const real = folded.get((want + end).toLowerCase()).split('/');
    (want + end).split('/').forEach((part, i) => {
      const at = real.slice(0, i),
        actual = [...at, real[i]].join('/');
      if (part !== real[i] && !caseClash.some((c) => c.actual === actual && c.asks === [...at, part].join('/')))
        caseClash.push({ page: f, asks: [...at, part].join('/'), actual, code: true });
    });
  }
// Browser code that calls the author's own computer.
const homeCalls = own
  .filter(
    (f) =>
      pages.includes(f) ||
      (/\.(js|coffee)$/i.test(f) && /(^|\/)(public|static|client|www|assets|resources|app\/scripts|js)\//i.test(f)),
  )
  .flatMap((f) =>
    [
      ...new Set(
        [...read(f, 400000).matchAll(/https?:\/\/(?:localhost|127\.0\.0\.1)(?::(\d+))?/g)].map((m) => Number(m[1] || 80)),
      ),
    ].map((port) => ({ file: f, port })),
  )
  .slice(0, 20);
// A socket address glued together from a host and a port only worked on the author's network.
const socketCalls = own
  .filter((f) => (/\.(js|coffee|html?)$/i.test(f) && front.test(f)) || pages.includes(f))
  .slice(0, 400)
  .flatMap((f) =>
    [...read(f, 400000).matchAll(/(['"])wss?:\/\/\1\s*\+\s*[\w.]+\s*\+\s*(['"]):\2\s*\+\s*[\w.]+/g)].map((m) => ({
      file: f,
      text: m[0],
    })),
  )
  .slice(0, 5);
// Which Node the author ran, where they wrote it down.
const dig = (re, ...names) => {
  for (const f of own.filter((x) => names.some((n) => n.test(x))).sort((a, b) => a.length - b.length)) {
    const m = re.exec(read(f, 20000));
    if (m) return { version: m[1], from: f };
  }
  return null;
};
const nodeHint =
  dig(/v?(\d+(?:\.\d+)*)/, /^\.(nvmrc|node-version)$/) ||
  dig(/^FROM\s+(?:\S*\/)?node:(\d+(?:\.\d+)*)/im, /(^|\/)Dockerfile[\w.-]*$/i) ||
  dig(/node_js:\s*(?:\n\s*-\s*)?['"]?(\d+(?:\.\d+)*)/, /^\.travis\.yml$/);
const env = new Set(),
  required = new Set(),
  serverRequired = new Set();
let ports = [];
for (const f of code.slice(0, 500)) {
  const t = read(f, 60000);
  if (!/(^|\/)(gruntfile|gulpfile|karma|webpack)/i.test(f))
    for (const m of t.matchAll(/(?:require\(\s*|from\s+|import\s+)['"]([^.'"\/][^'"]*)['"]/g)) {
      const name = m[1].startsWith('@') ? m[1].split('/').slice(0, 2).join('/') : m[1].split('/')[0];
      required.add(name);
      if (!front.test(f)) serverRequired.add(name);
    }
  for (const m of t.matchAll(/process\.env\.([A-Z_][A-Z0-9_]*)/g)) env.add(m[1]);
  for (const m of t.matchAll(/(?:listen\(\s*|\bport['"]?\s*[:=,]\s*(?:process\.env\.\w+\s*\|\|\s*)?)(\d{4,5})/gi))
    ports.push(Number(m[1]));
}
// The port that serves the pages comes before one that only carries sockets.
const web = new Set(
  code
    .slice(0, 200)
    .flatMap((f) => [...read(f, 60000).matchAll(/\b(?:app|server|httpServer)\.listen\(\s*(\d{4,5})/g)].map((m) => Number(m[1]))),
);
ports = [...ports.filter((p) => web.has(p)), ...ports.filter((p) => !web.has(p))];
// Databases: names, users and hosts the project was written with, wherever they are written down.
const settings = own
  .filter(
    (f) =>
      /(^|\/)(\.env[\w.-]*|[\w.-]*(config|database|db|connection|knexfile|settings|ormconfig|default|development|local|sequelize)[\w.-]*\.(js|ts|py|json|ya?ml|coffee|example|sample|dist|env)|docker-compose[\w.-]*\.ya?ml|Procfile|app\.json)$/i.test(
        f,
      ) &&
      !front.test(f) &&
      !/(webpack|babel|tsconfig|jest|karma|eslint|tslint|angular|next\.config|test)/i.test(f),
  )
  .slice(0, 14);
const dbText = [...new Set([...settings, ...code.slice(0, 120)])].map((f) => read(f, 30000)).join('\n'),
  databases = new Set(),
  users = new Set(),
  hosts = new Set();
for (const m of dbText.matchAll(
  /\b(?:postgres(?:ql)?|mysql|mariadb):\/\/([\w.-]+)?(?::[^@\s'"]*)?@?([\w.-]+)?(?::\d+)?\/([\w-]+)/g,
)) {
  databases.add(m[3]);
  if (m[1] && m[2]) users.add(m[1]);
}
if (/postgres|mysql|mariadb|sequelize|knex|typeorm/i.test(dbText)) {
  for (const m of dbText.matchAll(
    /\b(?:database|db_?name|dbname|db|(?:postgres|mysql|pg|db)_?(?:db|database|name)|name)['"]?[ \t]*(?:=|:(?=[ \t'"]))[ \t]*(?:process\.env\.\w+\s*(?:\|\||\?\?)\s*)?['"]?([a-z][\w-]{1,50})(?![\w-]|\s*[.(])['"]?/gi,
  ))
    if (
      !/^(process|config|env|true|false|null|undefined|string|name|database|mysql|postgres|mariadb|sqlite|require|test_?name)$/i.test(
        m[1],
      ) &&
      /data|db/i.test(m[0].split(/[:=]/)[0])
    )
      databases.add(m[1]);
  for (const m of dbText.matchAll(
    /\b(?:user(?:name)?|db_?user(?:name)?|(?:postgres|mysql|pg)_?user)['"]?\s*[:=]\s*(?:process\.env\.\w+\s*(?:\|\||\?\?)\s*)?['"]([a-z][\w-]{1,40})['"]/gi,
  ))
    if (!/^(process|config|user|username|string|name)$/i.test(m[1])) users.add(m[1]);
}
for (const f of own.filter((x) => /(^|\/)docker-compose[\w.-]*\.ya?ml$/i.test(x)).slice(0, 3)) {
  let on = false;
  for (const l of read(f, 20000).split('\n')) {
    if (/^services:/.test(l)) on = true;
    else if (/^\S/.test(l)) on = false;
    const m = on && /^ {2}([a-z][\w-]*):\s*$/i.exec(l);
    if (m) hosts.add(m[1]);
  }
}
const sql = own.filter((f) => /\.sql$/i.test(f)).slice(0, 25),
  migrations = own.filter((f) => /(^|\/)(migrations?|seed(er)?s?)\/.*\.(js|ts|sql)$/i.test(f)).slice(0, 12);
// The file that creates the tables, when there is exactly one it could be.
const makes = own.filter(
  (f) =>
    /\.(sql|ddl)$/i.test(f) && !/(^|\/)(tests?|migrations?|node_modules)\//i.test(f) && /create\s+table/i.test(read(f, 200000)),
);
const schemaFile =
  makes.length === 1
    ? makes[0]
    : makes.filter((f) => /(^|[-_/])(schema|init|database|structure|tables|install|setup|create)[\w-]*\.\w+$/i.test(f)).length ===
        1
      ? makes.find((f) => /(^|[-_/])(schema|init|database|structure|tables|install|setup|create)[\w-]*\.\w+$/i.test(f))
      : null;
const schema = schemaFile && {
  file: schemaFile,
  own: /^\s*(create\s+database|use\s+)/im.test(read(schemaFile, 200000)),
  mysql: /engine\s*=|auto_increment|`/i.test(read(schemaFile, 200000)),
};
const packages = own.filter((f) => path.basename(f) === 'package.json').slice(0, 12);
const root = ['.', ...new Set(own.filter((f) => path.basename(f) === 'package.json').map((f) => path.dirname(f)))].find((d) =>
  fs.existsSync(path.join(d, 'package.json')),
);
const at = (f) => path.join(root || '.', f);
let pkg = null;
try {
  pkg = JSON.parse(read(at('package.json'), 200000));
} catch {
  /* reported as missing */
}
const told = own
  .filter((f) => /(^|\/)readme[\w.]*$/i.test(f))
  .slice(0, 6)
  .flatMap((f) => [...read(f, 40000).matchAll(/\bnode\s+([\w./-]+)/g)].map((m) => m[1])); // what the instructions say to run
const entry = [
  pkg?.main,
  /(?:^|\s)(?:node|nodemon|supervisor|forever|babel-node|ts-node)\s+([\w./-]+)/.exec(pkg?.scripts?.start || '')?.[1],
  'server.js',
  'app.js',
  'index.js',
  'web.js',
  'main.js',
  'bin/www',
  'server/index.js',
  'src/server.js',
  ...told,
]
  .filter(Boolean)
  .flatMap((f) => [f, f + '.js', f + '/index.js'])
  .find((f) => fs.existsSync(at(f)) && fs.statSync(at(f)).isFile());
// Settings the author asks every newcomer to copy into place: local-dist.js to local.js, config.json.example to config.json.
const prose = own
  .filter((f) =>
    /(^|\/)(readme|install|setup|getting.?started|contributing|dockerfile)[\w.-]*$|^bin\/|\.sh$|^\.travis\.yml$/i.test(f),
  )
  .slice(0, 25)
  .map((f) => read(f, 40000))
  .join('\n');
const samples = own
  .filter((f) => (!front.test(f) || /(^|\/)config\//.test(f)) && !/(^|\/)(tests?|spec|examples?)\//i.test(f))
  .flatMap((f) => {
    const b = path.basename(f),
      m = /^(.+?)[-._](?:example|sample|dist|template)(\.\w+)?$/i.exec(b);
    if (!m) return [];
    const to = m[1] + (m[2] || ''),
      full = path.join(path.dirname(f), to);
    if (files.includes(full) || !/^[\w./-]+$/.test(f)) return [];
    const wanted =
      to === '.env' ? !!(pkg?.dependencies?.dotenv || pkg?.devDependencies?.dotenv) || prose.includes(b) : prose.includes(b);
    if (!wanted) return [];
    const port = Number((/^\s*['"]?(?:PORT|port)['"]?\s*[:=]\s*['"]?(\d{4,5})\b/m.exec(read(f, 40000)) || [])[1]); // the app will listen where its settings say
    return [{ from: f, to: full, ...(port ? { port } : {}) }];
  })
  .slice(0, 5);
const runs = [
  ...new Set(
    [
      ...Object.values(pkg?.scripts || {})
        .join(' ')
        .matchAll(/(?:^|[\s(])(\.?\/?[\w-][\w./-]*)/g),
    ].map((m) => m[1]),
  ),
]
  .filter((f) => f.includes('/') && fs.existsSync(at(f)) && fs.statSync(at(f)).isFile())
  .slice(0, 20);
// Python: the same questions, asked of .py files.
const py = (() => {
  const src = own
    .filter((f) => /\.py$/i.test(f) && !/(^|\/)(tests?|docs?|examples?|migrations|site-packages|venv|env)\/|(^|\/)test_/i.test(f))
    .sort((a, b) => a.split('/').length - b.split('/').length)
    .slice(0, 400);
  if (!src.length) return null;
  const text = new Map(src.map((f) => [f, read(f, 60000)])),
    all = [...text.values()].join('\n'),
    imports = new Set();
  for (const m of all.matchAll(/^[ \t]*(?:from\s+([A-Za-z_]\w*)[\w.]*\s+import\b|import\s+([A-Za-z_][\w., \t]*))/gm))
    for (const n of m[1] ? [m[1]] : m[2].split(',').map((x) => x.trim().split(/[\s.]/)[0])) if (n) imports.add(n);
  for (const m of all.matchAll(/\bflask\.?ext\.(\w+)|\bfrom\s+flask\.?ext\s+import\s+(\w+)/g))
    imports.add('flask_' + (m[1] || m[2])); // Flask's old way to name its extensions
  imports.delete('flaskext');
  const makesDb =
    src.find(
      (f) =>
        /^(init_?db|create_?db|db_?create|db_?init|setup_?db|create_tables|init_database|database_setup)\.py$/i.test(
          path.basename(f),
        ) && /create_all|create table|executescript|init_db|create_tables|metadata\.create/i.test(text.get(f)),
    ) || null;
  const top = (re) =>
    own
      .filter((f) => re.test(path.basename(f)) && !/(^|\/)(docs?|tests?|examples?|node_modules)\//i.test(f))
      .sort((a, b) => a.split('/').length - b.split('/').length);
  const manage = top(/^manage\.py$/).find((f) => /django/i.test(read(f))) || null;
  const lists = own.filter(
    (f) =>
      /(^|\/)([\w-]*requirements?[\w-]*\.(txt|pip)|requirements\/\w+\.txt)$/i.test(f) &&
      !/(test|docs?|ci|lint)[\w-]*\.(txt|pip)$|(^|\/)(tests?|docs?)\//i.test(f),
  );
  const order = [
    /(^|\/)requirements\.txt$/i,
    /(^|\/)requirements\/(dev|development|local|base|common)\.txt$/i,
    /(^|\/)requirements/i,
    /./,
  ];
  const req = order
    .map((re) => lists.filter((f) => re.test(f)).sort((a, b) => a.split('/').length - b.split('/').length)[0])
    .find(Boolean);
  const listed = lists.flatMap((f) =>
    read(f, 30000)
      .split('\n')
      .map((l) => /^\s*([A-Za-z][\w.-]*)/.exec(l)?.[1])
      .filter(Boolean),
  );
  const project =
    ['pyproject.toml', 'setup.py'].map((n) => top(new RegExp('^' + n.replace('.', '\\.') + '$'))[0]).find(Boolean) || null;
  if (project)
    for (const m of read(project, 40000).matchAll(/['"]([A-Za-z][\w.-]*)\s*(?:[=<>~!\[][^'"]*)?['"]/g)) listed.push(m[1]);
  const pipfile = top(/^Pipfile$/)[0];
  if (pipfile) for (const m of read(pipfile, 20000).matchAll(/^["']?([\w.-]+)["']?\s*=\s*["'{]/gm)) listed.push(m[1]);
  const web = /^web:\s*(.+)$/m.exec(read(top(/^Procfile$/)[0] || ''))?.[1]?.trim() || null;
  const runs = (f) =>
    /__main__|\.run\(|serve_forever|\.listen\(/.test(text.get(f)) &&
    /\b(app|application|web|server|socketio|bottle|uvicorn|cherrypy|ioloop|IOLoop|httpd|manager)\w*(\.\w+\(\))*\.(run|listen|start|quickstart|serve_forever)\(|\brun\(\s*(app|host|port|server|reloader)/.test(
      text.get(f),
    );
  const good = src.filter(runs),
    named = ['app.py', 'run.py', 'runserver.py', 'server.py', 'main.py', 'wsgi.py', 'application.py', 'index.py', 'web.py'];
  const entry =
    good.find((f) => named.includes(path.basename(f))) || good[0] || src.find((f) => named.includes(path.basename(f))) || null;
  const vHint =
    dig(/^\s*(?:python-)?([23](?:\.\d+)*)/, /^(runtime\.txt|\.python-version)$/) ||
    dig(/python_version\s*=\s*["']([23][\d.]*)/, /^Pipfile$/) ||
    dig(/^FROM\s+(?:\S*\/)?python:([23](?:\.\d+)*)/im, /(^|\/)Dockerfile[\w.-]*$/i) ||
    dig(/^python\s*=\s*["'][~^>=]*([23]\.\d+)/m, /^pyproject\.toml$/) ||
    dig(/python:\s*(?:\n\s*-\s*)?['"]?([23]\.\d+)/, /^\.travis\.yml$/);
  const seen = [];
  for (const m of all.matchAll(
    /\bport['"]?\s*[=:,]\s*(?:int\()?(?:os\.environ(?:\.get)?\W*['"]\w+['"]\s*,\s*)?['"]?(\d{4,5})|\.listen\(\s*(\d{4,5})/gi,
  ))
    seen.push(Number(m[1] || m[2]));
  const settingsText = src
    .filter((f) => /settings|config|local/i.test(f))
    .slice(0, 20)
    .map((f) => text.get(f))
    .join('\n');
  const frame =
    /\b(flask|django|bottle|tornado|web|cherrypy|pyramid|falcon|fastapi|aiohttp|sanic|starlette|webapp2|klein|twisted|quart|dash|streamlit|gradio|BaseHTTPServer|http)\b/i;
  const date = sh("git log -1 --format=%cs -- '*.py' '*requirements*.txt'").trim() || null;
  const names = [
    ...new Set(
      [...all.matchAll(/['"]([A-Za-z_]\w*)\.(?:urls|settings|wsgi)\b|^\s*from\s+([A-Za-z_]\w*)(?:\.\w+)*\s+import/gm)].map(
        (m) => m[1] || m[2],
      ),
    ),
  ];
  return {
    date,
    makesDb,
    names,
    manage,
    requirements: req ? [req] : [],
    listed: [...new Set(listed)],
    project,
    entry,
    runs: !!good.length,
    web,
    hint: vHint,
    ports: [...new Set(seen)].slice(0, 6),
    imports: [...imports],
    modules: [...new Set(src.flatMap((f) => [path.basename(f, '.py'), ...f.split('/').slice(0, -1)]))],
    py2: /^[ \t]*print\s+["'\w]|^[ \t]*except\s+[\w.()]+\s*,\s*\w+\s*:|^[ \t]*(import|from)\s+(urllib2|ConfigParser|StringIO|Queue|httplib|cPickle|urlparse|Cookie|HTMLParser)\b|\bxrange\(|\.has_key\(|\.iteritems\(/m.test(
      all,
    ),
    floor: /^\s*match\s+[\w.]+:\s*$/m.test(all)
      ? '3.10'
      : /:=/.test(all)
        ? '3.8'
        : /\bf["'][^"'\n]*\{/.test(all)
          ? '3.6'
          : /\basync\s+def\b/.test(all)
            ? '3.5'
            : null,
    migrations: own.some((f) => /(^|\/)migrations\/0001_\w+\.py$/.test(f) && /migrations\.Migration/.test(read(f))),
    dbText: [
      settingsText.slice(0, 40000),
      ...all
        .split('\n')
        .filter((l) => /dbn\s*=|:\/\/|create_engine|DATABASE|redis/i.test(l))
        .slice(0, 80),
    ]
      .join('\n')
      .slice(0, 60000),
    databases: [
      ...new Set(
        [...all.matchAll(/['"]NAME['"]\s*:\s*['"]([A-Za-z][\w-]*)['"]|dbn\s*=\s*['"]\w+['"][^)]*\bdb\s*=\s*['"]([\w-]+)/g)].map(
          (m) => m[1] || m[2],
        ),
      ),
    ].slice(0, 4),
    framework: [...imports].find((n) => frame.test(n) && n.length < 15) || null,
    root: path.dirname(manage || req || pipfile || project || entry || '.'),
    readable: Object.fromEntries(
      [manage, entry, req, project, ...src.filter((f) => /(^|\/)(settings|config|models|views|urls|routes)[\w]*\.py$/.test(f))]
        .filter(Boolean)
        .slice(0, 9)
        .map((f) => [f, read(f, 4000)]),
    ),
  };
})();
// Ruby: the same questions, asked of the Gemfile, its lock file and Rails' own settings.
const rb = (() => {
  const top = (re) =>
    own
      .filter((f) => re.test(f) && !/(^|\/)(docs?|tests?|spec|examples?|gemfiles|node_modules)\//i.test(f))
      .sort((a, b) => a.split('/').length - b.split('/').length);
  const gemfile =
      top(/(^|\/)Gemfile$/).find((f) =>
        ['config.ru', 'config/application.rb', 'script/rails', 'app.rb', 'server.rb'].some((x) =>
          files.includes(path.join(path.dirname(f), x)),
        ),
      ) ||
      top(/(^|\/)Gemfile$/)[0] ||
      null,
    served = (f) =>
      /require\s*\(?['"]sinatra(\/base|\/reloader)?['"]|%w\W[^)\]}]*\bsinatra\b[^)\]}]*[)\]}]\.each[^\n]*(\n[^\n]*)?require/.test(
        read(f, 20000),
      );
  const lone =
    !gemfile &&
    top(/\.rb$/)
      .filter((f) => !/_(spec|test)\.rb$/.test(f))
      .find(served);
  if (!gemfile && !lone) return null;
  const root = path.dirname(gemfile || lone),
    here = (f) => path.join(root, f),
    is = (f) => files.includes(here(f)),
    text = read(here('Gemfile'), 40000).replace(/^\s*#.*$/gm, ''),
    lock = read(here('Gemfile.lock'), 200000);
  const gems = [],
    production = [],
    locked = {};
  let group = null;
  for (const l of text.split('\n')) {
    const g = /^\s*group\s*\(?(.+?)\)?\s+do\b/.exec(l);
    if (g) group = g[1];
    else if (/^\s*end\b/.test(l)) group = null;
    const m = /^\s*gem[\s(]+['"]([\w.-]+)['"](.*)/.exec(l);
    if (!m) continue;
    const w = group || /(?:group|groups):?\s*(?:=>)?\s*(\[[^\]]*\]|:\w+)/.exec(m[2])?.[1] || '';
    if (/^\W*(production|test|staging)\b(?!.*development)/.test(w)) production.push(m[1]);
    else gems.push(m[1]);
  }
  // Before bundler, people wrote the list in the README, if at all. The code still says what it loads.
  const src = top(/\.(rb|ru)$|(^|\/)Rakefile$/)
      .filter((f) => !/_(spec|test)\.rb$|(^|\/)test_/.test(f))
      .slice(0, 200),
    loads = [
      ...new Set(
        src.flatMap((f) =>
          [...read(f, 40000).matchAll(/^\s*(?:require|gem)[\s(]+['"]([\w./-]+)['"]/gm)]
            .map((m) => m[1])
            .concat(
              [...read(f, 40000).matchAll(/%w[([{]([^)\]}]*)[)\]}]\.each[^\n]*(?:\n[^\n]*)?require/g)].flatMap((m) =>
                m[1].trim().split(/\s+/),
              ),
            ),
        ),
      ),
    ],
    mine = (n) => src.some((f) => f.replace(/\.rb$/, '').endsWith(n.replace(/^\.\//, '')));
  if (!gemfile) {
    const std =
        /^(rubygems|bundler.*|erb|uri|net|open-uri|time|date|yaml|digest|openssl|set|logger|fileutils|pathname|ostruct|cgi|csv|socket|timeout|tempfile|tmpdir|benchmark|singleton|forwardable|delegate|observer|optparse|pp|base64|securerandom|zlib|stringio|strscan|English|iconv|thread|rexml|webrick|spec|rake|rbconfig|kconv|nkf|io|etc|resolv|ipaddr|monitor|shellwords|find|abbrev|bigdecimal|rational|complex|matrix|mathn|pstore|drb|xmlrpc|psych|coverage|fiber|continuation|test|minitest|rspec|capistrano|vlad)$/,
      name = {
        active_record: 'activerecord',
        active_support: 'activesupport',
        action_mailer: 'actionmailer',
        RMagick: 'rmagick',
        bcrypt: 'bcrypt-ruby',
        sqlite3: 'sqlite3',
        data_mapper: 'data_mapper',
        dm: 'dm-core',
        'sinatra/activerecord': 'sinatra-activerecord',
        'sinatra/flash': 'sinatra-flash',
        'sinatra/content_for': 'sinatra-contrib',
        'sinatra/json': 'sinatra-contrib',
        'sinatra/reloader': 'sinatra-contrib',
        'sinatra/r18n': 'sinatra-r18n',
        'rack/flash': 'rack-flash3',
      };
    const asked = [...prose.matchAll(/gem install\s+((?:[\w-]+[ \t]*)+)/g)]
        .flatMap((m) => m[1].split(/\s+/))
        .filter((n) => /^[a-z][\w-]+$/.test(n)),
      listed = read(here('.gems'), 4000)
        .split('\n')
        .map((l) => /^([\w-]+)/.exec(l)?.[1])
        .filter(Boolean);
    gems.push(
      ...new Set([
        ...loads
          .filter((n) => !mine(n))
          .map((n) => name[n] || name[n.split('/')[0]] || n.split('/')[0])
          .filter((n) => !std.test(n)),
        ...listed,
        ...asked,
      ]),
    );
  }
  let part = '';
  for (const l of lock.split('\n')) {
    if (/^\S/.test(l)) part = l.trim();
    const m = part === 'GEM' && /^ {4}([\w.-]+) \((\d[^)-]*)/.exec(l);
    if (m) locked[m[1]] = m[2];
  }
  const config = /^[\w./-]+$/,
    dbFile = ['config/database.yml'].find(is) || null;
  const samples = own
    .filter((f) => f.startsWith(root === '.' ? '' : root + '/'))
    .map((f) => path.relative(root, f))
    .flatMap((f) => {
      const b = path.basename(f),
        dir = path.dirname(f);
      if (!config.test(f)) return [];
      if (/^config\/(examples?|samples?|templates?)\/[\w.-]+\.(yml|rb|json)$/.test(f))
        return [{ from: f, to: 'config/' + b.replace(/[._-](example|sample)/, '') }];
      const m =
        /^config\//.test(f) ||
        (dir === '.' && !is('config/application.rb') && /\.(ya?ml|rb|json)\b/.test(b)) ||
        (/^\.env/.test(b) && dir === '.' && /dotenv|figaro/.test(text))
          ? /^(.+?)[._-](?:example|sample|dist|default|template|tmpl)(\.\w+)?$/i.exec(b) ||
            (/^(?:example|sample)[._-](.+)$/i.exec(b) && [0, /^(?:example|sample)[._-](.+)$/i.exec(b)[1], ''])
          : null;
      return m && !/deploy|nginx|unicorn|sphinx|monit/i.test(b) ? [{ from: f, to: path.join(dir, m[1] + (m[2] || '')) }] : [];
    })
    .filter((x) => !is(x.to))
    .filter((x, i, a) => a.findIndex((y) => y.to === x.to) === i)
    .slice(0, 8);
  const dbText = read(here(dbFile || samples.find((x) => x.to === 'config/database.yml')?.from || '-'), 8000).replace(
      /^\s*#.*$/gm,
      '',
    ),
    block = (re) => {
      const L = dbText.split('\n'),
        i = L.findIndex((l) => re.test(l));
      if (i < 0) return '';
      const e = L.slice(i + 1).findIndex((l) => /^\S/.test(l));
      return L.slice(i, e < 0 ? undefined : i + 1 + e).join('\n');
    };
  // Outside Rails the database is usually an address in the code or in a settings file.
  const link =
    /\b(postgres(?:ql)?|mysql2?|sqlite3?|mongodb):\/\/(?:([\w-]+)(?::[^@\s'"]*)?@)?([\w.-]*)(?::\d+)?\/([^\s'"?]*)/.exec(
      [...src, ...own.filter((f) => /\.ya?ml/.test(f))].map((f) => read(f, 20000).replace(/^\s*#.*$/gm, '')).join('\n'),
    );
  const dev = block(/^development:/),
    base = /<<:\s*\*(\w+)/.exec(dev)?.[1],
    both = dev + '\n' + (base ? block(new RegExp('^\\S+:\\s*&' + base + '\\b')) : ''),
    get = (k) => new RegExp('^\\s+' + k + ':[ \\t]*[\'"]?([\\w./-]+)', 'm').exec(both)?.[1] || null;
  const rubies = top(/\.rb$/),
    rails =
      locked.rails ||
      /^\s*gem[\s(]+['"]rails['"]\s*,\s*['"][^\d]*([\d.]+)/m.exec(text)?.[1] ||
      (is('config/application.rb') || is('config/environment.rb') ? '3.0' : null);
  const hint =
    dig(/^\s*(?:ruby-)?(\d\.\d+(?:\.\d+)?)/, /^\.ruby-version$/) ||
    (/^\s*ruby[\s(]+['"][^\d]*(\d\.\d+(?:\.\d+)?)/m.exec(text)
      ? { version: /^\s*ruby[\s(]+['"][^\d]*(\d\.\d+(?:\.\d+)?)/m.exec(text)[1], from: gemfile }
      : null) ||
    dig(/ruby-(\d\.\d+(?:\.\d+)?)|\brvm\s+(?:use\s+)?["']?(\d\.\d+)/, /^\.rvmrc$/) ||
    dig(/^ruby\s+(\d\.\d+(?:\.\d+)?)/m, /^\.tool-versions$/) ||
    dig(/^FROM\s+(?:\S*\/)?ruby:(\d\.\d+)/im, /(^|\/)Dockerfile[\w.-]*$/i) ||
    dig(/rvm:\s*(?:\n\s*-\s*)?['"]?(\d\.\d+)/, /^\.travis\.yml$/);
  const entry = rubies.find((f) => path.dirname(f) === root && !/_(spec|test)\.rb$/.test(f) && served(f)) || null;
  return {
    root,
    gems,
    production,
    locked,
    hasLock: !!lock,
    rails,
    hint: hint?.version ? hint : null,
    samples,
    config: is('config.ru'),
    rakefile: is('Rakefile'),
    entry: entry && path.relative(root, entry),
    web: !!(rails || is('config.ru') || entry),
    bare: !gemfile,
    local: loads.some((n) => !n.startsWith('.') && mine(n)),
    db: { file: dbFile, adapter: get('adapter'), database: get('database'), username: get('username'), host: get('host') },
    migrates: files.some((f) => f.startsWith(here('db/migrate/'))) || is('db/schema.rb'),
    link: link && { kind: link[1], user: link[2] || null, host: link[3] || null, name: link[4] || null },
    schema: is('db/schema.rb') ? 'schema' : is('db/structure.sql') ? 'structure' : null,
    seeds: /^\s*[^#\s]/m.test(read(here('db/seeds.rb'), 20000)),
    webpacker: !!locked.webpacker || gems.includes('webpacker'),
    date: sh("git log -1 --format=%cs -- '*.rb' '*.erb' '*.haml' '*.slim' '*Gemfile*'").trim() || null,
    readable: Object.fromEntries(
      [
        'Gemfile',
        'config/routes.rb',
        dbFile,
        entry && path.relative(root, entry),
        'db/schema.rb',
        'db/seeds.rb',
        'config.ru',
        ...own
          .filter((f) => /(^|\/)app\/(controllers|models|views)\/.*\.(rb|erb|haml|slim)$/.test(f))
          .map((f) => path.relative(root, f))
          .slice(0, 14),
      ]
        .filter(Boolean)
        .filter(is)
        .map((f) => [f, read(here(f), 2500)]),
    ),
  };
})();
// PHP: the same questions, asked of .php files and Composer's lists.
const php = (() => {
  const src = own
    .filter(
      (f) =>
        /\.(php|inc|module)$/i.test(f) &&
        !/(^|\/)(tests?|docs?|examples?|vendor|system|laravel|bundles|node_modules|cache|storage)\//i.test(f),
    )
    .sort((a, b) => a.split('/').length - b.split('/').length)
    .slice(0, 500);
  if (!src.length) return null;
  const composers = own
      .filter((f) => /(^|\/)composer\.json$/.test(f) && !/(^|\/)(vendor|tests?|workbench|bundles)\//.test(f))
      .sort((a, b) => a.split('/').length - b.split('/').length),
    artisan = files.find((f) => /(^|\/)artisan$/.test(f)),
    json = (f) => {
      try {
        return JSON.parse(read(f, 200000));
      } catch {
        return {};
      }
    };
  // The page people open first. A folder made for the public wins over the top of the repo.
  const indexes = own
    .filter(
      (f) =>
        /(^|\/)index\.php$/i.test(f) &&
        !/(^|\/)(admin|install|includes?|system|vendor|tests?|docs?|application|app|assets|api|images|css|js)\//i.test(f),
    )
    .sort((a, b) => a.split('/').length - b.split('/').length);
  const index =
    indexes.find((f) => /(^|\/)(public|public_html|web|www|htdocs|webroot)\/index\.php$/i.test(f)) ||
    indexes[0] ||
    own.find((f) => /(^|\/)index\.html?$/i.test(f) && src.some((x) => path.dirname(x) === path.dirname(f))) ||
    null;
  const composer = artisan ? composers.find((f) => path.dirname(f) === path.dirname(artisan)) : composers[0],
    root = artisan
      ? path.dirname(artisan)
      : composer && index && !path.relative(path.dirname(composer), index).startsWith('..')
        ? path.dirname(composer)
        : index
          ? /(^|\/)(public|public_html|web|www|htdocs|webroot)\/index/i.test(index)
            ? path.dirname(path.dirname(index))
            : path.dirname(index)
          : '.';
  const here = (f) => path.join(root, f),
    is = (f) => files.includes(here(f)),
    pkg = composer ? json(composer) : {},
    need = { ...pkg.require, ...pkg['require-dev'] },
    locked = Object.fromEntries([...(json(here('composer.lock')).packages || [])].map((x) => [x.name, x.version]));
  const text = new Map(
      src.map((f) => [
        f,
        read(f, 60000)
          .replace(/\/\*[\s\S]*?\*\/|^\s*(\/\/|#).*$/gm, '')
          .replace(/([;,{}]\s*)\/\/.*$/gm, '$1'),
      ]),
    ),
    all = [...text.values()].join('\n');
  const laravel = (locked['laravel/framework'] || need['laravel/framework'] || '').match(/(\d+)(?:\.(\d+))?/),
    three = files.includes(here('laravel/laravel.php'));
  const version = three
    ? '3'
    : laravel
      ? Number(laravel[1]) >= 5 && !laravel[2]
        ? laravel[1]
        : `${laravel[1]}.${laravel[2] || 0}`
      : null;
  const ci = files.find((f) => /(^|\/)system\/(core|codeigniter)\/CodeIgniter\.php$/i.test(f)),
    named = {
      'symfony/symfony': 'Symfony',
      'symfony/framework-bundle': 'Symfony',
      'slim/slim': 'Slim',
      'silex/silex': 'Silex',
      'cakephp/cakephp': 'CakePHP',
      'yiisoft/yii2': 'Yii',
      'zendframework/zendframework': 'Zend Framework',
      'codeigniter/framework': 'CodeIgniter',
      'laravel/lumen-framework': 'Lumen',
    };
  const framework = version
    ? `Laravel ${version}`
    : ci
      ? 'CodeIgniter'
      : Object.entries(named).find(([k]) => need[k])?.[1] || null;
  const dbConf = version ? text.get(src.find((f) => /config\/database\.php$/.test(f))) || '' : '',
    used = version ? /['"]default['"]\s*=>\s*(?:env\(\s*['"]\w+['"]\s*,\s*)?['"](\w+)['"]/.exec(dbConf)?.[1] : null;
  const envText = read(here('.env.example'), 6000) + read(here('.env.sample'), 6000),
    envDb = /^DB_CONNECTION=(\w+)/m.exec(envText)?.[1];
  const db =
    { mysql: 'mysql', pgsql: 'pgsql', sqlite: 'sqlite' }[envDb || used] ||
    (version && !dbConf && !envText
      ? 'mysql'
      : version
        ? null
        : /\bmysqli?_connect\s*\(|\bmysql_pconnect\s*\(|new\s+\\?mysqli\s*\(|mysql:(host|dbname|unix_socket)|dbdriver['"]?\]?\s*=>?\s*['"]mysqli?['"]|['"](pdo_)?mysqli?['"]/i.test(
              all,
            )
          ? 'mysql'
          : /\bpg_connect\s*\(|pgsql:(host|dbname)|['"](pdo_)?pgsql['"]/i.test(all)
            ? 'pgsql'
            : /sqlite:|SQLite3\s*\(|sqlite_open/i.test(all)
              ? 'sqlite'
              : null);
  const names = [],
    add = (n) => {
      if (
        n &&
        !/^(mysqli?|localhost|root|utf-?8.*|database|db_?name|name|null|true|false|forge|homestead|your.*|password|user(name)?|sqlite|pgsql|default|test_?|.*_test)$/i.test(
          n,
        ) &&
        !names.includes(n)
      )
        names.push(n);
    };
  const sets = [
    /mysqli?_select_db\s*\([^'")]*['"]([\w-]+)['"]/g,
    /\bdbname=([\w-]+)/g,
    /define\s*\(\s*['"]\w*(?:DB_?NAME|DB_?DATABASE|DATABASE(?:_NAME)?|MYSQL_DB|DB)['"]\s*,\s*['"]([\w-]+)['"]/gi,
    /(?:mysqli_connect|new\s+\\?mysqli)\s*\([^,()]*,[^,()]*,[^,()]*,\s*['"]([\w-]+)['"]/gi,
    /\[\s*['"](?:database|dbname|db_name)['"]\s*\]\s*=\s*['"]([\w-]+)['"]/gi,
    /['"](?:database|dbname|db_name)['"]\s*=>\s*['"]([\w-]+)['"]/gi,
    /\$\w*(?:db_?name|database|dbase|mysql_db|sql_db|db)\s*=\s*['"]([\w-]+)['"]/gi,
  ];
  if (version && db)
    add(
      new RegExp(
        `['"]${db}['"]\\s*=>\\s*(?:array\\s*\\(|\\[)[\\s\\S]*?['"]database['"]\\s*=>\\s*(?:env\\(\\s*['"]\\w+['"]\\s*,\\s*)?['"]([\\w-]+)['"]`,
      ).exec(dbConf)?.[1],
    );
  else {
    const conf = [...text]
      .filter(([f]) => !/(^|\/)(install|setup|import|migrat)/i.test(f))
      .sort((a, b) => /config|settings|database|db|conn/i.test(b[0]) - /config|settings|database|db|conn/i.test(a[0]))
      .map((x) => x[1])
      .join('\n');
    for (const re of sets) for (const m of conf.matchAll(re)) add(m[1]);
  }
  const samples = own
    .filter((f) => f.startsWith(root === '.' ? '' : root + '/'))
    .map((f) => path.relative(root, f))
    .flatMap((f) => {
      const b = path.basename(f),
        dir = path.dirname(f),
        m =
          /^\.env\.(example|sample|dist)$/.test(b) && dir === '.'
            ? [0, '.env', '']
            : /config|setting|database|db|conn|parameters/i.test(b) && !/^(install|setup)\//.test(f)
              ? /^(.+?)[._-](?:example|sample|dist|default|template|new|orig)(\.\w+)?$/i.exec(b) ||
                (/^(?:example|sample|default)[._-](.+)$/i.exec(b) && [0, /^(?:example|sample|default)[._-](.+)$/i.exec(b)[1], ''])
              : null;
      return m && /^[\w./-]+$/.test(f) ? [{ from: f, to: path.join(dir, m[1] + (m[2] || '')) }] : [];
    })
    .filter((x) => !is(x.to))
    .filter((x, i, a) => a.findIndex((y) => y.to === x.to) === i)
    .slice(0, 6);
  const old =
    /\bmysql_(connect|pconnect|query|select_db)\s*\(/.test(all) && !/function\s+mysql_connect/.test(all)
      ? 'mysql_connect'
      : /\b(ereg|eregi|split)\s*\(\s*['"]/.test(all)
        ? 'ereg'
        : /\bmcrypt_encrypt\s*\(/.test(all)
          ? 'mcrypt'
          : version && Number(version) < 5.1
            ? 'mcrypt'
            : null;
  const phpNeed = pkg.require?.php
    ? { version: pkg.require.php, from: composer }
    : dig(/^FROM\s+(?:\S*\/)?php:([578]\.\d)/im, /(^|\/)Dockerfile[\w.-]*$/i) ||
      dig(/php:\s*(?:\n\s*-\s*)?['"]?([578]\.\d)/, /^\.travis\.yml$/);
  const plugin =
    !index && (/Plugin Name:/.test([...text.values()].slice(0, 12).join('\n')) || /Theme Name:/.test(read(here('style.css'))));
  return {
    root,
    site: index ? path.relative(root, path.dirname(index)) || '.' : '.',
    index,
    plugin,
    framework,
    laravel: version,
    composer: !!composer && Object.keys(pkg.require || {}).some((n) => n.includes('/')),
    lock: is('composer.lock'),
    vendored: files.some((f) => f === here('vendor/autoload.php')),
    hint: phpNeed,
    old,
    db,
    databases: names.slice(0, 5),
    users: [],
    mongo: /new\s+\\?Mongo(Client)?\s*\(|jenssegers\/mongodb|MongoDB\\\\Client/.test(all + Object.keys(need).join(' ')),
    redis: /new\s+\\?Redis\s*\(|predis\/predis/.test(all + (version ? '' : Object.keys(need).join(' '))),
    sqlite:
      version === '3'
        ? 'storage/database/application.sqlite'
        : version && Number(version) < 5
          ? 'app/database/production.sqlite'
          : version
            ? 'database/database.sqlite'
            : null,
    migrates: files.some(
      (f) =>
        (root === '.' || f.startsWith(root + '/')) &&
        !/(^|\/)(vendor|bundles|laravel)\//.test(f) &&
        /(^|\/)migrations\/.*\.php$/.test(f),
    ),
    seeds: /\$this->call\(|DB::table\(|::create\(/.test(
      own
        .filter((f) => /seed\w*\/.*\.php$/i.test(f))
        .map((f) => read(f, 20000).replace(/^\s*\/\/.*$/gm, ''))
        .join('\n'),
    ),
    samples,
    mix: !!(is('package.json') && /laravel-mix|laravel-elixir|vite/.test(read(here('package.json')))),
    floor: /\bmatch\s*\([^)]*\)\s*\{|\?->/.test(all)
      ? '8.0'
      : /\bfn\s*\(|\bprivate\s+\??(string|int|array|bool)\s+\$/.test(all)
        ? '7.4'
        : /\?\?|\)\s*:\s*\??(string|int|array|bool|void|self)\b|declare\s*\(\s*strict_types/.test(all)
          ? '7.0'
          : null,
    rewrites: own.some((f) => /(^|\/)\.htaccess$/.test(f) && /^\s*RewriteRule/im.test(read(f, 20000))),
    web: !!(index || artisan) && !plugin,
    date: sh("git log -1 --format=%cs -- '*.php' composer.json").trim() || null,
    readable: Object.fromEntries(
      [
        ...src.filter((f) => /(config|settings|database|db|conn)\w*\.(php|inc)$/i.test(f)).slice(0, 6),
        index,
        ...src.filter((f) => /(routes|web|header|login|register|functions)\.php$/i.test(f)).slice(0, 6),
        ...src.slice(0, 8),
        ...own.filter((f) => /(^|\/)\.htaccess$/.test(f)).slice(0, 2),
      ]
        .filter(Boolean)
        .slice(0, 16)
        .map((f) => [f, read(f, 2600)]),
    ),
  };
})();
// A page and nothing else: no server of its own, only files.
const still =
  own
    .filter((f) => /(^|\/)index\.html?$/i.test(f) && !/(^|\/)(docs?|tests?|examples?|coverage)\//i.test(f))
    .sort((a, b) => a.split('/').length - b.split('/').length)[0] || null;
const servesFiles = code
  .filter((f) => !front.test(f))
  .slice(0, 200)
  .some(
    (f) =>
      /sendfile|createReadStream|readFile\w*\([^)]*(html|url|path|file)/i.test(read(f, 60000)) &&
      /createServer/.test(read(f, 60000)),
  );
console.log(
  JSON.stringify({
    schema,
    servesFiles,
    py,
    rb,
    php,
    still,
    samples,
    runs,
    root: root || null,
    pkg,
    entry: entry || null,
    files: own.length,
    tree: own.filter((f) => !/\.(png|jpe?g|gif|svg|ogg|mp3|wav|woff2?|ttf|eot|ico)$/i.test(f)).slice(0, 160),
    vendored: files.some((f) => f.startsWith('node_modules/')),
    lock: ['package-lock.json', 'npm-shrinkwrap.json', 'yarn.lock', 'pnpm-lock.yaml'].filter((f) => fs.existsSync(at(f))),
    bower: fs.existsSync(at('bower.json')),
    codeDate: sh("git log -1 --format=%cs -- '*.js' '*.coffee' package.json").trim() || null,
    env: [...env].slice(0, 30),
    required: [...required],
    ports: [...new Set(ports)].slice(0, 6),
    external: [...external].slice(0, 20),
    caseClash: caseClash.slice(0, 40),
    homeCalls,
    socketCalls,
    nodeHint,
    unbuilt: unbuilt.slice(0, 5),
    serverRequired: [...serverRequired].slice(0, 40),
    packages,
    databases: [...databases].slice(0, 6),
    users: [...users].slice(0, 6),
    hosts: [...hosts].slice(0, 10),
    sql,
    migrations,
    settings: Object.fromEntries(settings.map((f) => [f, read(f, 2500)])),
    bowerDir: (() => {
      try {
        return JSON.parse(read(at('.bowerrc'))).directory || 'bower_components';
      } catch {
        return 'bower_components';
      }
    })(),
    readme: read(own.find((f) => /^readme/i.test(f)) || '', 5000),
    moreReadmes: Object.fromEntries(
      own
        .filter((f) => f.includes('/') && /(^|\/)readme[\w.]*$/i.test(f))
        .slice(0, 4)
        .map((f) => [f, read(f, 1800)]),
    ),
    entryText: entry ? read(at(entry), 7000) : '',
    pages: Object.fromEntries(pages.slice(0, 8).map((f) => [f, read(f, 3000)])),
  }),
);
