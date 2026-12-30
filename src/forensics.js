// Turns a survey into a first recipe, with a reason for each choice. No AI here.
import path from 'node:path';
import { builtinModules } from 'node:module';
import { nodeFor } from './recipe.js';
import { firstPython } from './python.js';
import { firstRuby, gemCheck } from './ruby.js';
import { firstPhp } from './php.js';
import { mongoFor, mysqlFor, postgresFor, schemaFix } from './services.js';
const day = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);

/** Reads "npm start" the way npm would, down to the processes it really runs, without the tools that only watch for changes. */
export function readStart(pkg, { runs = [], entry } = {}) {
  const scripts = pkg.scripts || {},
    better = pkg.betterScripts || {},
    unquote = (x) => x.replace(/^(['"])(.*)\1$/, '$2');
  const words = (x) => x.match(/"[^"]*"|'[^']*'|\S+/g) || [];
  const env = (o) => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [k, String(v)]));
  const one = (line, own, depth) => {
    // one command, no && or &
    let w = words(line.split(/\s\|\s/)[0].trim()),
      e = { ...own };
    for (;;) {
      if (/^(cross-env|env|exec)$/.test(w[0] || '')) w.shift();
      else if (/^[A-Za-z_]\w*=/.test(w[0] || '')) {
        const [k, ...v] = w.shift().split('=');
        e[k] = unquote(v.join('='));
      } else break;
    }
    const cmd = w.join(' '),
      via = /^(?:npm run(?:-script)?|yarn(?: run)?)\s+([\w:.-]+)$/.exec(cmd),
      bnr = /^(?:better-npm-run|bnr)\s+([\w:.-]+)$/.exec(cmd);
    if (depth > 4) return [];
    if (via && scripts[via[1]]) return all(scripts[via[1]], e, depth + 1);
    if (bnr && better[bnr[1]]) {
      const b = better[bnr[1]];
      return typeof b === 'string' ? all(b, e, depth + 1) : all(b.command || '', { ...e, ...env(b.env) }, depth + 1);
    }
    if (/^(concurrent|concurrently|run-p|npm-run-all)$/.test(w[0] || '')) {
      const named = /^(run-p|npm-run-all)$/.test(w[0]);
      return w
        .slice(1)
        .filter((x) => (named ? !x.startsWith('-') : /^["']/.test(x)))
        .flatMap((x) => all(named ? `npm run ${unquote(x)}` : unquote(x), e, depth + 1));
    }
    if (/^(nodemon|supervisor|node-dev|node-supervisor|nodejs)$/.test(w[0] || '') || (w[0] === 'forever' && w.length > 1))
      w = ['node', ...w.slice(1).filter((x) => x !== 'start')];
    const file = w[0] === 'node' ? w.slice(1).find((x) => !x.startsWith('-')) : w[0];
    if (w[0] === 'node' && file) return [{ start: w.join(' '), env: e }];
    if (file && runs.includes(file))
      return [{ start: `${file.includes('/') && !/^[./]/.test(file) ? './' : ''}${w.join(' ')}`, env: e }];
    return [];
  };
  const before = [];
  const all = (text, own, depth) => {
    const parts = text
        .split('&&')
        .map((x) => x.trim())
        .filter(Boolean),
      last = parts.pop() || '';
    for (const p of parts) if (/migrat|seed|\bdb[:.-]|schema|\bsync/i.test(p) && !/[`$]/.test(p)) before.push(p);
    return last
      .split(/\s&\s/)
      .filter((x) => !/^\(?\s*(sleep|open)\b/.test(x.trim()))
      .flatMap((x) => one(x, own, depth));
  };
  const procs = scripts.start ? all(scripts.start, {}, 0) : [],
    [main, ...rest] = procs;
  return {
    start: main?.start || (entry ? `node ${entry}` : 'node app.js'),
    env: main?.env || {},
    also: rest.slice(0, 3),
    before,
  };
}

// Front-end projects are started by their framework's own tool. The author's `npm start` is used rather than a production build, which is stricter and refuses pages the author could see.
const CRA = { BROWSER: 'none', DISABLE_ESLINT_PLUGIN: 'true', SKIP_PREFLIGHT_CHECK: 'true' };
const TOOLS = [
  {
    re: /\b(react-scripts|react-app-rewired|craco)\s+start\b/,
    name: 'Create React App',
    pkg: 'react-scripts',
    webpack5: 5,
    start: (m) => `${m[1]} start`,
    env: (port) => ({ ...CRA, PORT: String(port) }),
  },
  {
    re: /\bnext(\s+(dev|start))?(?=\s*($|-|&&))/,
    name: 'Next.js',
    pkg: 'next',
    webpack5: 11,
    start: (m, port) => `next dev -p ${port}`,
    env: () => ({ NEXT_TELEMETRY_DISABLED: '1' }),
  },
  {
    re: /\bnuxt(\s+(dev|start))?(?=\s*($|-|&&))/,
    name: 'Nuxt',
    pkg: 'nuxt',
    webpack5: 3,
    start: () => 'nuxt',
    env: (port) => ({ PORT: String(port), NUXT_TELEMETRY_DISABLED: '1' }),
  },
  {
    re: /\bvue-cli-service\s+serve\b/,
    name: 'Vue',
    pkg: '@vue/cli-service',
    webpack5: 5,
    start: (m, port) => `vue-cli-service serve --port ${port}`,
  },
  {
    re: /\bng\s+serve\b/,
    name: 'Angular',
    pkg: '@angular/cli',
    webpack5: 12,
    start: (m, port) => `ng serve --port ${port}`,
    env: () => ({ NG_CLI_ANALYTICS: 'false' }),
  },
  {
    re: /\bgatsby\s+develop\b/,
    name: 'Gatsby',
    pkg: 'gatsby',
    webpack5: 3,
    start: (m, port) => `gatsby develop -p ${port}`,
    env: () => ({ GATSBY_TELEMETRY_DISABLED: '1' }),
  },
  {
    re: /\b(webpack-dev-server|webpack\s+serve)\b[^&|;]*/,
    name: 'webpack',
    pkg: 'webpack',
    webpack5: 5,
    start: (m, port) => `${m[0].replace(/\s--(open|port)\b(?:[= ]\d+)?/g, '').trim()} --port ${port}`,
  },
  {
    re: /\bvite(?=\s*($|-|&&|dev\b|serve\b))/,
    name: 'Vite',
    pkg: 'vite',
    webpack5: 0,
    start: (m, port) => `vite --port ${port}`,
  },
];
/** How a front-end project starts, or null when a server of its own does it. */
export function toolStart(pkg, runs = []) {
  const scripts = pkg?.scripts || {},
    key = ['start', 'dev', 'serve', 'develop'].find((k) => scripts[k]);
  if (!key || (scripts.start && readStart(pkg, { runs }).start !== 'node app.js')) return null;
  let line = scripts[key];
  for (let n = 0; n < 4; n++) {
    const via = /(?:^|\s)(?:npm run|yarn(?: run)?)\s+([\w:.-]+)/.exec(line);
    if (via && scripts[via[1]] && scripts[via[1]] !== line) line = scripts[via[1]];
    else break;
  }
  for (const t of TOOLS) {
    const m = t.re.exec(line);
    if (!m) continue;
    const port =
      Number(/(?:^|\s)PORT=(\d{4,5})\b/.exec(line)?.[1] || /(?:--port|-p)[= ](\d{4,5})\b/.exec(line)?.[1]) ||
      (t.name === 'Angular' ? 4200 : 3000);
    const v = Number(/\d+/.exec({ ...pkg.devDependencies, ...pkg.dependencies }[t.pkg] || '')?.[0]);
    return { name: t.name, port, start: t.start(m, port), env: t.env?.(port) || {}, oldHash: v < t.webpack5 };
  }
  return null;
}

/** Settings every newcomer is told to copy into place. */
export const sampleFix = (s) =>
  (s.samples || [])
    .map(({ from, to }) => ({ from: path.posix.relative(s.root || '.', from), to: path.posix.relative(s.root || '.', to) }))
    .filter((x) => !x.from.startsWith('..'))
    .map(({ from, to }) => ({
      why: `Its instructions say to copy ${from} to ${path.posix.basename(to)}`,
      sh: `cp -n '${from}' '${to}'`,
      setup: true,
    }));

const NODE_SERVER = /^(express|koa|hapi|@hapi\/hapi|connect|restify|sails|fastify|next|nuxt|meteor|@nestjs\/core|socket\.io|ws)$/;
/** What kind of project is this? The code that serves the pages decides, not the tools around it. */
export function kindOf(s) {
  const nodeSide =
    Object.keys(s.pkg?.dependencies || {}).some((n) => NODE_SERVER.test(n)) || /(^|\s)node\s/.test(s.pkg?.scripts?.start || '');
  if (s.rb?.web && !nodeSide) return 'ruby';
  if (s.php?.web && !nodeSide) return 'php';
  if (s.py && !nodeSide && (s.py.manage || s.py.framework)) return 'python';
  const served = s.pkg
    ? nodeSide || toolStart(s.pkg, s.runs) || s.entry || s.pkg.scripts?.start
    : s.entry && (s.serverRequired || []).length;
  return !served && s.still ? 'static' : 'node';
}

/** Only pages: the smallest web server there is, and whatever the browser needs. */
function firstStatic(s, repoDate) {
  const date = s.codeDate || repoDate,
    dir = path.posix.dirname(s.still),
    node = nodeFor(date, s.nodeHint?.version || '');
  const build = s.pkg?.scripts?.build ? 'build' : null;
  return {
    recipe: {
      bare: !s.pkg,
      node: '18.20.8',
      before: null,
      manager: 'npm',
      dropDev: true,
      add: ['http-server@14.1.1'],
      bower: s.bower,
      services: [],
      dir: '.',
      fixes: [...mechanicalFixes({ ...s, root: '.' }), ...styleFix({ ...s, root: '.' }), ...sampleFix({ ...s, root: '.' })],
      env: {},
      start: `http-server ${dir === '.' ? '.' : `'${dir}'`} -p 3000 -c-1`,
      port: 3000,
    },
    why: [
      `Code last changed ${date}. It is pages only, with no server of its own, so a small file server shows them`,
      ...(build ? [`It has a build step (${build}) for the tools of its time, Node ${node}`] : []),
    ],
  };
}

export function firstRecipe(s, repoDate, repoName) {
  const kind = kindOf(s);
  if (kind === 'ruby') return firstRuby(s, repoDate);
  if (kind === 'php') return firstPhp(s, repoDate);
  if (kind === 'python') return firstPython(s, repoDate, repoName);
  if (kind === 'static') return firstStatic(s, repoDate);
  // Before 2012 or so many projects never wrote down their packages. The code still says which ones it loads.
  const bare = !s.pkg,
    needed = bare
      ? (s.serverRequired || []).filter((n) => !builtinModules.includes(n) && n !== 'sys' && /^(@[\w.-]+\/)?[\w.-]+$/.test(n))
      : [];
  if (bare && !s.entry && (s.php || s.rb))
    throw new Error(
      `It holds ${s.php ? 'PHP' : 'Ruby'} code but no page to open. It may be a plugin, a theme or one part of a bigger app.`,
    );
  if (bare && (!s.entry || !needed.length))
    throw new Error('It has no package.json, and its code does not show which packages it needs.');
  if (bare) s = { ...s, pkg: { dependencies: Object.fromEntries(needed.map((n) => [n, '*'])) } };
  const date = s.codeDate || repoDate,
    why = [];
  const deps = { ...s.pkg.dependencies },
    dev = s.pkg.devDependencies || {},
    scripts = s.pkg.scripts || {};
  const engine = s.pkg.engines?.node || '';
  const said =
    !/^\s*[~^=v]?\d[\d.x*]*\s*$/.test(engine) &&
    s.nodeHint &&
    (nodeFor('', s.nodeHint.version) !== nodeFor('', '') || s.nodeHint.version.startsWith('0.10'))
      ? s.nodeHint
      : null;
  const node = nodeFor(date, said ? said.version : engine);
  why.push(
    `Code last changed ${date}, so Node ${node}${said ? ` (${path.posix.basename(said.from)} says ${said.version})` : engine ? ` (the project asks for ${engine})` : ''}`,
  );
  if (bare)
    why.push(
      `It has no package.json. Its code loads ${needed.join(', ')}, so ${needed.length > 1 ? 'those are' : 'that is'} installed`,
    );
  const services = [];
  const has = (...n) => n.some((k) => deps[k]);
  const all = { ...deps, ...Object.fromEntries((s.serverRequired || []).map((n) => [n, '*'])) },
    uses = (...n) => n.some((k) => all[k]);
  if (
    has(
      'mongoose',
      'mongodb',
      'mongojs',
      'mongoskin',
      'connect-mongo',
      'monk',
      '@nestjs/mongoose',
      'typegoose',
      '@typegoose/typegoose',
    )
  ) {
    const v = mongoFor(date);
    services.push(`mongodb@${v}`);
    why.push(`It talks to MongoDB, so MongoDB ${v} from the same era`);
  }
  if (has('redis', 'ioredis', 'connect-redis', 'kue', 'bull', 'then-redis')) {
    services.push('redis');
    why.push('It talks to Redis');
  }
  if (uses('pg', 'pg-promise', 'postgres', 'connect-pg-simple', 'pg-native')) {
    const v = postgresFor(date);
    services.push(`postgres@${v}`);
    why.push(`It talks to PostgreSQL, so PostgreSQL ${v} from the same era`);
  } else if (uses('mysql', 'mysql2', 'mariadb', 'express-myconnection', 'promise-mysql')) {
    const v = mysqlFor(date);
    services.push(v);
    why.push(v.includes('@') ? `It talks to MySQL, so MySQL ${v.slice(6)} from the same era` : 'It talks to MySQL');
  } // one is enough when a project supports several
  const sqlUsed = services.some((x) => /^(postgres|mysql)/.test(x)),
    databases = sqlUsed ? [...(s.databases || [])] : [],
    users = sqlUsed ? s.users || [] : [];
  if (databases.length)
    why.push(`Its settings name the database ${databases.join(', ')}, so ${databases.length > 1 ? 'they are' : 'it is'} created`);
  const hosts = (s.hosts || []).filter((h) => h !== 'localhost');
  const tool = toolStart(s.pkg, s.runs),
    begun = tool ? { ...readStart(s.pkg, s), start: tool.start, env: tool.env, also: [] } : readStart(s.pkg, s),
    { PORT: ownPort, ...env } = begun.env,
    start = begun.start;
  if (tool) {
    if (ownPort) env.PORT = ownPort;
    // webpack 4 hashes with md4, which Node 17 and later refuse by default.
    if (tool.oldHash && Number(node.split('.')[0]) >= 17) env.NODE_OPTIONS = '--openssl-legacy-provider';
    why.push(`It is a ${tool.name} project, so it starts the way its author started it: ${start}`);
  }
  // The code takes its database's address from its surroundings, as its host used to provide it.
  const urls = sqlUsed
    ? s.env.filter(
        (k) =>
          !env[k] &&
          /^(\w+_)?(DB|DATABASE|PG|POSTGRES|POSTGRESQL|MYSQL|MARIADB|SQL|CLEARDB_DATABASE|JAWSDB)_(URL|URI)$/.test(k) &&
          !/TEST|MONGO|REDIS/.test(k),
      )
    : [];
  if (urls.length) {
    const pg = services.some((x) => x.startsWith('postgres'));
    if (!databases.length) databases.push('app');
    for (const k of urls) env[k] = `${pg ? 'postgres://postgres@127.0.0.1:5432' : 'mysql://root@127.0.0.1:3306'}/${databases[0]}`;
    why.push(`It reads its database's address from ${urls.join(' and ')}, so that points at the new database`);
  }
  if (begun.also.length)
    why.push(`npm start runs ${begun.also.length + 1} programs: ${[start, ...begun.also.map((a) => a.start)].join(' and ')}`);
  const usesPort = s.env.includes('PORT');
  const toldPort = (s.samples || []).map((x) => x.port).find((p) => p >= 1024 && ![27017, 6379, 5432, 3306].includes(p));
  const port = tool
    ? tool.port
    : Number(ownPort) >= 1024
      ? Number(ownPort)
      : toldPort
        ? toldPort
        : usesPort
          ? 4000
          : s.ports.find((p) => p >= 1024 && ![27017, 6379, 5432, 3306].includes(p)) || 3000;
  if (toldPort && port === toldPort) why.push(`Its settings file names the port: ${port}`);
  else if (!usesPort && !tool) why.push(`The port is fixed in the code: ${port}`);
  const before =
    s.vendored ||
    s.lock.includes('package-lock.json') ||
    s.lock.includes('npm-shrinkwrap.json') ||
    s.lock.includes('yarn.lock') ||
    s.lock.includes('pnpm-lock.yaml')
      ? null
      : day(date, 3);
  why.push(before ? `Packages as npm offered them on ${before}` : 'Package versions come from the repo itself');
  const needsBuild = ['build', 'postinstall', 'prestart', 'heroku-postbuild'].some((k) => scripts[k]);
  if (Object.keys(dev).length && !needsBuild && !tool)
    why.push('Development tools left out: nothing here builds with them, and they rot first');
  // A socket server and a page that nobody serves: the author had some web server in front. Pages may load files from next to their folder, so the whole project is served.
  const SERVES =
    /^(express|connect|koa|koa-static|hapi|restify|sails|fastify|node-static|serve-static|send|ecstatic|st|union|flatiron|paperboy|http-server|director|geddy|tako|derby|meteor)$/;
  const alone =
    s.still &&
    (s.serverRequired || []).some((n) =>
      /^(ws|websocket|websocket-server|socket\.io|sockjs|faye|engine\.io|nowjs|primus|uws)$/.test(n),
    ) &&
    !(s.serverRequired || []).some((n) => SERVES.test(n)) &&
    !s.servesFiles;
  const front = alone
    ? [
        { path: '/', dir: '.' },
        { path: 'ws', port },
      ]
    : [];
  if (alone) why.push(`Its server only speaks to the page over a socket, and nothing serves the page itself (${s.still})`);
  const manager = s.lock.some((l) => /^(package-lock|npm-shrinkwrap)/.test(l))
    ? 'npm'
    : s.lock.includes('yarn.lock')
      ? 'yarn'
      : s.lock.includes('pnpm-lock.yaml')
        ? 'pnpm'
        : 'npm';
  // The build step its host would have run.
  const buildStep = tool ? null : ['build', 'heroku-postbuild', 'compile'].find((k) => scripts[k]) || null;
  const after =
    scripts.postinstall &&
    scripts.postinstall !== scripts[buildStep] &&
    !/^\s*(\S*bower|npm run (build|heroku-postbuild|compile))\b[^&;|]*$/.test(scripts.postinstall)
      ? 'postinstall'
      : null;
  const setup = [buildStep, after]
    .filter(Boolean)
    .map((k) => ({ why: `The project has a build step (${k}), so it is run`, sh: `old npm run ${k}`, setup: true }));
  for (const b of begun.before)
    setup.push({
      why: `npm start does this first: ${b}`,
      sh: `old env PATH="$PWD/node_modules/.bin:$OLDBIN:$PATH" ${b}`,
      setup: true,
    });
  if (begun.before.length) why.push(`It prepares its database before starting (${begun.before.join(', ')})`);
  // A client or server in its own folder has its own packages.
  const installs = (s.packages || [])
    .map((f) => path.posix.dirname(f))
    .filter(
      (d) => d !== (s.root || '.') && /^(client|frontend|front|web|ui|server|backend|api|app)$/i.test(d) && !s.pkg.workspaces,
    );
  if (installs.length) why.push(`${installs.join(' and ')} ${installs.length > 1 ? 'have their' : 'has its'} own packages`);
  const add = [...needed];
  const dropDev = !(tool || needsBuild || buildStep || installs.length);
  // Packages with C++ parts need compiling, because install scripts are skipped. Build tools count when the project builds.
  const kept = { ...(dropDev ? {} : dev), ...deps, ...s.pkg.optionalDependencies };
  const native = Object.keys(kept).filter((k) =>
    [
      'sqlite3',
      'better-sqlite3',
      'bcrypt',
      'node-sass',
      'canvas',
      'argon2',
      'libxmljs',
      'sharp',
      'leveldown',
      'bignum',
      'kerberos_sspi',
    ].includes(k),
  );
  if (
    !native.includes('node-sass') &&
    (/(^|[ ^~>=])[0-4]\./.test(kept['gulp-sass'] || '') || /(^|[ ^~>=])[01]\./.test(kept['grunt-sass'] || ''))
  )
    native.push('node-sass');
  if (native.length)
    why.push(
      `${native.join(', ')} ${native.length > 1 ? 'have' : 'has'} C++ parts, so ${native.length > 1 ? 'they are' : 'it is'} compiled for that Node`,
    );
  // Old versions of sharp fetch their image library from a site that closed in 2021. The oldest ones that fetch it from GitHub do the same job.
  const sharp = Number((String(kept.sharp || '').match(/0\.(\d+)/) || [])[1]);
  if (native.includes('sharp') && sharp < 22 && Number(node.split('.')[0]) >= 6) {
    add.push('sharp@0.22.1');
    why.push(
      'sharp fetches its image library from a site that has closed, so the first version that gets it from GitHub is used',
    );
  }
  if (!needsBuild)
    for (const k of Object.keys(dev)) {
      if (!deps[k] && (s.required || []).includes(k) && /^[\w./~^:<>=*-]+$/.test(dev[k])) {
        add.push(`${k}@${dev[k]}`);
        why.push(`${k} is listed as a development tool, but the server itself loads it`);
      }
    }
  return {
    recipe: {
      bare,
      node,
      before,
      manager,
      native,
      installs,
      databases,
      users,
      hosts,
      dropDev,
      add,
      bower: s.bower,
      services,
      dir: s.root || '.',
      fixes: [
        ...mechanicalFixes(s),
        ...homeFix(s, port),
        ...socketFix(s),
        ...styleFix(s),
        ...sampleFix(s),
        ...schemaFix(s, services, databases, s.root || '.'),
        ...setup,
      ],
      env,
      start,
      port,
      also: begun.also,
      front,
      ...(tool && { home: true }),
    },
    why,
  };
}

/** Faults that need no judgement: the survey already knows the exact repair. */
export function mechanicalFixes(s) {
  const fixes = [],
    q = (x) => `'${x.replace(/'/g, `'\\''`)}'`,
    seen = new Set(),
    root = s.root || '.';
  for (const c of s.caseClash || []) {
    const dir = path.posix.dirname(c.actual),
      real = path.posix.basename(c.actual),
      want = path.posix.basename(c.asks);
    if (real === want || real.toLowerCase() !== want.toLowerCase() || seen.has(dir + want)) continue;
    seen.add(dir + want);
    fixes.push({
      why: `${c.code ? 'The code' : 'A page'} asks for ${want}, but ${c.code ? 'on disk it' : 'the file'} is called ${real}. That works on a Mac and fails on Linux`,
      sh: `ln -sf ${q(real)} ${q(path.posix.join(path.posix.relative(root, dir), want))}`,
    });
  }
  return fixes;
}

/** Compile the styles the author forgot to commit. If it can't be done, say so and carry on: the app may still work. */
export function styleFix(s) {
  const root = s.root || '.',
    q = (x) => `'${x}'`;
  return (s.unbuilt || [])
    .map((f) => path.posix.relative(root, f))
    .filter((f) => /^[\w./ -]+$/.test(f) && !f.startsWith('..'))
    .map((f) => {
      const css = f.replace(/\.\w+$/, '.css'),
        bower = /^[\w./-]+$/.test(s.bowerDir || '') ? s.bowerDir : 'bower_components';
      const run = /\.less$/i.test(f)
        ? `npx -y less@3.13.1 --include-path=${q(bower)} ${q(f)} ${q(css)}`
        : `npx -y sass@1.32.13 --quiet --no-source-map --load-path=${q(bower)} --load-path=node_modules ${q(f)} ${q(css)}`;
      return {
        why: `The page asks for ${path.posix.basename(css)}, which was never committed. Built it from ${path.posix.basename(f)}`,
        sh: `${run} || echo "could not build ${path.posix.basename(css)}"`,
      };
    });
}

/** A page that calls http://localhost only ever worked on its author's computer. Calls to other ports are left alone. */
export function homeFix(s, port) {
  const ports = new Set([port, ...(s.ports || [])]),
    files = [
      ...new Set((s.homeCalls || []).filter((c) => ports.has(c.port)).map((c) => path.posix.relative(s.root || '.', c.file))),
    ].filter((f) => /^[\w./ -]+$/.test(f) && !f.startsWith('..'));
  if (!files.length) return [];
  const which = [...new Set(s.homeCalls.filter((c) => ports.has(c.port)).map((c) => c.port))];
  return [
    {
      why: `The page calls http://localhost:${which[0]}, which was the author's own computer. It now calls the address it was opened on`,
      sh: `sed -i -E 's#https?://(localhost|127\\.0\\.0\\.1):(${which.join('|')})##g' ${files.map((f) => `'${f}'`).join(' ')}`,
    },
  ];
}

/** ws://HOST:PORT put together in the page: use the address the page itself came from. */
export function socketFix(s) {
  const seen = new Set();
  return (s.socketCalls || [])
    .filter(
      (c) => /^[\w./ -]+$/.test(c.file) && !c.file.startsWith('..') && !seen.has(c.file + c.text) && seen.add(c.file + c.text),
    )
    .map((c) => ({
      why: 'The page builds its live connection from a fixed host and port. It now uses the address it was opened on',
      sh: `sed -i 's#${c.text.replace(/[.*[\]^$\\#]/g, '\\$&').replace(/'/g, `'\\''`)}#(location.protocol === "https:" ? "wss://" : "ws://") + location.host#' '${path.posix.relative(s.root || '.', c.file)}'`,
    }));
}

/** A package deleted from npm often still has its source on GitHub. It must carry the same name and be older than the project; the commit is from the project's own time. */
export async function sourceOf(name, date, fetchImpl = fetch) {
  const get = async (u) => {
    const r = await fetchImpl(u, {
      headers: { accept: 'application/vnd.github+json', 'user-agent': 'second-wind' },
      signal: AbortSignal.timeout(12_000),
    });
    return r.ok ? r.json() : null;
  };
  try {
    const found =
      (
        await get(
          `https://api.github.com/search/repositories?q=${encodeURIComponent(`${name.replace(/^@[^/]+\//, '')} in:name created:<${date} fork:false`)}&sort=stars&per_page=6`,
        )
      )?.items || [];
    for (const repo of found) {
      const p = await get(`https://raw.githubusercontent.com/${repo.full_name}/${repo.default_branch}/package.json`).catch(
        () => null,
      );
      if (p?.name !== name) continue;
      const [c] = (await get(`https://api.github.com/repos/${repo.full_name}/commits?until=${date}T23:59:59Z&per_page=1`)) || [];
      if (c?.sha) return { repo: repo.full_name, spec: `${name}@github:${repo.full_name}#${c.sha}` };
    }
  } catch {
    /* the agent can still look for it */
  }
  return null;
}

/** Newest first. A trial version comes just before the release it leads up to. */
const newer = (x, y) => {
  const [a, b] = [x, y].map((v) => /^(\d+)\.(\d+)\.(\d+)(?:-(.+))?/.exec(v) || [0, 0, 0, 0]);
  for (const i of [1, 2, 3]) if (+a[i] !== +b[i]) return b[i] - a[i];
  return a[4] && b[4] ? b[4].localeCompare(a[4], 'en', { numeric: true }) : a[4] ? 1 : b[4] ? -1 : 0;
};

/**
 * Some packages in the list did not exist yet, or had not reached the asked version, on the chosen day. npm knows when each version came out,
 * so the day is moved to the first one that works, and versions that are gone for good are named.
 */
export async function dateCheck(recipe, pkg, fetchImpl = fetch, locked = {}) {
  if (recipe.php) return { before: recipe.before, notes: [], add: [] };
  if (recipe.ruby) return { before: recipe.before, add: [], ...(await gemCheck(locked, { fetchImpl })) };
  if (recipe.python || !recipe.before || !pkg) return { before: recipe.before, notes: [], add: [] };
  const list = Object.entries({ ...pkg.dependencies, ...(recipe.dropDev ? {} : pkg.devDependencies) })
      .filter(([n, v]) => typeof v === 'string' && /^(@[\w.-]+\/)?[\w.-]+$/.test(n) && !/[/:]/.test(v))
      .slice(0, 80),
    notes = [],
    gone = [],
    add = [];
  const need = (
    await Promise.all(
      list.map(async ([name, spec]) => {
        try {
          const r = await fetchImpl(`https://registry.npmjs.org/${name.replace('/', '%2f')}`, {
            signal: AbortSignal.timeout(12_000),
          });
          if (r.status === 404) {
            gone.push(name);
            return null;
          }
          if (!r.ok) return null;
          const { time = {}, versions = {} } = await r.json(),
            exact = /^\s*[=v]?(\d+\.\d+\.\d+[\w.+-]*)\s*$/.exec(spec)?.[1],
            all = Object.keys(versions).filter((v) => time[v]);
          if (!all.length) {
            gone.push(name);
            return null;
          }
          // npm once read ">0" as any version. Now it means 1.0 and up.
          if (/^\s*>\s*0\s*$/.test(spec) && !all.some((v) => +v.split('.')[0] > 0 && time[v].slice(0, 10) <= recipe.before)) {
            add.push(`${name}@>0.0.0`);
            notes.push(`${name} is asked for as ">0", which npm now reads as 1.0 or later, so any version is allowed again`);
          }
          // "next" and "beta" are labels that move. This is where one pointed on the day: the newest version there was, trial versions included.
          if (/^(?!latest$|x$)[a-z][\w-]*$/i.test(spec.trim())) {
            const then = all.filter((v) => time[v] < recipe.before && !v.startsWith('0.0.0-')).sort(newer)[0];
            if (then) {
              add.push(`${name}@${then}`);
              notes.push(`${name} is asked for as "${spec.trim()}", which meant ${then} at the time`);
              return null;
            }
          }
          if (exact && !versions[exact]) {
            notes.push(`${name}@${exact} is no longer on npm`);
            return null;
          }
          const low = /^\s*[~^]\s*v?(\d+)\.(\d+)(?:\.(\d+))?/.exec(spec),
            fits = exact
              ? [exact]
              : low
                ? all.filter((v) => {
                    const [a, b, c] = v.split(/[.-]/).map(Number);
                    return (
                      a === +low[1] &&
                      (b > +low[2] || (b === +low[2] && c >= +(low[3] || 0))) &&
                      ((spec.trim()[0] === '^' && +low[1] > 0) || b === +low[2])
                    );
                  })
                : all;
          const first = (fits.length ? fits : all).map((v) => time[v].slice(0, 10)).sort()[0];
          return first > recipe.before ? { name, first } : null;
        } catch {
          return null;
        }
      }),
    )
  )
    .filter(Boolean)
    .sort((a, b) => a.first.localeCompare(b.first));
  for (const name of gone.slice(0, 4)) {
    const src = await sourceOf(name, recipe.before, fetchImpl);
    if (src) {
      add.push(src.spec);
      notes.push(`${name} was deleted from npm, so it is taken from its source at github.com/${src.repo}`);
    } else notes.push(`${name} is no longer on npm`);
  }
  if (!need.length) return { before: recipe.before, notes, add };
  const last = need.at(-1);
  notes.push(
    `${need.map((n) => n.name).join(', ')} ${need.length > 1 ? 'were' : 'was'} not on npm yet that day, so the packages are taken from ${last.first}`,
  );
  return { before: last.first, notes, add };
}

/** Old pages load scripts over plain http, which a secure page refuses. Switch the ones that still answer on https. */
export async function secureScripts(external, fetchImpl = fetch) {
  const urls = [...new Set(external)]
    .filter(
      (u) =>
        /^http:\/\/[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}\/[\w./%@+-]+$/i.test(u) && !/\.(internal|local|localhost)\//i.test(u),
    )
    .slice(0, 10);
  const live = (
    await Promise.all(
      urls.map(async (u) => {
        try {
          const r = await fetchImpl(u.replace('http:', 'https:'), { method: 'HEAD', signal: AbortSignal.timeout(8000) });
          return r.ok ? u : null;
        } catch {
          return null;
        }
      }),
    )
  ).filter(Boolean);
  if (!live.length) return [];
  const script = live.map((u) => `s#${u.replace(/[.]/g, '\\.')}#${u.replace('http:', 'https:')}#g`).join(';');
  return [
    {
      why: `Pages load ${live.length === 1 ? 'a script' : `${live.length} scripts`} over plain http, which browsers block on secure pages. Switched to https`,
      sh: `git grep -lE 'http://' -- '*.html' '*.htm' '*.jade' '*.pug' '*.ejs' '*.hbs' '*.handlebars' | xargs -r sed -i '${script}'`,
    },
  ];
}
