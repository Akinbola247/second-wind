import test from 'node:test';
import assert from 'node:assert/strict';
import { openPr, prBody } from '../src/github.js';
import { config } from '../src/config.js';
import { fakeGithub } from './fake-github.js';

config.githubGateway = 'http://gw';
const job = (over = {}) => ({ id: 'ab', repo: { full: 'owner/old', branch: 'master', sha: 'tested' }, check: { name: 'Post a message' }, proof: { grade: 'strong', seconds: 9 }, recipe: { fixes: [{ why: 'npm no longer has it' }] }, ...over });
const go = (hub, j = job(), script = 'echo hi') => openPr(j, script, { fetchImpl: hub.fetchImpl, pause: 1 });
const script = (hub, repo, file = 'recover.sh') => Buffer.from(hub.db.repos[repo].files[`second-wind-recover:${file}`] || '', 'base64').toString();

test('your own repo gets a branch and a pull request, with no fork', async () => {
  const hub = fakeGithub({ repos: { 'owner/old': { push: true } } });
  assert.deepEqual(await go(hub), { kind: 'pull', url: 'https://github.com/owner/old/pull/1' });
  assert.deepEqual(hub.writes(), ['POST /repos/owner/old/git/refs', 'PUT /repos/owner/old/contents/recover.sh', 'POST /repos/owner/old/pulls']);
});
