// Runs inside the lab, next to a fresh clone. Prints one JSON object describing what is there.
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const sh = (c) => { try { return execSync(c, { encoding: 'utf8', maxBuffer: 1e8 }); } catch { return ''; } };
const read = (f, n = 6000) => { try { return fs.readFileSync(f, 'utf8').slice(0, n); } catch { return ''; } };
const files = sh('git ls-files').split('\n').filter(Boolean);
const own = files.filter((f) => !/(^|\/)(node_modules|bower_components|vendor)\//.test(f));
const lower = new Map(own.map((f) => [f.toLowerCase(), f]));
const pages = own.filter((f) => /\.(html?|jade|pug|ejs|hbs|handlebars)$/i.test(f)).slice(0, 25);
const front = /(^|\/)(public|static|client|www|assets|examples?|frontend|docs?)\//i;
// Server code first, so that large projects are read where it matters.
const code = own.filter((f) => /\.(js|mjs|cjs|ts|coffee|json)$/i.test(f) && !/\.(min\.js|d\.ts)$/.test(f) && !/(^|\/)(test|spec|__tests__|e2e)s?\/|(^|\/)(package-lock|npm-shrinkwrap)\.json$/.test(f)).sort((a, b) => front.test(a) - front.test(b) || a.split('/').length - b.split('/').length);
const external = new Set(), caseClash = [], unbuilt = [];
for (const f of pages) {
  const t = read(f, 40000);
  for (const m of t.matchAll(/(?:src|href)\s*=\s*["']?((?:https?:)?\/\/[^"'\s)>]+\.(?:js|css))/gi)) external.add(m[1]);
  // Styles the author generated on their own machine and never committed: the page asks for x.css, the repo only has x.scss.
  for (const m of t.matchAll(/href\s*=\s*["']([^"':?#{}<%]+)\.css["']/gi)) {
    const want = m[1].replace(/^\.?\//, '').toLowerCase();
    if (/(^|\/)bower_components\//.test(want) || own.some((x) => x.toLowerCase().endsWith(want + '.css'))) continue;
    const from = own.find((x) => /\.(scss|sass|less)$/i.test(x) && (x.toLowerCase().replace(/\.\w+$/, '') === want || x.toLowerCase().replace(/\.\w+$/, '').endsWith('/' + want)));
    if (from && !unbuilt.includes(from)) unbuilt.push(from);
  }
  for (const m of t.matchAll(/(?:src|href)\s*=\s*["']([^"':?#{}<%]+\.(?:js|css|png|jpg|gif))["']/gi)) {
    const want = m[1].replace(/^\.?\//, '').toLowerCase();
    for (const [lo, real] of lower) if (lo.endsWith('/' + want) || lo === want) { if (!real.endsWith(m[1].replace(/^\.?\//, ''))) caseClash.push({ page: f, asks: m[1], actual: real }); break; }
  }
}
// The same slip in code: import Nav from '../components/Nav', when the file is nav.js.
const known = new Set(own.flatMap((f) => { const p = f.split('/'); return p.map((_, i) => p.slice(0, i + 1).join('/')); })), folded = new Map([...known].map((f) => [f.toLowerCase(), f]));
for (const f of own.filter((x) => /\.(jsx?|tsx?|mjs|vue|coffee)$/i.test(x)).slice(0, 1500)) for (const m of read(f, 60000).matchAll(/(?:require\(\s*|from\s+|import\s+|import\(\s*)['"](\.\.?\/[^'"?!]+)['"]/g)) {
  const want = path.posix.normalize(path.posix.join(path.posix.dirname(f), m[1])).replace(/\/$/, ''), ends = ['', '.js', '.jsx', '.ts', '.tsx', '.json', '.vue', '.css', '.coffee'], end = ends.some((e) => known.has(want + e)) ? null : ends.find((e) => folded.has((want + e).toLowerCase()));
  if (end == null || want.startsWith('..')) continue;
  const real = folded.get((want + end).toLowerCase()).split('/');
  (want + end).split('/').forEach((part, i) => { const at = real.slice(0, i), actual = [...at, real[i]].join('/'); if (part !== real[i] && !caseClash.some((c) => c.actual === actual && c.asks === [...at, part].join('/'))) caseClash.push({ page: f, asks: [...at, part].join('/'), actual, code: true }); });
}
// Browser code that calls the author's own computer.
const homeCalls = own.filter((f) => pages.includes(f) || (/\.(js|coffee)$/i.test(f) && /(^|\/)(public|static|client|www|assets|resources|app\/scripts|js)\//i.test(f)))
  .flatMap((f) => [...new Set([...read(f, 400000).matchAll(/https?:\/\/(?:localhost|127\.0\.0\.1)(?::(\d+))?/g)].map((m) => Number(m[1] || 80)))].map((port) => ({ file: f, port }))).slice(0, 20);
// A socket address glued together from a host and a port only worked on the author's network.
const socketCalls = own.filter((f) => /\.(js|coffee|html?)$/i.test(f) && front.test(f) || pages.includes(f)).slice(0, 400)
  .flatMap((f) => [...read(f, 400000).matchAll(/(['"])wss?:\/\/\1\s*\+\s*[\w.]+\s*\+\s*(['"]):\2\s*\+\s*[\w.]+/g)].map((m) => ({ file: f, text: m[0] }))).slice(0, 5);
// Which Node the author ran, where they wrote it down.
const dig = (re, ...names) => { for (const f of own.filter((x) => names.some((n) => n.test(x))).sort((a, b) => a.length - b.length)) { const m = re.exec(read(f, 20000)); if (m) return { version: m[1], from: f }; } return null; };
const nodeHint = dig(/v?(\d+(?:\.\d+)*)/, /^\.(nvmrc|node-version)$/) || dig(/^FROM\s+(?:\S*\/)?node:(\d+(?:\.\d+)*)/mi, /(^|\/)Dockerfile[\w.-]*$/i) || dig(/node_js:\s*(?:\n\s*-\s*)?['"]?(\d+(?:\.\d+)*)/, /^\.travis\.yml$/);
const env = new Set(), required = new Set(), serverRequired = new Set(); let ports = [];
for (const f of code.slice(0, 500)) {
  const t = read(f, 60000);
  if (!/(^|\/)(gruntfile|gulpfile|karma|webpack)/i.test(f)) for (const m of t.matchAll(/(?:require\(\s*|from\s+|import\s+)['"]([^.'"\/][^'"]*)['"]/g)) {
    const name = m[1].startsWith('@') ? m[1].split('/').slice(0, 2).join('/') : m[1].split('/')[0];
    required.add(name); if (!front.test(f)) serverRequired.add(name);
  }
  for (const m of t.matchAll(/process\.env\.([A-Z_][A-Z0-9_]*)/g)) env.add(m[1]);
  for (const m of t.matchAll(/(?:listen\(\s*|\bport['"]?\s*[:=,]\s*(?:process\.env\.\w+\s*\|\|\s*)?)(\d{4,5})/gi)) ports.push(Number(m[1]));
}
// The port that serves the pages comes before one that only carries sockets.
const web = new Set(code.slice(0, 200).flatMap((f) => [...read(f, 60000).matchAll(/\b(?:app|server|httpServer)\.listen\(\s*(\d{4,5})/g)].map((m) => Number(m[1]))));
ports = [...ports.filter((p) => web.has(p)), ...ports.filter((p) => !web.has(p))];
// Databases: names, users and hosts the project was written with, wherever they are written down.
const settings = own.filter((f) => /(^|\/)(\.env[\w.-]*|[\w.-]*(config|database|db|connection|knexfile|settings|ormconfig|default|development|local|sequelize)[\w.-]*\.(js|ts|py|json|ya?ml|coffee|example|sample|dist|env)|docker-compose[\w.-]*\.ya?ml|Procfile|app\.json)$/i.test(f) && !front.test(f) && !/(webpack|babel|tsconfig|jest|karma|eslint|tslint|angular|next\.config|test)/i.test(f)).slice(0, 14);
const dbText = [...new Set([...settings, ...code.slice(0, 120)])].map((f) => read(f, 30000)).join('\n'), databases = new Set(), users = new Set(), hosts = new Set();
for (const m of dbText.matchAll(/\b(?:postgres(?:ql)?|mysql|mariadb):\/\/([\w.-]+)?(?::[^@\s'"]*)?@?([\w.-]+)?(?::\d+)?\/([\w-]+)/g)) { databases.add(m[3]); if (m[1] && m[2]) users.add(m[1]); }
if (/postgres|mysql|mariadb|sequelize|knex|typeorm/i.test(dbText)) {
  for (const m of dbText.matchAll(/\b(?:database|db_?name|dbname|db|(?:postgres|mysql|pg|db)_?(?:db|database|name)|name)['"]?[ \t]*(?:=|:(?=[ \t'"]))[ \t]*(?:process\.env\.\w+\s*(?:\|\||\?\?)\s*)?['"]?([a-z][\w-]{1,50})(?![\w-]|\s*[.(])['"]?/gi)) if (!/^(process|config|env|true|false|null|undefined|string|name|database|mysql|postgres|mariadb|sqlite|require|test_?name)$/i.test(m[1]) && /data|db/i.test(m[0].split(/[:=]/)[0])) databases.add(m[1]);
  for (const m of dbText.matchAll(/\b(?:user(?:name)?|db_?user(?:name)?|(?:postgres|mysql|pg)_?user)['"]?\s*[:=]\s*(?:process\.env\.\w+\s*(?:\|\||\?\?)\s*)?['"]([a-z][\w-]{1,40})['"]/gi)) if (!/^(process|config|user|username|string|name)$/i.test(m[1])) users.add(m[1]);
}
for (const f of own.filter((x) => /(^|\/)docker-compose[\w.-]*\.ya?ml$/i.test(x)).slice(0, 3)) { let on = false; for (const l of read(f, 20000).split('\n')) { if (/^services:/.test(l)) on = true; else if (/^\S/.test(l)) on = false; const m = on && /^ {2}([a-z][\w-]*):\s*$/i.exec(l); if (m) hosts.add(m[1]); } }
const sql = own.filter((f) => /\.sql$/i.test(f)).slice(0, 25), migrations = own.filter((f) => /(^|\/)(migrations?|seed(er)?s?)\/.*\.(js|ts|sql)$/i.test(f)).slice(0, 12);
// The file that creates the tables, when there is exactly one it could be.
const makes = own.filter((f) => /\.(sql|ddl)$/i.test(f) && !/(^|\/)(tests?|migrations?|node_modules)\//i.test(f) && /create\s+table/i.test(read(f, 200000)));
const schemaFile = makes.length === 1 ? makes[0] : makes.filter((f) => /(^|[-_/])(schema|init|database|structure|tables|install|setup|create)[\w-]*\.\w+$/i.test(f)).length === 1 ? makes.find((f) => /(^|[-_/])(schema|init|database|structure|tables|install|setup|create)[\w-]*\.\w+$/i.test(f)) : null;
const schema = schemaFile && { file: schemaFile, own: /^\s*(create\s+database|use\s+)/im.test(read(schemaFile, 200000)), mysql: /engine\s*=|auto_increment|`/i.test(read(schemaFile, 200000)) };
const packages = own.filter((f) => path.basename(f) === 'package.json').slice(0, 12);
const root = ['.', ...new Set(own.filter((f) => path.basename(f) === 'package.json').map((f) => path.dirname(f)))].find((d) => fs.existsSync(path.join(d, 'package.json')));
const at = (f) => path.join(root || '.', f);
let pkg = null; try { pkg = JSON.parse(read(at('package.json'), 200000)); } catch { /* reported as missing */ }
const told = own.filter((f) => /(^|\/)readme[\w.]*$/i.test(f)).slice(0, 6).flatMap((f) => [...read(f, 40000).matchAll(/\bnode\s+([\w./-]+)/g)].map((m) => m[1])); // what the instructions say to run
const entry = [pkg?.main, /(?:^|\s)(?:node|nodemon|supervisor|forever|babel-node|ts-node)\s+([\w./-]+)/.exec(pkg?.scripts?.start || '')?.[1], 'server.js', 'app.js', 'index.js', 'web.js', 'main.js', 'bin/www', 'server/index.js', 'src/server.js', ...told].filter(Boolean).flatMap((f) => [f, f + '.js', f + '/index.js']).find((f) => fs.existsSync(at(f)) && fs.statSync(at(f)).isFile());
// Settings the author asks every newcomer to copy into place: local-dist.js to local.js, config.json.example to config.json.
const prose = own.filter((f) => /(^|\/)(readme|install|setup|getting.?started|contributing|dockerfile)[\w.-]*$|^bin\/|\.sh$|^\.travis\.yml$/i.test(f)).slice(0, 25).map((f) => read(f, 40000)).join('\n');
const samples = own.filter((f) => (!front.test(f) || /(^|\/)config\//.test(f)) && !/(^|\/)(tests?|spec|examples?)\//i.test(f)).flatMap((f) => {
  const b = path.basename(f), m = /^(.+?)[-._](?:example|sample|dist|template)(\.\w+)?$/i.exec(b); if (!m) return [];
  const to = m[1] + (m[2] || ''), full = path.join(path.dirname(f), to); if (files.includes(full) || !/^[\w./-]+$/.test(f)) return [];
  const wanted = to === '.env' ? !!(pkg?.dependencies?.dotenv || pkg?.devDependencies?.dotenv) || prose.includes(b) : prose.includes(b);
  if (!wanted) return [];
  const port = Number((/^\s*['"]?(?:PORT|port)['"]?\s*[:=]\s*['"]?(\d{4,5})\b/m.exec(read(f, 40000)) || [])[1]); // the app will listen where its settings say
  return [{ from: f, to: full, ...(port ? { port } : {}) }];
}).slice(0, 5);
const runs = [...new Set([...Object.values(pkg?.scripts || {}).join(' ').matchAll(/(?:^|[\s(])(\.?\/?[\w-][\w./-]*)/g)].map((m) => m[1]))].filter((f) => f.includes('/') && fs.existsSync(at(f)) && fs.statSync(at(f)).isFile()).slice(0, 20);
// Python: the same questions, asked of .py files.
const py = (() => {
  const src = own.filter((f) => /\.py$/i.test(f) && !/(^|\/)(tests?|docs?|examples?|migrations|site-packages|venv|env)\/|(^|\/)test_/i.test(f)).sort((a, b) => a.split('/').length - b.split('/').length).slice(0, 400);
  if (!src.length) return null;
  const text = new Map(src.map((f) => [f, read(f, 60000)])), all = [...text.values()].join('\n'), imports = new Set();
  for (const m of all.matchAll(/^[ \t]*(?:from\s+([A-Za-z_]\w*)[\w.]*\s+import\b|import\s+([A-Za-z_][\w., \t]*))/gm)) for (const n of m[1] ? [m[1]] : m[2].split(',').map((x) => x.trim().split(/[\s.]/)[0])) if (n) imports.add(n);
  for (const m of all.matchAll(/\bflask\.?ext\.(\w+)|\bfrom\s+flask\.?ext\s+import\s+(\w+)/g)) imports.add('flask_' + (m[1] || m[2])); // Flask's old way to name its extensions
  imports.delete('flaskext');
  const makesDb = src.find((f) => /^(init_?db|create_?db|db_?create|db_?init|setup_?db|create_tables|init_database|database_setup)\.py$/i.test(path.basename(f)) && /create_all|create table|executescript|init_db|create_tables|metadata\.create/i.test(text.get(f))) || null;
  const top = (re) => own.filter((f) => re.test(path.basename(f)) && !/(^|\/)(docs?|tests?|examples?|node_modules)\//i.test(f)).sort((a, b) => a.split('/').length - b.split('/').length);
  const manage = top(/^manage\.py$/).find((f) => /django/i.test(read(f))) || null;
  const lists = own.filter((f) => /(^|\/)([\w-]*requirements?[\w-]*\.(txt|pip)|requirements\/\w+\.txt)$/i.test(f) && !/(test|docs?|ci|lint)[\w-]*\.(txt|pip)$|(^|\/)(tests?|docs?)\//i.test(f));
  const order = [/(^|\/)requirements\.txt$/i, /(^|\/)requirements\/(dev|development|local|base|common)\.txt$/i, /(^|\/)requirements/i, /./];
  const req = order.map((re) => lists.filter((f) => re.test(f)).sort((a, b) => a.split('/').length - b.split('/').length)[0]).find(Boolean);
  const listed = lists.flatMap((f) => read(f, 30000).split('\n').map((l) => /^\s*([A-Za-z][\w.-]*)/.exec(l)?.[1]).filter(Boolean));
  const project = ['pyproject.toml', 'setup.py'].map((n) => top(new RegExp('^' + n.replace('.', '\\.') + '$'))[0]).find(Boolean) || null;
  if (project) for (const m of read(project, 40000).matchAll(/['"]([A-Za-z][\w.-]*)\s*(?:[=<>~!\[][^'"]*)?['"]/g)) listed.push(m[1]);
  const pipfile = top(/^Pipfile$/)[0]; if (pipfile) for (const m of read(pipfile, 20000).matchAll(/^["']?([\w.-]+)["']?\s*=\s*["'{]/gm)) listed.push(m[1]);
  const web = /^web:\s*(.+)$/m.exec(read(top(/^Procfile$/)[0] || ''))?.[1]?.trim() || null;
  const runs = (f) => /__main__|\.run\(|serve_forever|\.listen\(/.test(text.get(f)) && /\b(app|application|web|server|socketio|bottle|uvicorn|cherrypy|ioloop|IOLoop|httpd|manager)\w*(\.\w+\(\))*\.(run|listen|start|quickstart|serve_forever)\(|\brun\(\s*(app|host|port|server|reloader)/.test(text.get(f));
  const good = src.filter(runs), named = ['app.py', 'run.py', 'runserver.py', 'server.py', 'main.py', 'wsgi.py', 'application.py', 'index.py', 'web.py'];
  const entry = good.find((f) => named.includes(path.basename(f))) || good[0] || src.find((f) => named.includes(path.basename(f))) || null;
  const vHint = dig(/^\s*(?:python-)?([23](?:\.\d+)*)/, /^(runtime\.txt|\.python-version)$/) || dig(/python_version\s*=\s*["']([23][\d.]*)/, /^Pipfile$/) || dig(/^FROM\s+(?:\S*\/)?python:([23](?:\.\d+)*)/mi, /(^|\/)Dockerfile[\w.-]*$/i)
    || dig(/^python\s*=\s*["'][~^>=]*([23]\.\d+)/m, /^pyproject\.toml$/) || dig(/python:\s*(?:\n\s*-\s*)?['"]?([23]\.\d+)/, /^\.travis\.yml$/);
  const seen = []; for (const m of all.matchAll(/\bport['"]?\s*[=:,]\s*(?:int\()?(?:os\.environ(?:\.get)?\W*['"]\w+['"]\s*,\s*)?['"]?(\d{4,5})|\.listen\(\s*(\d{4,5})/gi)) seen.push(Number(m[1] || m[2]));
  const settingsText = src.filter((f) => /settings|config|local/i.test(f)).slice(0, 20).map((f) => text.get(f)).join('\n');
  const frame = /\b(flask|django|bottle|tornado|web|cherrypy|pyramid|falcon|fastapi|aiohttp|sanic|starlette|webapp2|klein|twisted|quart|dash|streamlit|gradio|BaseHTTPServer|http)\b/i;
  const date = sh("git log -1 --format=%cs -- '*.py' '*requirements*.txt'").trim() || null;
  const names = [...new Set([...all.matchAll(/['"]([A-Za-z_]\w*)\.(?:urls|settings|wsgi)\b|^\s*from\s+([A-Za-z_]\w*)(?:\.\w+)*\s+import/gm)].map((m) => m[1] || m[2]))];
  return { date, makesDb, names, manage, requirements: req ? [req] : [], listed: [...new Set(listed)], project, entry, runs: !!good.length, web, hint: vHint, ports: [...new Set(seen)].slice(0, 6), imports: [...imports],
    modules: [...new Set(src.flatMap((f) => [path.basename(f, '.py'), ...f.split('/').slice(0, -1)]))],
    py2: /^[ \t]*print\s+["'\w]|^[ \t]*except\s+[\w.()]+\s*,\s*\w+\s*:|^[ \t]*(import|from)\s+(urllib2|ConfigParser|StringIO|Queue|httplib|cPickle|urlparse|Cookie|HTMLParser)\b|\bxrange\(|\.has_key\(|\.iteritems\(/m.test(all),
    floor: /^\s*match\s+[\w.]+:\s*$/m.test(all) ? '3.10' : /:=/.test(all) ? '3.8' : /\bf["'][^"'\n]*\{/.test(all) ? '3.6' : /\basync\s+def\b/.test(all) ? '3.5' : null,
    migrations: own.some((f) => /(^|\/)migrations\/0001_\w+\.py$/.test(f) && /migrations\.Migration/.test(read(f))), dbText: [settingsText.slice(0, 40000), ...all.split('\n').filter((l) => /dbn\s*=|:\/\/|create_engine|DATABASE|redis/i.test(l)).slice(0, 80)].join('\n').slice(0, 60000),
    databases: [...new Set([...all.matchAll(/['"]NAME['"]\s*:\s*['"]([A-Za-z][\w-]*)['"]|dbn\s*=\s*['"]\w+['"][^)]*\bdb\s*=\s*['"]([\w-]+)/g)].map((m) => m[1] || m[2]))].slice(0, 4),
    framework: [...imports].find((n) => frame.test(n) && n.length < 15) || null, root: path.dirname(manage || req || pipfile || project || entry || '.'), readable: Object.fromEntries([manage, entry, req, project, ...src.filter((f) => /(^|\/)(settings|config|models|views|urls|routes)[\w]*\.py$/.test(f))].filter(Boolean).slice(0, 9).map((f) => [f, read(f, 4000)])) };
})();
