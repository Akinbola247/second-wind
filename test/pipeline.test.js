// The whole job against a fake lab: who decides, what gets wiped, and what may count as revived.
import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'sw-test-'));
const { rescue, aroundError, npmFailure, byAgent } = await import('../src/pipeline.js');
const { NoAllowance } = await import('../src/model.js');

const survey = {
  pkg: { dependencies: { express: '3.x' } },
  tree: ['server.js'],
  entry: 'server.js',
  entryText: '',
  env: [],
  required: ['express'],
  ports: [3000],
  external: [],
  caseClash: [],
  lock: [],
  vendored: false,
  bower: false,
  root: '.',
  codeDate: '2014-03-09',
  pages: {},
  readme: '',
};
const signIn = { name: 'Sign in', steps: [{ open: '/' }, { fill: '#n', text: 'x' }, { click: 'b' }, { see: 'Hello' }] };
const hard = {
  name: 'Message survives',
  steps: [{ open: '/' }, { fill: '#n', text: '{{token}}' }, { press: 'Enter' }, { reload: true }, { see: '{{token}}' }],
};
const looks = { name: 'Opens', steps: [{ open: '/' }, { see: 'Welcome' }] };

/** `outcome(check, untouched)` says how the browser check goes; `crashes` is how often the app died meanwhile. */
function world({
  outcome,
  checks,
  crashes = 0,
  fixes = [],
  added = 0,
  bare = false,
  facts = {},
  up = false,
  stops = [],
  dead = false,
}) {
  const seen = { wipes: 0, ran: [], events: [], told: [] };
  let untouched = false,
    i = 0,
    built = 0;
  const lab = {
    wipe: async () => {
      seen.wipes++;
    },
    putFile: async (f) => {
      if (/found\.sh|recover\.sh/.test(f)) untouched = f.includes('found');
    },
    exec: async (c) => ({
      status: c.includes('recover.sh') && stops.includes(++built) ? 1 : 0,
      stdout: c.includes('--numstat')
        ? `${added}\t0\tapp.js`
        : c.includes('survey.mjs')
          ? JSON.stringify({ ...survey, ...facts })
          : '',
      stderr: '',
    }),
    serve: async () => ({ up: true, code: 200, log: '' }),
    starts: async () => 1 + (untouched ? 0 : crashes),
    appLog: async () => '',
    secureScripts: async () => [],
    runCheck: async (check) => {
      seen.ran.push([check.name, untouched]);
      const pass = outcome(check, untouched);
      return {
        pass,
        grade:
          check === undefined
            ? 'opens'
            : check.name === 'Message survives'
              ? 'strong'
              : check.name === 'Opens'
                ? 'opens'
                : 'works',
        steps: [],
        broken: [],
        page: up && { at: '/', usable: ['a'], text: 'hi' },
        bare: bare && seen.ran.length < 2 ? ['/main.css'] : [],
        error: pass ? undefined : 'step failed',
      };
    },
  };
  const chatImpl = async (messages) => {
    seen.told.push(messages.at(-1).content);
    const check = checks[Math.min(i++, checks.length - 1)];
    if (check === 'gone') throw new Error('allowance used up');
    if (check === 'spent') throw new NoAllowance();
    return {
      model: 'fake',
      message: {
        content: '',
        tool_calls: [
          check
            ? {
                id: String(i),
                function: {
                  name: 'attempt',
                  arguments: JSON.stringify({
                    recipe: { node: '0.10.48', start: 'node server.js', port: 3000, ...(fixes && { fixes }) },
                    check,
                  }),
                },
              }
            : { id: String(i), function: { name: 'give_up', arguments: '{"reason":"nothing left to try"}' } },
        ],
      },
    };
  };
  const job = { id: 'abcdef0123', repo: { full: 'a/b', sha: 'a'.repeat(40), date: '2014-03-09', about: '' } };
  return {
    seen,
    job,
    run: () =>
      rescue(job, (k, text) => seen.events.push([k, text]), {
        lab,
        chatImpl,
        visitImpl: async () => ({ ok: !dead, status: dead ? 500 : 200 }),
      }),
  };
}

test('revived means: agent passed, control failed, replay passed, each from blank', async () => {
  const w = world({ checks: [hard], outcome: (c, untouched) => !untouched });
  await w.run();
  assert.equal(w.job.status, 'revived');
  assert.equal(w.job.proof.grade, 'strong');
  assert.deepEqual(
    w.seen.ran.map((r) => r[1]),
    [false, true, false],
  );
  assert.equal(w.seen.wipes, 5); // survey, as found, attempt, control, proof
});
test('a project that passes untouched was never dead', async () => {
  const w = world({ checks: [hard], outcome: () => true });
  await w.run();
  assert.equal(w.job.status, 'alive');
  assert.equal(w.job.proof, undefined);
});
test('an app that crashes and restarts during the check has failed', async () => {
  const w = world({ checks: [hard, null], outcome: () => true, crashes: 1 });
  await w.run();
  assert.equal(w.job.status, 'beyond');
});
test('passing once is not enough when the replay fails', async () => {
  let n = 0;
  const w = world({ checks: [hard], outcome: (c, u) => !u && n++ === 0 });
  await w.run();
  assert.equal(w.job.status, 'beyond');
  assert.match(w.job.reason, /not when replayed/);
});
test('a build that stops during the replay is tried once more from blank, and only once', async () => {
  const outcome = (c, untouched) => !untouched;
  const a = world({ checks: [hard], outcome, stops: [2] });
  await a.run();
  assert.equal(a.job.status, 'revived');
  assert.equal(a.seen.wipes, 6);
  const b = world({ checks: [hard], outcome, stops: [2, 3] });
  await b.run();
  assert.equal(b.job.status, 'beyond');
  assert.match(b.job.reason, /not when replayed/);
});
test('a check that only opens the page is sent back', async () => {
  const w = world({ checks: [looks, hard], outcome: (c, u) => !u });
  await w.run();
  assert.equal(w.job.check.name, 'Message survives');
  assert.equal(w.job.attempts, 2);
});
test('the log keeps the error, not the restart after it', () => {
  const log = `listening\n${'x\n'.repeat(900)}TypeError: mime.lookup is not a function\n    at static.js\n=== start 3\n${'Warning: old\n'.repeat(200)}listening`;
  assert.match(aroundError(log), /mime\.lookup/);
  assert.ok(aroundError(log).length <= 1500);
  assert.equal(aroundError('all fine'), 'all fine');
  assert.match(npmFailure('install exit 1\nnpm error code ETARGET'), /ETARGET/);
  assert.equal(npmFailure('install exit 0'), '');
  assert.match(
    npmFailure('install exit 18\nYour Ruby version is 4.0.7, but your Gemfile specified 2.2.4'),
    /^\$ bundle install\nYour Ruby/,
  );
  assert.match(npmFailure('install exit 1\nERROR: No matching distribution found for x'), /^\$ pip install\nERROR/);
});
test('an app that lost its styles is sent back once', async () => {
  const w = world({ checks: [hard], outcome: (c, u) => !u, bare: true });
  await w.run();
  assert.equal(w.job.status, 'revived');
  assert.equal(w.job.attempts, 2);
  assert.deepEqual(w.job.proof.bare, []);
  assert.ok(w.seen.events.some((e) => /lost its styles/.test(e[1])));
});
test('writing the missing feature is not a repair', async () => {
  const long = world({
    checks: [hard, null],
    outcome: (c, u) => !u,
    fixes: [{ why: 'Add a route', sh: `cat >> app.js <<X\n${'app.get("/x")\n'.repeat(60)}X` }],
  });
  await long.run();
  assert.equal(long.job.status, 'beyond');
  assert.equal(long.seen.ran.length, 0);
  const sly = world({
    checks: [hard, null],
    outcome: (c, u) => !u,
    fixes: [{ why: 'Fetch a file', sh: 'curl -s x > app.js' }],
    added: 40,
  });
  await sly.run();
  assert.equal(sly.job.status, 'beyond');
  assert.ok(sly.seen.events.some((e) => /rewrite/.test(e[1])));
});
test('a harder check is asked for, and its failure is on record', async () => {
  const up = world({ checks: [signIn, hard], outcome: (c, u) => !u });
  await up.run();
  assert.equal(up.job.proof.grade, 'strong');
  assert.equal(up.job.stretch, undefined);
  const down = world({ checks: [signIn, hard, null], outcome: (c, u) => !u && c.name === 'Sign in' });
  await down.run();
  assert.equal(down.job.status, 'revived');
  assert.equal(down.job.check.name, 'Sign in');
  assert.match(down.job.stretch, /Message survives.*did not pass/);
});

test('when the app is up and only the check is wrong at the end, there is room to correct it', async () => {
  const tries = (last) => [...Array.from({ length: 10 }, (_, i) => ({ ...signIn, name: `Try ${i}` })), last, null],
    outcome = (c, untouched) => !untouched && c.name === 'Message survives';
  const a = world({ checks: tries(hard), outcome, up: true });
  await a.run();
  assert.equal(a.job.status, 'revived');
  const b = world({ checks: tries(hard), outcome });
  await b.run();
  assert.equal(b.job.status, 'beyond');
  assert.equal(b.job.attempts, 10);
  const c = world({ checks: [...Array.from({ length: 30 }, (_, i) => ({ ...signIn, name: `Try ${i}` }))], outcome, up: true });
  await c.run();
  assert.equal(c.job.attempts, 12);
});
test('a recipe that already failed is not run again, and a fix that went missing is named', async () => {
  const w = world({
    checks: [signIn, signIn, signIn, null],
    outcome: () => false,
    fixes: null,
    facts: { samples: [{ from: 'config.sample.js', to: 'config.js' }] },
  });
  await w.run();
  assert.equal(w.job.attempts, 1);
  assert.equal(w.seen.ran.length, 1);
  assert.match(w.seen.told.at(-1), /exactly what already failed/);
  assert.match(w.seen.told.at(-1), /came without .*fixes/);
  assert.match(w.seen.told.at(-1), /config\.sample\.js/);
});
test('what already passed is still proven when the models stop answering, and nothing is claimed when nothing passed', async () => {
  const soft = { name: 'Click works', steps: [{ open: '/' }, { click: '#a' }, { js: 'window.x' }] };
  const w = world({ checks: [soft, 'gone'], outcome: (c, untouched) => !untouched });
  await w.run();
  assert.equal(w.job.status, 'revived');
  assert.equal(w.job.check.name, 'Click works');
  await assert.rejects(world({ checks: ['gone'], outcome: () => true }).run(), /allowance/);
});

test("files an app rewrites by itself are not the agent's edits, but nothing the agent could reach is missed", () => {
  const stat = '22\t0\tlocales/en.json\n3\t1\tlib/db.js\n',
    r = (sh) => ({ fixes: [{ sh }], start: 'node app.js', also: [] }),
    n = (sh) => byAgent(stat, r(sh)).reduce((t, f) => t + f.n, 0);
  assert.equal(n('old npm run build'), 0);
  assert.equal(n("sed -i 's/a/b/' lib/db.js"), 3);
  assert.equal(n("sed -i 's/a/b/' locales/*.json"), 25);
  assert.equal(n('node -e "write()"'), 25);
  assert.equal(n('git apply x'), 25);
  assert.equal(byAgent('', r('x')).length, 0);
});

// Between revived and not: the page is back, but nobody has shown that the project works.
const shows = (c, untouched) => c.name === 'The page opens' && !untouched;
test('when the models are spent, what plain code brought back is kept, but not called revived', async () => {
  const w = world({ checks: ['spent'], outcome: shows, dead: true });
  await w.run();
  assert.equal(w.job.status, 'partial');
  assert.ok(w.job.waitUntil > Date.now());
  assert.ok(w.job.script);
  assert.equal(w.job.control.passed, false);
  assert.deepEqual(w.seen.ran, [
    ['The page opens', false],
    ['The page opens', true],
    ['The page opens', false],
  ]);
});
test('nothing opens and the models are spent: the whole rescue waits', async () => {
  await assert.rejects(world({ checks: ['spent'], outcome: () => false, dead: true }).run(), NoAllowance);
});
test('the agent gives up on a page that opens: that is partial too, with nothing left to wait for', async () => {
  const w = world({ checks: [hard, null], outcome: shows, dead: true });
  await w.run();
  assert.equal(w.job.status, 'partial');
  assert.equal(w.job.waitUntil, undefined);
  assert.match(w.seen.told[0], /already been run from blank/);
});
test('a page that also opens untouched is not worth keeping', async () => {
  const w = world({ checks: [null], outcome: (c) => c.name === 'The page opens', dead: true });
  await w.run();
  assert.equal(w.job.status, 'beyond');
  assert.equal(w.job.recipe, undefined);
});
test('a real check beats a page that opens', async () => {
  const w = world({ checks: [hard], outcome: (c, untouched) => !untouched, dead: true });
  await w.run();
  assert.equal(w.job.status, 'revived');
  assert.equal(w.job.proof.grade, 'strong');
});
