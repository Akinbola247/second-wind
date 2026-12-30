import test from 'node:test';
import assert from 'node:assert/strict';
import {
  short,
  headline,
  copies,
  crashText,
  facts,
  edits,
  tries,
  moment,
  outcome,
  closest,
  meaning,
  step,
} from '../public/words.js';

const job = {
  id: 'a'.repeat(10),
  status: 'revived',
  repo: { full: 'x/nodecellar' },
  codeDate: '2012-10-10',
  check: {
    name: 'Add a wine',
    steps: [{ open: '/' }, { fill: '#n', text: '{{token}}' }, { wait: 500 }, { reload: true }, { see: '{{token}}' }],
  },
  proof: { seconds: 14, grade: 'strong', changed: [] },
  recipe: {
    node: '0.10.48',
    before: '2012-11-15',
    dropDev: true,
    add: ['bson@0.2'],
    services: ['mongodb@2.6.12'],
    fixes: [{ why: 'A page asks for A.js, but the file is called a.js' }],
  },
  story: [
    { t: 1, k: 'clue', text: 'Code last changed 2012-10-10, so Node 0.10.48 (the project asks for 0.8.4)' },
    { t: 1, k: 'clue', text: 'It talks to MongoDB, so MongoDB 2.6.12 from the same era' },
    { t: 1, k: 'clue', text: 'Packages as npm offered them on 2012-10-13' },
  ],
};

test('long names are cut to the part that says what it is', () => {
  assert.equal(short('a/nodecellar'), 'nodecellar');
  assert.equal(short('a/Node.js--Socket.io-and-Express-based-Multiplayer-Bingo-Game'), 'Multiplayer-Bingo-Game');
  assert.equal(short('a/Chat-Tutorial-with-Node.js--Socket.io-and-Express'), 'Chat-Tutorial');
  assert.equal(short('a/node-express-socket.io-with-express'), 'node-express-socket.io-with-express');
});
test('the headline counts honestly', () => {
  assert.equal(headline(10, 9), 'Nine of the ten projects we tried came back');
  assert.equal(headline(3, 3), 'All three projects we tried came back');
  assert.equal(headline(2, 0), 'None of the two projects we tried came back');
});
test('both copies are told step by step, stopping where the untouched one failed', () => {
  const c = copies({
    ...job,
    control: {
      why: 'the server crashed 1 time(s) while the page was being used; step 5 {"see":"windnvd2a2"}: never became true; page text: x',
    },
  });
  assert.deepEqual(
    c.left.map((x) => x.ok),
    [true, true, true, false, false],
  );
  assert.match(c.left.at(-1).text, /See that word: it never happened/);
  assert.equal(c.right.length, 6);
  assert.ok(c.right.every((x) => x.ok));
  assert.match(copies({ ...job, control: { why: 'It never answered a request' } }).left[0].text, /never showed a page/);
  assert.match(
    copies({ ...job, control: { why: 'step 1 {"open":"/"}: HTTP 500' } }).left[0].text,
    /Open the page: only an error came back \(HTTP 500\)/,
  );
});
test('what it needed follows the final recipe, not the first guess', () => {
  const f = Object.fromEntries(facts(job));
  assert.match(f['Node 0.10.48'], /10 October 2012/);
  assert.match(f['Packages from 15 November 2012'], /13 October 2012, did not work/);
  assert.ok(f['bson@0.2']);
  assert.match(f['One repair'], /a\.js\.$/);
  assert.equal(facts(job).filter(([t]) => /MongoDB/.test(t)).length, 1);
});
test('a page that only opens is described without repeating itself', () => {
  const j = {
    status: 'partial',
    proof: { grade: 'opens' },
    story: [
      { k: 'clue', text: 'It is a Create React App project, so it starts the way its author started it: react-scripts start' },
      { k: 'clue', text: 'Package versions come from the repo itself' },
    ],
  };
  const [tool, versions] = facts(j);
  assert.deepEqual(tool, [
    'Create React App, started its own way',
    'Its author ran it with "react-scripts start", so the rescue does too.',
  ]);
  assert.match(versions[1], /exact enough/);
  assert.equal(meaning(j), 'It opened and stayed up, but nothing on it was tried.');
});
test('edits separate added files from changed ones', () => {
  assert.equal(edits({ changed: [] }), 'None of its own files were changed.');
  assert.equal(edits({ changed: ['?? a.css'] }), 'One file was added. None of its own were changed.');
  assert.equal(edits({ changed: ['M v.jade', '?? a.css', '?? b.css'] }), 'One file was changed and two added.');
});
test('the crash shown is the crash, without the restart after it', () => {
  const t = crashText(
    'ok\nx/fresh.js:29\n  var a = b.c;\n          ^\n\nTypeError: no\n    at y (/home/sprite/found/app/z.js:1)\n\nNode.js v26.10.0\n=== start 3\nlistening',
  );
  assert.match(t, /^x\/fresh\.js:29/);
  assert.match(t, /at y \(z\.js:1\)/);
  assert.match(t, /v26\.10\.0$/);
});
test('tries read as an idea and what came of it', () => {
  const t = tries([
    { k: 'attempt', n: 1, text: '' },
    { k: 'failed', text: 'The build stopped' },
    { k: 'thought', text: 'The date is wrong. Let me try a later date.' },
    { k: 'attempt', n: 2, text: '' },
    { k: 'step', text: 'Up in 9s. Opening it in a browser' },
  ]);
  assert.deepEqual(
    t.map((x) => x.n),
    [2, 1],
  );
  assert.equal(t[1].learned, 'The build stopped.');
  assert.match(t[0].idea, /^The date is wrong/);
  assert.match(t[0].learned, /browser is using it/);
  assert.equal(
    closest([
      { k: 'attempt', n: 1, text: '' },
      { k: 'failed', text: 'The check failed: step 1 {"open":"/"}: HTTP 500' },
      { k: 'attempt', n: 2, text: '' },
      { k: 'failed', text: 'The build stopped' },
    ]),
    'The page only gave an error (HTTP 500).',
  );
  const lab = tries([
    { k: 'attempt', n: 1, text: '' },
    { k: 'failed', text: 'The build stopped' },
    { k: 'trial', text: 'x' },
    { k: 'failed', text: 'It did not start' },
  ]);
  assert.equal(lab[0].learned, 'The build stopped.');
  assert.equal(lab[0].trials, 1);
  assert.match(outcome('The check failed: step 3 {"see":"Room 1"}: never became true; page text: x'), /stuck here: see “Room 1”/);
});
test('each moment of a run moves the page forward', () => {
  const at = (ev, extra = {}) => moment(job, { kind: 'rescue', events: ev, ...extra }, 5),
    found = { k: 'phase', phase: 'found', text: 'Looking at it as it was left' },
    work = { k: 'phase', phase: 'work', text: 'Working out what it needs' };
  const fills = [
    moment(job, null, 0),
    at([found]),
    at([found, work]),
    at([found, work, { k: 'attempt', n: 1, text: '' }]),
    at([found, work, { k: 'phase', text: 'Proving it without the agent' }]),
    at([found, work, { k: 'phase', text: 'Wiping the machine and replaying' }]),
    at([found, { k: 'done', ok: true, text: 'Alive' }], { finished: true }),
  ].map((m) => m.fill);
  assert.deepEqual(
    fills,
    [...fills].sort((a, b) => a - b),
  );
  assert.equal(fills.at(-1), 1);
  assert.match(
    moment(job, { kind: 'replay', finished: true, events: [{ k: 'done', ok: false, text: 'x' }] }, 5).title,
    /did not work/,
  );
  assert.match(meaning(job), /after a reload/);
  assert.equal(step({ wait: 5 }), null);
});

test('a Python project is described as one', () => {
  const j = {
    status: 'revived',
    recipe: { python: '2.7', native: ['psycopg2'], home: true, before: '2013-08-10', services: ['mysql@5.6.51'], fixes: [] },
    story: [
      { k: 'clue', text: 'Code last changed 2013-08-07, so Python 2.7 (it is written in Python 2)' },
      { k: 'clue', text: 'psycopg2 has C parts, so it comes ready built for that Python' },
      { k: 'clue', text: 'It talks to MySQL, so MySQL 5.6.51 from the same era' },
      { k: 'clue', text: 'Packages as PyPI offered them on 2013-08-10' },
    ],
  };
  const f = facts(j),
    names = f.map(([n]) => n);
  assert.deepEqual([names[0], names[1], names[2]], ['Python 2.7', 'psycopg2', 'MySQL 5.6.51']);
  assert.match(f[0][1], /, and it is written in Python 2\.$/);
  assert.match(f[3][1], /as PyPI offered/);
  assert.equal(names.filter((n) => /MySQL|psycopg2/.test(n)).length, 2);
  assert.ok(names.includes('A front door'));
});

test('a log line that quotes an error does not hide the error itself', () => {
  assert.match(
    crashText(
      'sage":"x","stack":"TypeError: x\\n at fresh"}\nlib/a.js:40\n  throw err;\n  ^\nTypeError: Cannot read x\n    at fresh (a.js:1)',
    ),
    /^lib\/a\.js:40\n/,
  );
});

test('a Ruby project is described as one', () => {
  const j = {
    status: 'revived',
    recipe: { ruby: '1.9.3-p551', native: ['libpq-dev'], home: true, before: null, services: ['mysql@5.6.51'], fixes: [] },
    story: [
      { k: 'clue', text: 'Code last changed 2011-12-12, so Ruby 1.9.3' },
      { k: 'clue', text: 'It is a Rails 3.0.10 app' },
      { k: 'clue', text: 'Package versions come from its own Gemfile.lock' },
      { k: 'clue', text: 'mimemagic 0.3.5 was withdrawn from RubyGems, so 0.3.10 takes its place' },
    ],
  };
  const names = facts(j).map(([n]) => n);
  assert.deepEqual(names.slice(0, 2), ['Ruby 1.9.3', 'Rails 3.0.10']);
  assert.ok(names.includes('mimemagic 0.3.10'));
  assert.ok(!names.some((n) => /libpq/.test(n)));
  assert.match(
    crashText('$ bundle install\nYour Ruby version is 4.0.7, but your Gemfile specified 2.2.4\n\n$ start\n'),
    /but your Gemfile/,
  );
});

test('a PHP project is described as one', () => {
  const j = {
    status: 'revived',
    recipe: { php: '5.4', native: [], home: true, before: null, services: [], fixes: [] },
    story: [
      { k: 'clue', text: 'Code last changed 2012-10-19, so PHP 5.4 (it uses mysql_connect, which newer PHP has dropped)' },
      { k: 'clue', text: 'It is built on Laravel 3' },
      { k: 'clue', text: 'Its addresses are rewritten by Apache rules in .htaccess, so a small router follows the same rules' },
    ],
  };
  const f = facts(j);
  assert.deepEqual(
    f.slice(0, 3).map(([n]) => n),
    ['PHP 5.4', 'Laravel 3', 'A small router'],
  );
  assert.match(f[0][1], /newer PHP has dropped\.$/);
});
