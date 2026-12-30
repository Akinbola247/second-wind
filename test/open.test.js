// Who may start a rescue, and how many: the real server over HTTP, with a small stand-in for GitHub and no lab.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fakeGithub } from './fake-github.js';

test('anyone can start a rescue, within limits, and only the code sends pull requests', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sw-open-')),
    jobs = path.join(dir, 'jobs');
  fs.mkdirSync(jobs);
  const put = (id, full, over) =>
    fs.writeFileSync(
      path.join(jobs, `${id}.json`),
      JSON.stringify({
        id,
        at: '2026-12-01T00:00:00Z',
        repo: { full, sha: 'x', branch: 'master' },
        status: 'revived',
        proof: { seconds: 9, grade: 'strong' },
        control: {},
        check: {},
        recipe: {},
        ...over,
      }),
    );
  put('aaaaaaaaaa', 'owner/Back');
  put('bbbbbbbbbb', 'owner/failed', { status: 'beyond' });
  const names = ['one', 'two', 'three', 'four', 'failed'],
    old = Object.fromEntries(names.map((n) => [`owner/${n}`, {}]));
  const hub = fakeGithub({
      repos: {
        ...old,
        'owner/old-name': { now: 'owner/Back' },
        'owner/new': { born: new Date(Date.now() - 86_400_000).toISOString() },
        'owner/secret': { private: true },
      },
    }),
    gh = await hub.listen();
  // A process of its own, so it can be stopped while its first rescue is still waiting for a lab that isn't there.
  const port = 45151,
    c = spawn('node', ['src/server.js'], {
      cwd: new URL('..', import.meta.url).pathname,
      stdio: 'ignore',
      env: {
        ...process.env,
        PORT: port,
        DATA_DIR: dir,
        GITHUB_GATEWAY: gh.url,
        ACCESS_CODE: 'open sesame',
        LAB_SPRITE: 'no-such-lab',
        OPEN_RESCUES_A_DAY: '3',
        RESCUES_EACH_A_DAY: '2',
      },
    });
  const at = `http://127.0.0.1:${port}`,
    file = (id) => JSON.parse(fs.readFileSync(path.join(jobs, `${id}.json`), 'utf8'));
  const ask = async (repo, more = {}, ip = '1.1.1.1') => {
    const r = await fetch(`${at}/api/jobs`, {
      method: 'POST',
      headers: { 'fly-client-ip': ip },
      body: JSON.stringify({ repo, ...more }),
    });
    return { status: r.status, ...(await r.json()) };
  };
  for (let n = 0; n < 100 && !(await fetch(at).catch(() => 0)); n++) await new Promise((ok) => setTimeout(ok, 50));
  try {
    assert.deepEqual(await ask('https://github.com/OWNER/back'), { status: 200, id: 'aaaaaaaaaa', known: true });
    assert.equal(hub.db.calls.length, 0);
    assert.deepEqual(await ask('owner/old-name'), { status: 200, id: 'aaaaaaaaaa', known: true });
    assert.match((await ask('owner/new')).error, /less than six months/);
    assert.equal((await ask('owner/secret')).error, (await ask('owner/nothing')).error);
    assert.deepEqual(
      [(await ask('owner/one', { pr: true })).status, (await ask('owner/one', { code: 'guess' })).status],
      [403, 403],
    );
    const first = await ask('owner/one');
    assert.equal(first.status, 202);
    assert.equal(file(first.id).guest, true);
    assert.equal(file(first.id).sendPr, undefined);
    assert.deepEqual(await ask('owner/one', {}, '2.2.2.2'), { status: 200, id: first.id, known: true });
    assert.equal((await ask('owner/failed')).status, 202); // one that failed before may be tried again
    assert.match((await ask('owner/two')).error, /You have started 2 rescues/);
    assert.equal((await ask('owner/two', {}, '2.2.2.2')).status, 202);
    assert.match((await ask('owner/three', {}, '3.3.3.3')).error, /open rescues are taken/);
    const mine = await ask('owner/new', { code: 'open sesame', pr: true }, '3.3.3.3');
    assert.equal(mine.status, 202);
    assert.equal(file(mine.id).sendPr, true);
    assert.equal(file(mine.id).guest, undefined);
  } finally {
    c.kill();
    gh.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
