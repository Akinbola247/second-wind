import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { nodeFor, normalise, render, renderUntouched, doorOf } from '../src/recipe.js';
import { validate, gradeOf } from '../src/check.js';
import { parseRepo, lookup } from '../src/github.js';
import {
  firstRecipe,
  toolStart,
  kindOf,
  readStart,
  sampleFix,
  mechanicalFixes,
  secureScripts,
  homeFix,
  styleFix,
  socketFix,
  dateCheck,
  sourceOf,
} from '../src/forensics.js';
import { lastEvent, wipe, patient } from '../src/lab.js';
import { pythonFor, firstPython, ASOF } from '../src/python.js';
import { rubyFor, firstRuby, gemCheck, GEMS_ASOF } from '../src/ruby.js';
import { phpFor, firstPhp, ROUTER, PACKAGES_ASOF } from '../src/php.js';
import { schemaFix } from '../src/services.js';
import { parseArgs, trim } from '../src/agent.js';
import { plantedText } from '../src/pipeline.js';
import { chat, NoAllowance } from '../src/model.js';
import { config } from '../src/config.js';

const repo = { full: 'a/b', sha: 'abcdef1234567', date: '2014-03-09' };
const base = { node: '0.10.48', start: 'node server.js', port: 4000 };

test('node version comes from the engine field, then the date', () => {
  assert.equal(nodeFor('2017-10-23', ''), '8.17.0');
  assert.equal(nodeFor('2015-09-18', '0.10.x'), '0.10.48');
  assert.equal(nodeFor('2014-03-09', '>=0.10.0'), '0.10.48');
  assert.equal(nodeFor('2019-01-01', '8'), '8.17.0');
  assert.equal(nodeFor('2023-06-01', '7'), '8.17.0');
  assert.equal(nodeFor('2016-12-01', '5.6.0'), '6.17.1');
  assert.equal(nodeFor('2024-06-01', '>=14.0.0 <17.0.0'), '16.20.2');
});
test('recipes with shell tricks in the wrong place are refused', () => {
  assert.throws(() => normalise({ ...base, add: ['x; rm -rf /'] }), /npm specs/);
  assert.throws(() => normalise({ ...base, services: ['oracle'] }), /unknown service/);
  assert.throws(() => normalise({ ...base, node: '7' }), /node must be/);
  assert.throws(() => normalise({ ...base, port: 80 }), /port/);
  assert.equal(normalise({ ...base, dir: '../..' }).dir, '.');
});
test('rendered scripts are valid bash and keep odd values intact', () => {
  const r = {
    ...base,
    services: ['mongodb@2.6.12', 'redis'],
    bower: true,
    before: '2014-03-12',
    add: ['x@~1'],
    env: { A: "it's $x" },
    start: 'node a.js && echo hi',
    fixes: [{ why: "it's\nbroken", sh: 'echo hi' }],
  };
  for (const s of [render(repo, r), renderUntouched(repo, r)]) execFileSync('bash', ['-n'], { input: s });
  assert.match(render(repo, r), /export A='it'\\''s \$x'/);
  assert.ok(!renderUntouched(repo, r).includes('--before'), 'the control repairs nothing');
  assert.ok(renderUntouched(repo, r).includes('mongod'), 'the control gets the same database');
});
test('checks are graded by what they can prove', () => {
  const g = (steps) => gradeOf(validate({ steps }).steps);
  assert.equal(g([{ open: '/' }, { see: 'Hi' }]), 'opens');
  assert.equal(g([{ open: '/' }, { fill: '#a', text: '{{token}}' }, { press: 'Enter' }, { see: '{{token}}' }]), 'works');
  assert.equal(
    g([{ open: '/' }, { fill: '#a', text: '{{token}}' }, { press: 'Enter' }, { reload: true }, { see: '{{token}}' }]),
    'strong',
  );
  assert.equal(
    g([{ open: '/' }, { open: '/', as: 'b' }, { type: '#a', text: '{{token}}' }, { click: '#s' }, { see: '{{token}}', as: 'b' }]),
    'strong',
  );
  assert.equal(g([{ open: '/' }, { see: 'x' }, { reload: true }, { see: '{{token}}' }]), 'opens');
  assert.throws(() => validate({ steps: [{ open: '/' }, { click: 'a' }] }), /at least one see/);
  assert.throws(() => validate({ steps: [{ click: 'a' }, { see: 'x' }] }), /not opened/);
  assert.throws(() => validate({ steps: [{ open: 'http://evil.test' }, { see: 'x' }] }), /path/);
});
test('a fix may not plant the text the check looks for', () => {
  assert.equal(plantedText({ fixes: [{ sh: 'echo "It works" > index.html' }] }, { steps: [{ see: 'It works' }] }), 'It works');
  assert.equal(plantedText({ fixes: [{ sh: 'echo ok' }] }, { steps: [{ see: 'It works' }] }), null);
});
test('repo addresses', () => {
  for (const x of ['https://github.com/a-b/c.d', 'github.com/a-b/c.d.git', 'a-b/c.d', 'https://github.com/a-b/c.d/?x=1'])
    assert.equal(parseRepo(x), 'a-b/c.d');
  for (const x of ['', 'https://evil.test/a/b', 'a', 'a/..', 'a/b;ls', 'a/$(ls)']) assert.throws(() => parseRepo(x));
});
test('lookup reports missing and oversized repos in plain words', async () => {
  const f = (status, body) => async () => ({ status, ok: status < 400, json: async () => body });
  await assert.rejects(lookup('a/b', f(404, {})), /no public repo/);
  await assert.rejects(lookup('a/b', f(200, { size: 300_000 })), /over 200 MB/);
});
test('first recipe explains itself', () => {
  const { recipe, why } = firstRecipe(
    {
      pkg: { dependencies: { mongoose: '~3.8' }, devDependencies: { grunt: '1' }, engines: { node: '>=0.10.0' } },
      codeDate: '2014-03-09',
      entry: 'server.js',
      env: ['PORT'],
      ports: [3000],
      lock: [],
      bower: true,
      root: '.',
    },
    '2020-01-01',
  );
  assert.deepEqual(
    [recipe.node, recipe.before, recipe.services[0], recipe.port, recipe.dropDev, recipe.start],
    ['0.10.48', '2014-03-12', 'mongodb@2.6.12', 4000, true, 'node server.js'],
  );
  assert.ok(why.length >= 4);
  assert.throws(() => firstRecipe({ pkg: null }, '2020-01-01'), /package.json/);
});
test('platform output and model output are parsed defensively', () => {
  assert.equal(lastEvent('noise\n{"type":"exec","exit_status":3}\n{"type":"x"}', 'exec').exit_status, 3);
  assert.equal(lastEvent('nothing', 'exec'), null);
  assert.deepEqual(parseArgs('{"recipe":"{\\"node\\":\\"1\\"}"}').recipe, { node: '1' });
});
test('a rate-limited model is skipped', async () => {
  const [a, b] = config.models;
  const seen = [];
  const fetchImpl = async (_, o) => {
    const m = JSON.parse(o.body).model;
    seen.push(m);
    return {
      status: 200,
      json: async () => (m === a ? { error: { message: 'busy' } } : { choices: [{ message: { content: 'hi' } }] }),
    };
  };
  assert.equal((await chat([], [], { fetchImpl })).model, b);
  assert.deepEqual(seen, [a, b]);
});
test('a slow model is raced, and a busy round is retried', async () => {
  const slow = async (_, o) => {
    const m = JSON.parse(o.body).model;
    if (m === config.models[0]) await new Promise((r) => setTimeout(r, 400));
    return { status: 200, json: async () => ({ choices: [{ message: { content: m } }] }) };
  };
  const first = config.models.at(0);
  void first;
  const t = Date.now();
  const r = await chat([], [], { fetchImpl: slow, hedgeMs: 30 });
  assert.ok(r.model);
  assert.ok(Date.now() - t < 350);
  let n = 0;
  const busy = async () => ({
    status: 429,
    json: async () =>
      ++n <= config.models.length ? { error: { message: 'busy' } } : { choices: [{ message: { content: 'ok' } }] },
  });
  assert.equal((await chat([], [], { fetchImpl: busy, pauseMs: 5 })).message.content, 'ok');
});
test('mechanical faults are repaired without AI', async () => {
  const f = mechanicalFixes({
    root: '.',
    caseClash: [
      { page: 'i.html', asks: 'scripts/todoEscape.js', actual: 'app/scripts/todoescape.js' },
      { page: 'i.html', asks: 'x/a.js', actual: 'app/y/a.js' },
    ],
  });
  assert.equal(f.length, 1);
  assert.equal(f[0].sh, "ln -sf 'todoescape.js' 'app/scripts/todoEscape.js'");
  const seen = [];
  const fx = async (u) => {
    seen.push(u);
    return { ok: !u.includes('gone') };
  };
  const s = await secureScripts(
    [
      'http://code.jquery.com/j.js',
      'http://gone.org/x.js',
      'http://sprite.internal/x.js',
      'http://127.0.0.1/x.js',
      "http://a.com/x.js';rm -rf /",
    ],
    fx,
  );
  assert.deepEqual(seen, ['https://code.jquery.com/j.js', 'https://gone.org/x.js']);
  assert.match(s[0].sh, /s#http:\/\/code\\\.jquery/);
});
test("a page that calls the author's computer is pointed at its own address", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sw-home-')),
    f = path.join(dir, 'public', 'main.js');
  fs.mkdirSync(path.dirname(f));
  fs.writeFileSync(f, 'io.connect("http://localhost:3000"); get("http://127.0.0.1:3000/api"); live("http://localhost:35729/x")');
  const [fix] = homeFix(
    {
      homeCalls: [
        { file: 'public/main.js', port: 3000 },
        { file: 'public/main.js', port: 35729 },
      ],
      ports: [3000],
    },
    3000,
  );
  const sed = process.platform === 'darwin' ? fix.sh.replace('sed -i -E', "sed -i '' -E") : fix.sh;
  execFileSync('bash', ['-c', sed], { cwd: dir });
  assert.equal(fs.readFileSync(f, 'utf8'), 'io.connect(""); get("/api"); live("http://localhost:35729/x")');
  assert.deepEqual(homeFix({ homeCalls: [], ports: [] }, 3000), []);
});
test('a project without package.json gets the packages its code loads', () => {
  const s = {
    pkg: null,
    entry: 'server.js',
    env: [],
    ports: [8080],
    lock: [],
    codeDate: '2012-08-01',
    serverRequired: ['express', 'fs', 'sys', 'socket.io', 'x; rm -rf /'],
  };
  const { recipe, why } = firstRecipe(s, '2012-08-01');
  assert.deepEqual(recipe.add, ['express', 'socket.io']);
  assert.ok(why.some((w) => /no package\.json/.test(w)));
  assert.match(render(repo, recipe), /npm init -y[\s\S]*--before=2012-08-04 'express' 'socket\.io'/);
  assert.match(renderUntouched(repo, recipe), /npm install --no-audit --no-fund 'express' 'socket\.io'/);
  assert.throws(() => firstRecipe({ ...s, serverRequired: ['fs'] }, '2012-08-01'), /which packages/);
});
test('forgotten styles are built, and a failed build does not stop the rescue', () => {
  const [f] = styleFix({ unbuilt: ['app/styles/main.scss'], bowerDir: 'app/bower_components' });
  assert.match(f.sh, /sass@.*--load-path='app\/bower_components'.*'app\/styles\/main\.scss' 'app\/styles\/main\.css' \|\| echo/);
  assert.match(styleFix({ unbuilt: ['a.less'] })[0].sh, /less@/);
  assert.deepEqual(styleFix({}), []);
});

test('a wipe counts only when the mark is gone, however long the platform takes', async () => {
  const lab = (slow, works = true) => {
    let files = new Set(['revived']),
      calls = 0,
      left = slow;
    return {
      calls: () => calls,
      pause: 1,
      restore: async () => {
        calls++;
        if (left > 0) return { out: '', err: calls === 1 ? 'bridge round trip timed out' : 'rootfs_operation_in_progress' };
        if (works) files = new Set();
        return { out: '{"type":"restore"}', err: '' };
      },
      ask: async (cmd) => {
        if (cmd.startsWith('touch')) {
          files.add('mark');
          return { stdout: 'ok\n' };
        }
        if (left > 0 && --left === 0) files = new Set();
        if (left % 3 === 1) throw new Error('lab exec failed');
        return { stdout: [files.has('mark') && 'marked', files.has('revived') && 'revived', 'asked'].filter(Boolean).join('\n') };
      },
    };
  };
  const quick = lab(0);
  await wipe(quick);
  assert.equal(quick.calls(), 1);
  const slow = lab(20);
  await wipe(slow);
  assert.ok(slow.calls() <= 2);
  await assert.rejects(wipe({ ...lab(0, false), maxMs: 60 }), /could not be wiped/);
});

test('a recipe can describe a real project', () => {
  const r = {
    ...base,
    node: '6.17.1',
    services: ['postgres@9.6.24', 'mysql', 'redis'],
    databases: ['todo', 'my-db'],
    users: ['bob'],
    hosts: ['db'],
    native: ['sqlite3'],
    installs: ['client'],
    manager: 'yarn',
    also: ['node worker.js', { dir: 'client', start: 'npm start', env: { PORT: 3001 } }],
    front: [
      { path: '/api', port: 3001 },
      { path: 'ws', port: 8000 },
    ],
    fixes: [
      { why: 'Load the schema', sh: 'psql todo < schema.sql' },
      { why: 'Repair a path', sh: "sed -i 's/a/b/' x.js" },
    ],
  };
  const mine = render(repo, r),
    control = renderUntouched(repo, r);
  for (const s of [mine, control]) execFileSync('bash', ['-n'], { input: s });
  for (const s of [mine, control])
    for (const want of [
      'initdb',
      'mariadbd',
      'create database \\"todo\\"',
      'psql todo < schema.sql',
      'node worker.js',
      'front.cjs',
      '127.0.0.1 $h',
    ])
      assert.ok(s.includes(want), want);
  assert.ok(!control.includes('s/a/b/'), 'the control is set up, not repaired');
  assert.ok(!control.includes('pypy'));
  assert.equal(doorOf(normalise(r)), 8088);
  assert.equal(doorOf(normalise(base)), 4000);
  for (const bad of [
    { databases: ['a;b'] },
    { hosts: ['x y'] },
    { installs: ['../x'] },
    { native: ['a b'] },
    { front: [{ path: 'x', port: 1 }] },
    { also: ['a\nb'] },
  ])
    assert.throws(() => normalise({ ...base, ...bad }), JSON.stringify(bad));
});
test('the first recipe finds databases, schemas and build steps by itself', () => {
  const { recipe } = firstRecipe(
    {
      pkg: {
        dependencies: { pg: '4', sqlite3: '3', redis: '2' },
        scripts: { start: 'node app.js', build: 'webpack' },
        devDependencies: { webpack: '1' },
      },
      codeDate: '2016-08-09',
      entry: 'app.js',
      env: ['PORT'],
      ports: [],
      lock: ['yarn.lock'],
      bower: false,
      root: '.',
      databases: ['todo'],
      users: ['bob'],
      hosts: ['db'],
      packages: ['package.json', 'client/package.json'],
    },
    '2020-01-01',
  );
  assert.deepEqual(
    [recipe.services, recipe.databases, recipe.native, recipe.manager, recipe.installs, recipe.dropDev, recipe.before],
    [['redis', 'postgres@9.6.24'], ['todo'], ['sqlite3'], 'yarn', ['client'], false, null],
  );
  assert.match(recipe.fixes.at(-1).sh, /old npm run build/);
});
test('old command output is cut down, recent results stay', () => {
  const m = Array.from({ length: 20 }, () => ({ role: 'tool', content: 'x'.repeat(5000) })),
    t = trim(m);
  assert.ok(t[0].content.length < 900);
  assert.equal(t[19].content.length, 5000);
});
test('the front door sends each request to its port', async () => {
  const s = render(repo, { ...base, port: 45101, front: [{ path: '/api', port: 45102 }] }),
    file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sw-front-')), 'front.cjs');
  fs.writeFileSync(file, /<<'FRONT'\n([\s\S]*?)\nFRONT/.exec(s)[1].replace('listen(8088)', 'listen(45103)'));
  const up = [
    [45101, 'page'],
    [45102, 'api'],
  ].map(([p, t]) =>
    http
      .createServer((q, a) => a.end(t))
      .on('upgrade', (q, a) => a.end(`HTTP/1.1 101 X\r\n\r\n${t}`))
      .listen(p, 'localhost'),
  );
  const door = spawn(process.execPath, [file]);
  try {
    const get = async (p) => {
      for (let i = 0; i < 40; i++) {
        try {
          return await (await fetch('http://localhost:45103' + p)).text();
        } catch {
          await new Promise((r) => setTimeout(r, 50));
        }
      }
    };
    assert.equal(await get('/x'), 'page');
    assert.equal(await get('/api/x'), 'api');
  } finally {
    door.kill();
    up.forEach((x) => x.close());
  }
});

test('a hard-wired socket address follows the page', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sw-ws-')),
    text = '"ws://"+ this.host +":"+ this.port';
  fs.writeFileSync(path.join(dir, 'a.js'), `var url = ${text} +"/";`);
  const [f] = socketFix({
    socketCalls: [
      { file: 'a.js', text },
      { file: 'a.js', text },
    ],
  });
  execFileSync('bash', ['-c', f.sh.replace('sed -i ', process.platform === 'darwin' ? "sed -i '' " : 'sed -i ')], { cwd: dir });
  assert.match(fs.readFileSync(path.join(dir, 'a.js'), 'utf8'), /location\.host \+"\/";/);
});
test('the Node version the author wrote down wins over the date', () => {
  const s = (over) =>
    firstRecipe({ pkg: {}, codeDate: '2025-06-01', entry: 'a.js', env: [], ports: [], lock: [], ...over }, '2025-06-01').recipe
      .node;
  assert.equal(s({ nodeHint: { version: '10.20', from: 'Dockerfile' } }), '10.24.1');
  assert.equal(s({ nodeHint: { version: '0.10', from: '.travis.yml' } }), '0.10.48');
  assert.equal(s({ pkg: { engines: { node: '8.x' } }, nodeHint: { version: '12', from: '.travis.yml' } }), '8.17.0');
  assert.equal(s({}), '24.24.0');
});

test('npm start is read down to the programs it really runs', () => {
  const pkg = (start, more = {}) => ({ scripts: { start, ...more } });
  assert.deepEqual(readStart(pkg('PORT=8888 ./bin/db-migrate up && supervisor app.js | bunyan')), {
    start: 'node app.js',
    env: {},
    also: [],
    before: ['PORT=8888 ./bin/db-migrate up'],
  });
  assert.deepEqual(readStart(pkg('cross-env NODE_ENV=production node build/app')), {
    start: 'node build/app',
    env: { NODE_ENV: 'production' },
    also: [],
    before: [],
  });
  assert.equal(
    readStart(pkg('(sleep 2 && open http://localhost:3000) & ./bin/jsbin'), { runs: ['./bin/jsbin'] }).start,
    './bin/jsbin',
  );
  assert.equal(readStart(pkg('gulp'), { entry: 'server.js' }).start, 'node server.js');
  assert.equal(readStart(pkg('npm run start'), { entry: 'a.js' }).start, 'node a.js'); // runs itself: must not loop
  const two = readStart({
    ...pkg('concurrent --kill-others "npm run web" "npm run api"', { web: 'better-npm-run web', api: 'node api.js' }),
    betterScripts: { web: { command: 'node web.js', env: { PORT: 8080, NODE_PATH: './src' } } },
  });
  assert.deepEqual(two, {
    start: 'node web.js',
    env: { PORT: '8080', NODE_PATH: './src' },
    also: [{ start: 'node api.js', env: {} }],
    before: [],
  });
});
test("the project's own NODE_PATH stays in the control, a repair does not", () => {
  const r = { node: '6.17.1', start: 'node a.js', port: 3000, env: { NODE_PATH: './src' }, fixes: [] };
  assert.match(renderUntouched(repo, r, { NODE_PATH: './src' }), /NODE_PATH='.\/src'/);
  assert.doesNotMatch(renderUntouched(repo, r), /NODE_PATH/);
});
test('sample settings are copied into place, for the control as well', () => {
  const [f] = sampleFix({ root: '.', samples: [{ from: 'lib/local-dist.js', to: 'lib/local.js' }] });
  assert.equal(f.sh, "cp -n 'lib/local-dist.js' 'lib/local.js'");
  assert.equal(f.setup, true);
});
test('padded field names from a model are tidied', () => {
  assert.deepEqual(parseArgs('{" recipe ":{"start ":"node a.js"}}'), { recipe: { start: 'node a.js' } });
});

const PY = { requirements: [], listed: [], imports: [], modules: [], ports: [], date: '2013-08-07', root: '.' };
test('recipe fields a model put beside the recipe are moved into it', () => {
  const a = parseArgs(
    '{"recipe":{"start":"npm start","port":3000},"fixes":[{"why":"w","sh":"true"}],"check":{"name":"n","steps":[]}}',
  );
  assert.deepEqual(a.recipe.fixes, [{ why: 'w', sh: 'true' }]);
  assert.equal('fixes' in a, false);
  assert.equal(a.check.name, 'n');
  assert.deepEqual(parseArgs({ recipe: { fixes: [] }, fixes: [1] }).recipe.fixes, []);
});
test('the Python version: what is written down, then Python 2 syntax, then the date', () => {
  assert.equal(pythonFor('2019-01-01', { hint: '2.7.6' }), '2.7');
  assert.equal(pythonFor('2019-01-01', { py2: true }), '2.7');
  assert.equal(pythonFor('2013-01-01'), '2.7');
  assert.equal(pythonFor('2013-01-01', { hint: '3.3' }), '3.5');
  assert.equal(pythonFor('2020-06-01'), '3.8');
  assert.equal(pythonFor('2016-10-01', { floor: '3.6' }), '3.6');
  assert.equal(pythonFor('2021-06-01', { hint: '3.6' }), '3.6');
});
test('a Python project gets its driver, its tables and its own database without being asked', () => {
  const { recipe: r } = firstPython(
    {
      schema: { file: 'schema.sql', mysql: true },
      py: {
        ...PY,
        framework: 'web',
        entry: 'forum.py',
        runs: true,
        imports: ['web', 'os', 'model', 'markdown'],
        modules: ['model'],
        py2: true,
        dbText: "db = web.database(dbn='mysql', db='forum')",
        databases: ['forum'],
      },
    },
    '2013-08-07',
  );
  assert.deepEqual([r.python, r.start, r.port, r.home], ['2.7', 'python forum.py', 8080, true]);
  assert.deepEqual(r.add, ['web.py', 'Markdown']);
  assert.deepEqual(r.native, ['mysql-python']);
  assert.deepEqual(r.services, ['mysql@5.6.51']);
  assert.equal(r.fixes[0].sh, "mariadb -h 127.0.0.1 forum < 'schema.sql'");
  for (const s of [render(repo, r), renderUntouched(repo, r)]) execFileSync('bash', ['-n'], { input: s });
  assert.match(render(repo, r), /'python=2\.7' 'pip<20\.3' 'setuptools<58' 'wheel' 'mysql-python'/);
  assert.doesNotMatch(render(repo, r), /npm install/);
  assert.match(renderUntouched(repo, r), /python3 -m venv/);
  assert.doesNotMatch(renderUntouched(repo, r), /pypi-asof|micromamba|npm install/);
});
test('Django starts through manage.py and gets its tables the way its version did it', () => {
  const dj = (over) =>
    firstPython(
      {
        py: {
          ...PY,
          framework: 'django',
          manage: 'blog/manage.py',
          root: 'blog',
          requirements: ['blog/requirements.txt'],
          ...over,
        },
      },
      '2013-01-01',
    ).recipe;
  assert.equal(
    dj({ listed: ['Django', 'South'] }).fixes[0].sh,
    'old python manage.py syncdb --noinput --migrate || { echo "its migrations run in the wrong order, so the tables are made from its models instead"; old python manage.py syncdb --noinput --all && old python manage.py migrate --fake; }',
  );
  assert.equal(dj({ date: '2018-01-01', migrations: true }).fixes[0].sh, 'old python manage.py migrate --noinput');
  assert.deepEqual(dj({}).requirements, ['requirements.txt']);
  assert.equal(dj({}).start, 'python manage.py runserver 0.0.0.0:8000 --noreload');
});
test('the kind of project follows the code that serves the pages', () => {
  const py = { ...PY, framework: 'flask' };
  assert.equal(kindOf({ py, pkg: { devDependencies: { gulp: '3' } } }), 'python');
  assert.equal(kindOf({ py, pkg: { dependencies: { express: '4' } } }), 'node');
  assert.equal(kindOf({ still: 'index.html', pkg: null }), 'static');
  assert.equal(kindOf({ still: 'index.html', entry: 'app.js', serverRequired: ['http'] }), 'node');
  assert.match(
    firstRecipe({ still: 'www/index.html', env: [], ports: [], lock: [] }, '2012-01-01').recipe.start,
    /^http-server 'www' /,
  );
});
test('PyPI is served as it was on a day', async () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sw-pypi-')), 'a.mjs');
  const file = (n, d) => ({
    filename: n,
    url: `https://x/${n}`,
    hashes: { sha256: 'ab' },
    'upload-time': `${d}T00:00:00Z`,
    yanked: false,
    'requires-python': '>=3',
  });
  fs.writeFileSync(
    f,
    `globalThis.fetch = async (u) => ({ ok: true, json: async () => ({ files: ${JSON.stringify([file('a-1.tar.gz', '2012-01-01'), file('a-2.tar.gz', '2015-01-01')])} }) });\n${ASOF.replace("import http from 'node:http';", "const http = (await import('node:http')).default;")}`,
  );
  const get = async (day, port) => {
    const c = spawn('node', [f, day, String(port)], { stdio: 'ignore' });
    try {
      for (let i = 0; i < 40; i++) {
        try {
          return await new Promise((ok, no) =>
            http
              .get(`http://127.0.0.1:${port}/simple/a/`, (r) => {
                let b = '';
                r.on('data', (d) => (b += d));
                r.on('end', () => ok(b));
              })
              .on('error', no),
          );
        } catch {
          await new Promise((ok) => setTimeout(ok, 100));
        }
      }
    } finally {
      c.kill();
    }
  };
  const [then, later, before] = await Promise.all([get('2013-01-01', 45121), get('2016-01-01', 45122), get('2010-01-01', 45123)]);
  assert.match(then, /a-1/);
  assert.doesNotMatch(then, /a-2/);
  assert.match(later, /a-2/);
  assert.match(before, /a-1/);
  assert.match(then, /data-requires-python="&gt;=3"/);
});
test('a schema is loaded only when it is clear which file and which database', () => {
  const s = { schema: { file: 'db/schema.sql' } };
  assert.equal(schemaFix(s, ['postgres@9.6.24'], ['todo'])[0].sh, "psql -q -v ON_ERROR_STOP=1 todo -f 'db/schema.sql'");
  assert.equal(schemaFix(s, ['mysql'], ['a', 'b']).length, 0);
  assert.equal(schemaFix(s, [], ['a']).length, 0);
});
test('a call the platform turned away is asked again, a real failure is not', async () => {
  let n = 0;
  const busy = { code: 1, out: '', err: 'status=409 body={"error":{"code":"sprite_operation_in_progress"}}' };
  assert.equal((await patient(async () => (++n < 3 ? busy : { code: 0, out: 'x', err: '' }), { pause: 1 })).out, 'x');
  assert.equal(n, 3);
  n = 0;
  await patient(
    async () => {
      n++;
      return { code: 1, out: '', err: 'bad request' };
    },
    { pause: 1 },
  );
  assert.equal(n, 1);
});
test('the install date moves to the first day every package existed', async () => {
  const reg = {
    memcache: { time: { '0.1.0': '2012-09-01T0' }, versions: { '0.1.0': {} } },
    log: { time: { '1.0.0': '2011-01-01T0', '1.2.0': '2013-02-01T0' }, versions: { '1.0.0': {}, '1.2.0': {} } },
  };
  const get = async (u) => {
    const n = u.split('/').pop();
    return { status: reg[n] ? 200 : 404, ok: !!reg[n], json: async () => reg[n] };
  };
  assert.deepEqual(await dateCheck({ before: '2012-04-13', dropDev: true }, { dependencies: { log: '>0' } }, get), {
    before: '2012-04-13',
    notes: [],
    add: [],
  });
  const a = await dateCheck(
    { before: '2012-04-13', dropDev: true },
    { dependencies: { memcache: '>0', log: '>0', gone: '*' } },
    get,
  );
  assert.equal(a.before, '2012-09-01');
  assert.equal(a.notes.length, 3);
  assert.equal((await dateCheck({ before: '2012-04-13' }, { dependencies: { log: '^1.1.0' } }, get)).before, '2013-02-01');
  assert.match(
    (await dateCheck({ before: '2012-04-13' }, { dependencies: { log: '1.1.9' } }, get)).notes[0],
    /log@1\.1\.9 is no longer/,
  );
  assert.match(render(repo, { node: '6.17.1', start: 'node a.js', port: 3000, drop: ['memcache'] }), /\["memcache"\]/);
});
test('a moving label such as react@next means what it meant that day', async () => {
  const v = {
    '16.6.1': '2018-11-06',
    '16.7.0-alpha.0': '2018-10-25',
    '16.7.0-alpha.10': '2018-10-26',
    '16.7.0-alpha.9': '2018-10-25',
    '0.0.0-d5e1bf0': '2018-10-30',
    '16.7.0': '2018-12-20',
    '19.0.0': '2024-12-05',
  };
  const get = async () => ({
    ok: true,
    status: 200,
    json: async () => ({ time: Object.fromEntries(Object.entries(v).map(([k, t]) => [k, `${t}T10:00:00Z`])), versions: v }),
  });
  const r = await dateCheck({ before: '2018-11-07' }, { dependencies: { react: 'next' } }, get);
  assert.deepEqual([r.add, r.before], [['react@16.7.0-alpha.10'], '2018-11-07']);
  assert.match(r.notes[0], /"next", which meant/);
  assert.deepEqual((await dateCheck({ before: '2018-11-07' }, { dependencies: { react: 'latest' } }, get)).add, []);
  normalise({ node: '10.24.1', start: 'npm start', port: 3000, add: r.add });
});
test('a package deleted from npm is found at its source, and ">0" means any version again', async () => {
  const pages = {
    'registry.npmjs.org/ws-server': { time: { unpublished: {} } },
    'registry.npmjs.org/memcache': { time: { '0.1.0': '2011-01-01T0' }, versions: { '0.1.0': {} } },
    'api.github.com/search': {
      items: [
        { full_name: 'x/fake', default_branch: 'main' },
        { full_name: 'y/real', default_branch: 'master' },
      ],
    },
    'x/fake/main/package.json': { name: 'other' },
    'y/real/master/package.json': { name: 'ws-server' },
    'y/real/commits?until=2012-04-13': [{ sha: 'abc123' }],
  };
  const get = async (u) => {
    const k = Object.keys(pages).find((x) => u.includes(x));
    return { ok: !!k, status: k ? 200 : 404, json: async () => pages[k] };
  };
  const r = await dateCheck(
    { before: '2012-04-13', dropDev: true },
    { dependencies: { 'ws-server': '>0', memcache: '>0' } },
    get,
  );
  assert.deepEqual(r.add.sort(), ['memcache@>0.0.0', 'ws-server@github:y/real#abc123']);
  assert.equal(r.before, '2012-04-13');
  normalise({ node: '6.17.1', start: 'node a.js', port: 3000, add: r.add });
});
test('the front door serves files, stays inside the project, and leaves the rest to the app', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sw-files-'));
  for (const [f, x] of [
    ['app/client/index.html', 'page'],
    ['app/client/a b.js', 'js'],
    ['secret.txt', 'no'],
    ['app/shared/s.js', 'shared'],
  ]) {
    fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
    fs.writeFileSync(path.join(root, f), x);
  }
  const s = render(repo, {
    node: '6.17.1',
    start: 'node a.js',
    port: 45131,
    front: [
      { path: '/', dir: '.' },
      { path: 'ws', port: 45131 },
    ],
  });
  fs.writeFileSync(
    path.join(root, 'front.cjs'),
    /<<'FRONT'\n([\s\S]*?)\nFRONT/.exec(s)[1].replace('listen(8088)', 'listen(45132)'),
  );
  const app = http.createServer((q, r) => r.end('app ' + q.url)).listen(45131),
    c = spawn('node', [path.join(root, 'front.cjs')], { stdio: 'ignore' });
  const get = (p) =>
    new Promise((ok, no) =>
      http
        .get({ host: '127.0.0.1', port: 45132, path: p }, (r) => {
          let b = '';
          r.on('data', (d) => (b += d));
          r.on('end', () => ok([r.statusCode, r.headers.location || r.headers['content-type'], b]));
        })
        .on('error', no),
    );
  try {
    for (let i = 0; i < 40; i++) {
      try {
        await get('/');
        break;
      } catch {
        await new Promise((ok) => setTimeout(ok, 100));
      }
    }
    assert.deepEqual((await get('/')).slice(0, 2), [302, '/client/']);
    assert.deepEqual(await get('/client/'), [200, 'text/html', 'page']);
    assert.equal((await get('/client'))[1], '/client/');
    assert.equal((await get('/client/a%20b.js?v=1'))[2], 'js');
    assert.equal((await get('/shared/s.js'))[2], 'shared');
    assert.equal((await get('/status'))[2], 'app /status');
    for (const p of ['/../secret.txt', '/%2e%2e/secret.txt', '/client/..%2f..%2f..%2fsecret.txt'])
      assert.notEqual((await get(p))[2], 'no', p);
  } finally {
    c.kill();
    app.close();
  }
  assert.throws(
    () => normalise({ node: '6.17.1', start: 'node a.js', port: 3000, front: [{ path: '/', dir: '../x' }] }),
    /front/,
  );
});
test('a socket server whose page nobody serves gets one', () => {
  const r = (n, over) =>
    firstRecipe(
      {
        pkg: { dependencies: {} },
        still: 'client/index.html',
        entry: 'server.js',
        env: [],
        ports: [8000],
        lock: [],
        serverRequired: n,
        ...over,
      },
      '2012-04-10',
    ).recipe.front;
  assert.deepEqual(r(['websocket-server']), [
    { path: '/', dir: '.' },
    { path: 'ws', port: 8000 },
  ]);
  assert.deepEqual(r(['ws', 'express']), []);
  assert.deepEqual(r(['ws'], { servesFiles: true }), []);
  assert.deepEqual(r([]), []);
});
test('an app that hangs up halfway does not take the front door down', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sw-hangup-')),
    s = render(repo, { node: '6.17.1', start: 'node a.js', port: 45141, home: true });
  fs.writeFileSync(
    path.join(dir, 'front.cjs'),
    /<<'FRONT'\n([\s\S]*?)\nFRONT/.exec(s)[1].replace('listen(8088)', 'listen(45142)'),
  );
  const app = http
      .createServer((q, r) => {
        if (q.url === '/half') {
          r.writeHead(200, { 'content-length': 999 });
          r.write('x');
          return setTimeout(() => q.socket.destroy(), 30);
        }
        if (q.url === '/none') return q.socket.destroy();
        r.end('ok');
      })
      .listen(45141),
    c = spawn('node', [path.join(dir, 'front.cjs')], { stdio: 'ignore' });
  const get = (p) =>
    new Promise((ok) => {
      const r = http.request({ host: '127.0.0.1', port: 45142, path: p, method: 'POST' }, (a) => {
        let b = '';
        a.on('data', (d) => (b += d));
        a.on('error', () => ok('cut'));
        a.on('end', () => ok(b));
      });
      r.on('error', () => ok('refused'));
      r.end('body');
    });
  try {
    for (let i = 0; i < 40 && (await get('/')) !== 'ok'; i++) await new Promise((ok) => setTimeout(ok, 100));
    assert.equal(await get('/half'), 'cut');
    assert.match(await get('/none'), /not answering/);
    assert.equal(await get('/'), 'ok');
  } finally {
    c.kill();
    app.close();
  }
});
test('when the daily allowance is gone, nobody is asked twice', async () => {
  let n = 0;
  const e = await chat([], [], {
    pauseMs: 1,
    fetchImpl: async () => {
      n++;
      return {
        status: 429,
        json: async () => ({ error: { message: 'Rate limit exceeded: free-models-per-day-high-balance. ' } }),
      };
    },
  }).catch((x) => x);
  assert.ok(e instanceof NoAllowance);
  assert.equal(n, 1);
  assert.ok(e.until > Date.now() && e.until - Date.now() < 25 * 3600_000);
});

const RB = {
  root: '.',
  gems: ['rails', 'pg'],
  production: [],
  locked: { rails: '4.0.13', pg: '0.18.4' },
  hasLock: true,
  samples: [],
  rakefile: true,
  config: true,
  migrates: true,
  schema: 'schema',
  seeds: true,
  web: true,
  date: '2016-04-29',
  db: { file: 'config/database.yml', adapter: 'postgresql', database: 'todo' },
};
test('the Ruby version: what is written down, then the date, never newer than its Rails can take', () => {
  assert.equal(rubyFor('2016-02-29', { hint: '2.2.4' }), '2.2.10');
  assert.equal(rubyFor('2011-01-01', { hint: '1.8.7' }), '1.9.3-p551');
  assert.equal(rubyFor('2020-06-01'), '2.7.8');
  assert.equal(rubyFor('2016-06-01', { rails: '3.0.10' }), '1.9.3-p551');
  assert.equal(rubyFor('2018-06-01', { rails: '4.1.8' }), '2.3.8');
  assert.equal(rubyFor('2012-01-01', { rails: '3.2.3' }), '1.9.3-p551');
});
test('a Rails project gets its Ruby, its database and its tables without being asked', () => {
  const { recipe: r } = firstRuby({ rb: RB }, '2016-04-29');
  assert.deepEqual([r.services, r.before, r.home, r.port], [['postgres@9.6.24'], null, true, 3000]);
  assert.deepEqual(r.native, ['libpq-dev']);
  assert.deepEqual(
    r.fixes.map((f) => f.sh.slice(0, 44)),
    ['old bundle exec rake db:create db:schema:load', 'old bundle exec rake db:seed || echo "the st'].map((x) => x.slice(0, 44)),
  );
  const own = render(repo, { ...r, swaps: [['mimemagic', '0.3.5', '0.3.10']] }),
    theirs = renderUntouched(repo, r);
  for (const s of [own, theirs]) execFileSync('bash', ['-n'], { input: s });
  assert.ok(own.includes(`ruby-${r.ruby}-ubuntu-24.04`));
  assert.match(own, /mimemagic.*0\\\.3\\\.5.*\(0\.3\.10\)/);
  assert.doesNotMatch(own, /npm install/);
  assert.match(theirs, /bundle install/);
  assert.doesNotMatch(theirs, /ruby-builder|npm install/);
  assert.throws(() => normalise({ ...r, ruby: '9.9' }), /ruby must be/);
  assert.equal(kindOf({ rb: RB, pkg: { devDependencies: { gulp: '3' } } }), 'ruby');
});
test('settings the author left as samples are not written over', () => {
  const f = firstRuby(
    { rb: { ...RB, db: { adapter: 'sqlite3' }, samples: [{ from: 'config/database.yml.example', to: 'config/database.yml' }] } },
    '2016-02-29',
  ).recipe.fixes.map((x) => x.sh);
  assert.match(f[0], /^cp -n/);
  assert.ok(!f.some((x) => /printf/.test(x)));
  assert.match(firstRuby({ rb: { ...RB, db: { adapter: 'sqlite3' } } }, '2016-02-29').recipe.fixes[0].sh, /adapter: sqlite3/);
});
test('a gem withdrawn from RubyGems is replaced by the next version', async () => {
  const fetchImpl = async (u) => ({
    ok: true,
    text: async () => (u.endsWith('mimemagic') ? '---\n0.3.0 |x\n0.3.10 a:>= 0|x\n0.4.0 |x\n' : '---\n1.0.0 |x\n1.0.0-java |x\n'),
  });
  const { swaps, notes } = await gemCheck({ mimemagic: '0.3.5', rake: '1.0.0' }, { fetchImpl });
  assert.deepEqual(swaps, [['mimemagic', '0.3.5', '0.3.10']]);
  assert.match(notes[0], /withdrawn/);
});
test('RubyGems answers as it was on a day, in the format old bundlers read', async () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sw-gems-')), 'a.mjs');
  fs.writeFileSync(
    f,
    `globalThis.fetch = async () => ({ ok: true, text: async () => '---\\n1.0 rack:>= 0.9&< 2|checksum:a,created_at:2010-01-01T0\\n2.0 |checksum:b,created_at:2015-01-01T0\\n1.0-java |checksum:c,created_at:2010-01-01T0\\n' });\n${GEMS_ASOF.replace("import http from 'node:http';", "const http = (await import('node:http')).default;")}`,
  );
  const c = spawn('node', [f, '2012-01-01', '45131'], { stdio: 'ignore' });
  let got;
  try {
    for (let i = 0; i < 40 && !got; i++) {
      try {
        got = await new Promise((ok, no) =>
          http
            .get('http://127.0.0.1:45131/api/v1/dependencies?gems=x', (r) => {
              const b = [];
              r.on('data', (d) => b.push(d));
              r.on('end', () => ok(Buffer.concat(b)));
            })
            .on('error', no),
        );
      } catch {
        await new Promise((ok) => setTimeout(ok, 100));
      }
    }
  } finally {
    c.kill();
  }
  assert.equal(
    got.toString('latin1'),
    '\x04\b[\x06{\t:\tname"\x06x:\x0bnumber"\b1.0:\rplatform"\truby:\x11dependencies[\x06[\x07"\track"\x10>= 0.9, < 2',
  );
});
const surveyOf = (files) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'sw-survey-'));
  for (const [f, t] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true });
    fs.writeFileSync(path.join(d, f), t);
  }
  const git = (...a) => execFileSync('git', a, { cwd: d, stdio: 'ignore' });
  git('init', '-q');
  git('add', '-A');
  git('-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-qm', 'x');
  return JSON.parse(execFileSync('node', [new URL('../src/survey.mjs', import.meta.url).pathname], { cwd: d, encoding: 'utf8' }));
};
test('the survey reads a Rails project and an old Sinatra file', () => {
  const { rb } = surveyOf({
    Gemfile: "source :rubygems\ngem 'rails', '3.0.10'\ngem 'mysql2'\ngroup :production do\n  gem 'pg'\nend\n",
    'Gemfile.lock': 'GEM\n  remote: x\n  specs:\n    rails (3.0.10)\n      rake\n    mysql2 (0.2.6)\n\nDEPENDENCIES\n  rails\n',
    'config/application.rb': '',
    'config.ru': '',
    Rakefile: '',
    'db/schema.rb': '',
    'db/seeds.rb': '# nothing\n',
    'config/examples/database.yml':
      'base: &base\n  adapter: mysql2\n  username: root\ndevelopment:\n  <<: *base\n  database: casts_development\n',
  });
  assert.deepEqual(
    [rb.web, rb.locked, rb.production, rb.seeds, rb.schema],
    [true, { rails: '3.0.10', mysql2: '0.2.6' }, ['pg'], false, 'schema'],
  );
  assert.deepEqual(rb.samples, [{ from: 'config/examples/database.yml', to: 'config/database.yml' }]);
  assert.deepEqual([rb.db.adapter, rb.db.database, rb.db.username], ['mysql2', 'casts_development', 'root']);
  const old = surveyOf({
    'short.rb':
      "require 'rubygems'\nrequire 'sinatra'\nrequire 'sinatra/activerecord'\nrequire 'models'\nset :database, 'postgres://bob:x@localhost/short_dev'\n",
    'models.rb': '',
    README: 'gem install base58',
  }).rb;
  assert.deepEqual(old.gems, ['sinatra', 'sinatra-activerecord', 'base58']);
  assert.deepEqual(
    [old.bare, old.entry, old.local, old.link],
    [true, 'short.rb', true, { kind: 'postgres', user: 'bob', host: 'localhost', name: 'short_dev' }],
  );
});
test('a file or folder imported in the wrong case is linked under the name the code uses', () => {
  const s = surveyOf({
    'client/package.json': '{"scripts":{"start":"next start"},"dependencies":{"next":"6"}}',
    'client/pages/_app.js':
      "import Nav from '../components/Nav'\nimport { a } from '../LIB/Api'\nimport ok from '../components/ok'\nimport './none'\nimport React from 'react'",
    'client/components/nav.js': '',
    'client/components/ok.jsx': '',
    'client/lib/api/index.js': '',
  });
  assert.deepEqual(
    s.caseClash.map((c) => [c.asks, c.actual]),
    [
      ['client/components/Nav.js', 'client/components/nav.js'],
      ['client/LIB', 'client/lib'],
      ['client/lib/Api', 'client/lib/api'],
    ],
  );
  assert.deepEqual(
    mechanicalFixes({ ...s, root: 'client' }).map((f) => f.sh),
    ["ln -sf 'nav.js' 'components/Nav.js'", "ln -sf 'lib' 'LIB'", "ln -sf 'api' 'lib/Api'"],
  );
});
test('a database name is not mistaken for a command or a docker image', () => {
  const s = surveyOf({
    'package.json': '{"scripts":{"start":"sequelize db:migrate && node app.js"},"dependencies":{"pg":"6"}}',
    'app.js': 'const a = { db: models.sequelize };',
    'docker-compose.yml': 'services:\n  database:\n    image: postgres\n',
    'config.json': '{"database": "codimd", "dialect": "postgres"}',
  });
  assert.deepEqual(s.databases, ['codimd']);
});

test('the PHP version: functions that are gone, then what is written down, then the date', () => {
  assert.equal(phpFor('2012-01-01'), '5.4');
  assert.equal(phpFor('2019-01-01', { old: 'mysql_connect' }), '5.6');
  assert.equal(phpFor('2014-06-01', { old: 'mcrypt' }), '5.5');
  assert.equal(phpFor('2018-06-01', { hint: '>=5.5.9' }), '7.2');
  assert.equal(phpFor('2022-06-01', { hint: '^7.3' }), '7.4');
  assert.equal(phpFor('2022-06-01', { hint: '^7.3|^8.0' }), '8.1');
  assert.equal(phpFor('2016-07-01', { floor: '7.4' }), '7.4');
});
test('an old PHP project gets its PHP, its database and its tables without being asked', () => {
  const s = surveyOf({
    'index.php': '<?php include "includes/functions.php"; ?>',
    'includes/config.php':
      "<?php define('DB_HOSTNAME', 'localhost'); define('DB_DATABASE', 'phurl3'); // define('DB_NAME', 'nope');",
    'includes/functions.php': '<?php mysql_connect(DB_HOSTNAME, "u", "p");',
    'phurl3db.sql': 'CREATE TABLE `a` (id int) ENGINE=InnoDB;',
    '.htaccess': 'RewriteEngine On\nRewriteRule ^([a-z0-9]+)$ go.php?alias=$1 [L]\n',
    README: 'x',
  });
  assert.equal(kindOf(s), 'php');
  const { recipe: r, why } = firstRecipe({ ...s, php: { ...s.php, date: '2012-10-19' } }, '2012-10-19');
  assert.deepEqual([r.php, r.services, r.databases, r.dir], ['5.4', ['mysql@5.6.51'], ['phurl3'], '.']);
  assert.equal(r.fixes[0].sh, "mariadb -h 127.0.0.1 phurl3 < 'phurl3db.sql'");
  assert.ok(why.some((w) => /htaccess/.test(w)));
  const own = render(repo, r),
    theirs = renderUntouched(repo, r);
  for (const x of [own, theirs, render(repo, { ...r, php: '7.4', composer: true, before: '2020-01-01' })])
    execFileSync('bash', ['-n'], { input: x });
  assert.match(own, /php-5\.4\.tar\.zst/);
  assert.match(own, /export ROOT/);
  assert.doesNotMatch(own, /npm install/);
  assert.match(theirs, /php-cli/);
  assert.doesNotMatch(theirs, /php5-ubuntu|npm install/);
});
test('a Laravel project is set up the way its version did it', () => {
  const p = {
    root: '.',
    site: 'public',
    composer: true,
    lock: true,
    databases: [],
    users: [],
    samples: [{ from: '.env.example', to: '.env' }],
    db: 'mysql',
    migrates: true,
    seeds: false,
    date: '2017-05-01',
  };
  const five = firstPhp({ php: { ...p, laravel: '5.4', framework: 'Laravel 5.4' } }, '2017-05-01').recipe;
  assert.deepEqual(
    five.fixes.map((f) => f.sh),
    ["cp -n '.env.example' '.env'", 'old php artisan key:generate', 'old php artisan migrate --no-interaction --force'],
  );
  assert.equal(five.env.DB_DATABASE, five.databases[0]);
  assert.match(five.start, /-t 'public'/);
  assert.match(
    firstPhp({ php: { ...p, laravel: '3', samples: [], databases: ['blog'], composer: false } }, '2012-05-01').recipe.fixes[0].sh,
    /migrate:install/,
  );
});
test('code without a page to open is named as such', () => {
  assert.throws(() => firstRecipe({ pkg: null, php: { web: false }, env: [], ports: [] }, '2015-01-01'), /no page to open/);
});
test('Packagist answers as it was on a day', async () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sw-pack-')), 'a.mjs'),
    d = {
      packages: {
        'a/b': [
          {
            version: '2.0',
            time: '2020-01-01T0',
            dist: { url: 'https://api.github.com/repos/a/b/zipball/abc' },
            require: { php: '8' },
          },
          { version: '1.0', time: '2012-01-01T0' },
        ],
      },
      minified: 'composer/2.0',
    };
  fs.writeFileSync(
    f,
    `globalThis.fetch = async () => ({ ok: true, json: async () => (${JSON.stringify(d)}) });\n${PACKAGES_ASOF.replace("import http from 'node:http';", "const http = (await import('node:http')).default;")}`,
  );
  const c = spawn('node', [f, '2015-01-01', '45141'], { stdio: 'ignore' });
  let got;
  try {
    for (let i = 0; i < 40 && !got; i++) {
      try {
        got = await new Promise((ok, no) =>
          http
            .get('http://127.0.0.1:45141/p2/a/b.json', (r) => {
              let b = '';
              r.on('data', (x) => (b += x));
              r.on('end', () => ok(b));
            })
            .on('error', no),
        );
      } catch {
        await new Promise((ok) => setTimeout(ok, 100));
      }
    }
  } finally {
    c.kill();
  }
  const l = JSON.parse(got).packages['a/b'];
  assert.equal(l.length, 1);
  assert.deepEqual(
    [l[0].version, l[0].require.php, l[0].dist.url],
    ['1.0', '8', 'https://codeload.github.com/a/b/legacy.zip/abc'],
  );
});
test('the router is PHP that keeps its backslashes', () => {
  assert.match(ROUTER, /\\s\+/);
  assert.match(ROUTER, /\\\.\(ht\|git\|env\)/);
});
test('bigger Node projects: database address, build tools with C++ parts, dead downloads and the port in a settings file', () => {
  const base = { entry: 'app.js', env: [], ports: [], lock: ['yarn.lock'], serverRequired: ['express'], hosts: [] },
    pkg = (o) => ({ scripts: { start: 'node app.js' }, dependencies: {}, ...o });
  const a = firstRecipe(
    {
      ...base,
      env: ['CMD_DB_URL', 'TEST_DB_URL', 'MONGO_DB_URL'],
      databases: ['codimd'],
      pkg: pkg({ dependencies: { pg: '8' } }),
    },
    '2021-01-01',
  ).recipe;
  assert.deepEqual(a.env, { CMD_DB_URL: 'postgres://postgres@127.0.0.1:5432/codimd' });
  assert.deepEqual(a.databases, ['codimd']);
  const b = firstRecipe({ ...base, env: ['DATABASE_URL'], pkg: pkg({ dependencies: { mysql: '2' } }) }, '2016-01-01').recipe;
  assert.deepEqual([b.env.DATABASE_URL, b.databases], ['mysql://root@127.0.0.1:3306/app', ['app']]);
  const c = firstRecipe(
    { ...base, pkg: pkg({ devDependencies: { 'node-sass': '3' }, scripts: { start: 'node app.js', build: 'webpack' } }) },
    '2016-12-01',
  ).recipe;
  assert.deepEqual([c.native, c.dropDev], [['node-sass'], false]);
  assert.deepEqual(firstRecipe({ ...base, pkg: pkg({ devDependencies: { 'node-sass': '3' } }) }, '2016-12-01').recipe.native, []);
  const d = firstRecipe(
    {
      ...base,
      env: ['PORT'],
      samples: [{ from: '.relaxrc.sample', to: '.relaxrc', port: 8080 }],
      pkg: pkg({ dependencies: { sharp: '^0.16.1' } }),
    },
    '2016-12-01',
  ).recipe;
  assert.deepEqual([d.add, d.port], [['sharp@0.22.1'], 8080]);
  const s = surveyOf({
    'package.json': '{"scripts":{"start":"node app.js"}}',
    'app.js': '',
    'readme.md': 'copy .apprc.sample',
    '.apprc.sample': '{\n  "port": 8080\n}',
  });
  assert.deepEqual(s.samples, [{ from: '.apprc.sample', to: '.apprc', port: 8080 }]);
});
test('only packages that make their own files get their install step', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sw-step-')),
    put = (n, scripts, gyp) => {
      fs.mkdirSync(path.join(dir, 'node_modules', n), { recursive: true });
      fs.writeFileSync(path.join(dir, 'node_modules', n, 'package.json'), JSON.stringify({ scripts }));
      if (gyp) fs.writeFileSync(path.join(dir, 'node_modules', n, 'binding.gyp'), '');
    };
  put('unicode', { postinstall: 'node install.js' });
  put('phantomjs', { install: 'node install.js' });
  put('core-js', { postinstall: 'node postinstall.js' });
  put('sharp', { install: 'node build.js' }, true);
  put('@a/tables', { install: 'node make.js' });
  const line = render(repo, base)
      .split('\n')
      .find((l) => l.includes('install step of')),
    code = /\$\((node -e .*?)\); do echo/.exec(line)[1];
  assert.equal(execFileSync('bash', ['-c', code], { cwd: dir, encoding: 'utf8' }), '@a/tables\nunicode\n');
});
test('a page that spells out its own address still works from anywhere', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sw-own-')),
    s = render(repo, { node: '6.17.1', start: 'node a.js', port: 45151, home: true });
  fs.writeFileSync(
    path.join(dir, 'front.cjs'),
    /<<'FRONT'\n([\s\S]*?)\nFRONT/.exec(s)[1].replace('listen(8088)', 'listen(45152)'),
  );
  const html =
      '<form action="http://localhost:45151/compose"><a href="http://127.0.0.1:45151">é</a><script>io("http://localhost:45151")</script><a href="http://localhost:9/x">',
    want = '<form action="/compose"><a href="/">é</a><script>io("")</script><a href="http://localhost:9/x">';
  const app = http
    .createServer((q, r) => {
      if (q.url === '/raw') {
        r.writeHead(200, { 'content-type': 'text/plain' });
        return r.end(html);
      }
      r.writeHead(200, {
        'content-type': 'text/html; charset=utf-8',
        ...(q.url === '/known' ? { 'content-length': Buffer.byteLength(html) } : {}),
      });
      r.end(q.method === 'HEAD' ? undefined : html);
    })
    .listen(45151);
  const c = spawn('node', [path.join(dir, 'front.cjs')], { stdio: 'ignore' });
  try {
    for (let i = 0; i < 60; i++) {
      try {
        await fetch('http://127.0.0.1:45152/');
        break;
      } catch {
        await new Promise((r) => setTimeout(r, 100));
      }
    }
    const get = async (p, o) => (await fetch('http://127.0.0.1:45152' + p, o)).text();
    assert.equal(await get('/known'), want);
    assert.equal(await get('/stream'), want);
    assert.equal(await get('/raw'), html);
    assert.equal((await fetch('http://127.0.0.1:45152/known', { method: 'HEAD' })).status, 200);
  } finally {
    c.kill();
    app.close();
    app.closeAllConnections();
  }
});
test('front-end projects start with their own tool, the way their author did', () => {
  const go = (start, deps = {}, more = {}) => toolStart({ scripts: { start, ...more }, dependencies: deps });
  assert.deepEqual(go('cross-env PORT=4100 react-scripts start', { 'react-scripts': '1.1.1' }), {
    name: 'Create React App',
    port: 4100,
    start: 'react-scripts start',
    env: { BROWSER: 'none', DISABLE_ESLINT_PLUGIN: 'true', SKIP_PREFLIGHT_CHECK: 'true', PORT: '4100' },
    oldHash: true,
  });
  assert.equal(go('react-scripts start', { 'react-scripts': '^5.0.1' }).oldHash, false);
  assert.equal(go('npm run dev', { next: '9.1.0' }, { dev: 'next dev -p 4000' }).start, 'next dev -p 4000');
  assert.equal(go('next').start, 'next dev -p 3000');
  assert.equal(toolStart({ scripts: { dev: 'vite', build: 'vite build' } }).start, 'vite --port 3000');
  assert.equal(go('ng serve --open').port, 4200);
  assert.equal(
    go('webpack-dev-server --mode development --open --port 8081').start,
    'webpack-dev-server --mode development --port 8081',
  );
  for (const s of ['node server.js', 'nodemon app.js', 'gulp serve', 'nextcloud run', 'node server.js && next build'])
    assert.equal(go(s), null, s);
  assert.equal(toolStart({ scripts: { start: 'node server', dev: 'next dev' } }), null);
  assert.equal(toolStart(null), null);
  const s = {
      pkg: {
        scripts: { start: 'react-scripts start', build: 'react-scripts build' },
        dependencies: { react: '16', 'react-scripts': '3.4.1' },
      },
      codeDate: '2022-11-17',
      lock: ['package-lock.json'],
      ports: [],
      env: [],
      tree: [],
      still: 'public/index.html',
      runs: [],
    },
    { recipe: r } = firstRecipe(s, '2022-11-17', 'x');
  assert.deepEqual(
    [r.start, r.port, r.home, r.dropDev, r.env.NODE_OPTIONS],
    ['react-scripts start', 3000, true, false, '--openssl-legacy-provider'],
  );
  assert.ok(!r.fixes.some((f) => /run build/.test(f.sh)));
  execFileSync('bash', ['-n'], { input: render(repo, normalise(r)) });
});
