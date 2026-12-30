import test from 'node:test';
import assert from 'node:assert/strict';
import { openPr, prBody } from '../src/github.js';
import { config } from '../src/config.js';
import { fakeGithub } from './fake-github.js';

config.githubGateway = 'http://gw';
const job = (over = {}) => ({
  id: 'ab',
  repo: { full: 'owner/old', branch: 'master', sha: 'tested' },
  check: { name: 'Post a message' },
  proof: { grade: 'strong', seconds: 9 },
  recipe: { fixes: [{ why: 'npm no longer has it' }] },
  ...over,
});
const go = (hub, j = job(), script = 'echo hi') => openPr(j, script, { fetchImpl: hub.fetchImpl, pause: 1 });
const script = (hub, repo, file = 'recover.sh') =>
  Buffer.from(hub.db.repos[repo].files[`second-wind-recover:${file}`] || '', 'base64').toString();

test('your own repo gets a branch and a pull request, with no fork', async () => {
  const hub = fakeGithub({ repos: { 'owner/old': { push: true } } });
  assert.deepEqual(await go(hub), { kind: 'pull', url: 'https://github.com/owner/old/pull/1' });
  assert.deepEqual(hub.writes(), [
    'POST /repos/owner/old/git/refs',
    'PUT /repos/owner/old/contents/recover.sh',
    'POST /repos/owner/old/pulls',
  ]);
});
test("a stranger's repo is forked, and nothing is written to theirs but the pull request", async () => {
  const hub = fakeGithub({ slowFork: 4, repos: { 'owner/old': {} } }),
    steps = [];
  const r = await openPr(job(), 'echo hi', { fetchImpl: hub.fetchImpl, pause: 1, say: (s) => steps.push(s) });
  assert.equal(r.url, 'https://github.com/owner/old/pull/1');
  assert.equal(script(hub, 'helper/old'), 'echo hi');
  assert.deepEqual([hub.db.pulls[0].label, hub.db.pulls[0].into], ['helper:second-wind-recover', 'master']);
  assert.deepEqual(
    hub.writes().filter((c) => c.includes('/owner/')),
    ['POST /repos/owner/old/forks', 'POST /repos/owner/old/pulls'],
  );
  assert.deepEqual(steps, [
    'Reading the project',
    'Making a fork',
    'Adding recover.sh to a new branch',
    'Opening the pull request',
  ]);
});
test('a fork under another name, or one too old to have the tested commit, still works', async () => {
  const hub = fakeGithub({
    repos: {
      'owner/old': { commits: ['first', 'tested'] },
      'helper/old': {},
      'helper/kept': { parent: 'owner/old', commits: ['first'], refs: { master: 'first' } },
    },
  });
  assert.equal((await go(hub)).kind, 'pull');
  assert.equal(script(hub, 'helper/kept'), 'echo hi');
  assert.equal(hub.db.repos['helper/kept'].refs['second-wind-recover'], 'tested');
  assert.equal(script(hub, 'helper/old'), '');
});
test('an archived or closed project keeps the script in the fork and is never sent a pull request', async () => {
  for (const [repo, why] of [
    [{ archived: true }, 'archived'],
    [{ pulls: false }, 'closed'],
    [{ policy: 'collaborators_only' }, 'closed'],
    [{ refuse: 'blocked' }, 'refused'],
  ]) {
    const hub = fakeGithub({ repos: { 'owner/old': repo } }),
      r = await go(hub);
    assert.deepEqual([r.kind, r.url, r.why], ['fork', 'https://github.com/helper/old/tree/second-wind-recover', why]);
    assert.equal(script(hub, 'helper/old'), 'echo hi');
    assert.equal(hub.db.pulls.length, 0);
    assert.equal(hub.db.calls.includes('POST /repos/owner/old/pulls'), why === 'refused');
  }
});
test('running it again never makes a second one, even after the owner closed it', async () => {
  const hub = fakeGithub({ repos: { 'owner/old': {} } }),
    a = await go(hub);
  hub.db.pulls[0].state = 'closed';
  const n = hub.writes().length,
    b = await go(hub, job({ id: 'cd' }), 'other');
  assert.deepEqual([b.url, b.again, hub.db.pulls.length], [a.url, true, 1]);
  assert.deepEqual(hub.writes().slice(n), ['POST /repos/owner/old/forks']); // answers with the fork that exists
});
test('a run cut short picks up where it stopped, and a lost answer is looked up', async () => {
  const hub = fakeGithub({
    repos: {
      'owner/old': {},
      'helper/old': {
        parent: 'owner/old',
        refs: { master: 'tested', 'second-wind-recover': 'tested' },
        files: { 'second-wind-recover:recover.sh': Buffer.from('half').toString('base64') },
      },
    },
  });
  hub.db.loseNextPull = true;
  assert.deepEqual(
    [(await go(hub)).url, hub.db.pulls.length, script(hub, 'helper/old')],
    ['https://github.com/owner/old/pull/1', 1, 'echo hi'],
  );
});
test('a recover.sh that belongs to the project is left alone', async () => {
  const hub = fakeGithub({ repos: { 'owner/old': { files: { 'tested:recover.sh': 'dGhlaXJz' } } } });
  await go(hub);
  assert.equal(script(hub, 'helper/old', 'second-wind-recover.sh'), 'echo hi');
  assert.equal(script(hub, 'helper/old'), '');
  assert.match(hub.db.pulls[0].body, /`second-wind-recover\.sh`/);
});
test('forking turned off, and your own archived repo, say what is wrong', async () => {
  await assert.rejects(go(fakeGithub({ repos: { 'owner/old': { allow_forking: false } } })), /turned forking off/);
  const own = fakeGithub({ me: 'owner', repos: { 'owner/old': { archived: true, parent: 'owner/old' } } });
  await assert.rejects(go(own), /Unarchive it/);
});
test('the description cannot ping people, close issues, link out or break out of the diff', () => {
  const b = prBody(
    job({
      check: { name: 'Say hi to @torvalds' },
      recipe: { fixes: [{ why: 'fixes #12\n# Big [click](https://evil.example/x) <img src=x> for @babel/core' }] },
      proof: { seconds: 9, patch: '+a\n```\n@someone' },
    }),
  );
  assert.doesNotMatch(b, /@torvalds|#12|https:\/\/evil|<img|\[click|\n# Big|for @babel/);
  assert.match(
    prBody(job({ recipe: { php: '5.6', node: '6.17.1', services: ['mysql@5.6.51'], fixes: [] } })),
    /- PHP 5\.6\n- Node 6\.17\.1\n- MySQL 5\.6\.51\n/,
  );
  assert.match(b, /````diff\n\+a\n```\n@someone\n````/);
});
