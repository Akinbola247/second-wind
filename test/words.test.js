import test from 'node:test';
import assert from 'node:assert/strict';
import { short, headline, copies, crashText, facts, edits, tries, moment, outcome, closest, meaning, step } from '../public/words.js';

const job = { id: 'a'.repeat(10), status: 'revived', repo: { full: 'x/nodecellar' }, codeDate: '2012-10-10', check: { name: 'Add a wine', steps: [{ open: '/' }, { fill: '#n', text: '{{token}}' }, { wait: 500 }, { reload: true }, { see: '{{token}}' }] }, proof: { seconds: 14, grade: 'strong', changed: [] },
  recipe: { node: '0.10.48', before: '2012-11-15', dropDev: true, add: ['bson@0.2'], services: ['mongodb@2.6.12'], fixes: [{ why: 'A page asks for A.js, but the file is called a.js' }] },
  story: [{ t: 1, k: 'clue', text: 'Code last changed 2012-10-10, so Node 0.10.48 (the project asks for 0.8.4)' }, { t: 1, k: 'clue', text: 'It talks to MongoDB, so MongoDB 2.6.12 from the same era' }, { t: 1, k: 'clue', text: 'Packages as npm offered them on 2012-10-13' }] };

test('long names are cut to the part that says what it is', () => {
  assert.equal(short('a/nodecellar'), 'nodecellar');
  assert.equal(short('a/Node.js--Socket.io-and-Express-based-Multiplayer-Bingo-Game'), 'Multiplayer-Bingo-Game');
  assert.equal(short('a/Chat-Tutorial-with-Node.js--Socket.io-and-Express'), 'Chat-Tutorial');
  assert.equal(short('a/node-express-socket.io-with-express'), 'node-express-socket.io-with-express');
});
test('the headline counts honestly', () => {
  assert.equal(headline(10, 9), 'Nine of the ten projects we tried came back');
  assert.equal(headline(3, 3), 'All three projects we tried came back'); assert.equal(headline(2, 0), 'None of the two projects we tried came back');
});
test('both copies are told step by step, stopping where the untouched one failed', () => {
  const c = copies({ ...job, control: { why: 'the server crashed 1 time(s) while the page was being used; step 5 {"see":"windnvd2a2"}: never became true; page text: x' } });
  assert.deepEqual(c.left.map((x) => x.ok), [true, true, true, false, false]); assert.match(c.left.at(-1).text, /See that word: it never happened/);
  assert.equal(c.right.length, 6); assert.ok(c.right.every((x) => x.ok));
  assert.match(copies({ ...job, control: { why: 'It never answered a request' } }).left[0].text, /never showed a page/);
  assert.match(copies({ ...job, control: { why: 'step 1 {"open":"/"}: HTTP 500' } }).left[0].text, /Open the page: only an error came back \(HTTP 500\)/);
});
test('what it needed follows the final recipe, not the first guess', () => {
  const f = Object.fromEntries(facts(job));
  assert.match(f['Node 0.10.48'], /10 October 2012/); assert.match(f['Packages from 15 November 2012'], /13 October 2012, did not work/);
  assert.ok(f['bson@0.2']); assert.match(f['One repair'], /a\.js\.$/); assert.equal(facts(job).filter(([t]) => /MongoDB/.test(t)).length, 1);
});
test('edits separate added files from changed ones', () => {
  assert.equal(edits({ changed: [] }), 'None of its own files were changed.');
  assert.equal(edits({ changed: ['?? a.css'] }), 'One file was added. None of its own were changed.');
  assert.equal(edits({ changed: ['M v.jade', '?? a.css', '?? b.css'] }), 'One file was changed and two added.');
});
test('the crash shown is the crash, without the restart after it', () => {
  const t = crashText('ok\nx/fresh.js:29\n  var a = b.c;\n          ^\n\nTypeError: no\n    at y (/home/sprite/found/app/z.js:1)\n\nNode.js v26.10.0\n=== start 3\nlistening');
  assert.match(t, /^x\/fresh\.js:29/); assert.match(t, /at y \(z\.js:1\)/); assert.match(t, /v26\.10\.0$/);
});
