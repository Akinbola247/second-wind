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
