// The whole pull request path: the real server and page in a browser, with a small stand-in for GitHub.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { fakeGithub } from './fake-github.js';

const base = (id, full, pr) => ({
  id,
  at: '2026-12-30T00:00:00Z',
  status: 'revived',
  codeDate: '2012-05-01',
  attempts: 1,
  script: '#!/bin/bash\necho hi\n',
  story: [],
  ...(pr && { pr }),
  repo: { full, sha: 'tested', branch: 'master' },
  check: { name: 'Post a message', steps: [] },
  proof: { seconds: 9, grade: 'strong', at: '2026-12-30T00:00:00Z', changed: [], patch: '' },
  control: { why: 'crash' },
  recipe: {
    node: '0.10.48',
    before: '2012-05-01',
    fixes: [{ why: 'npm no longer has it' }],
    services: [],
    packages: {},
    start: 'node server.js',
  },
});
const executable = process.env.CHROME_CHANNEL ? { channel: process.env.CHROME_CHANNEL } : {};
let browser;
try {
  browser = await chromium.launch(executable);
} catch {
  /* no browser here */
}

test(
  'a click opens one pull request, an archived project gets a fork, and a restart finishes the job',
  { skip: !browser && 'Chromium is missing' },
  async () => {
    const dir = process.env.PR_DATA || fs.mkdtempSync(path.join(os.tmpdir(), 'sw-pr-')),
      real = !!process.env.PR_DATA,
      jobs = path.join(dir, 'jobs');
    fs.mkdirSync(jobs, { recursive: true });
    if (!real)
      for (const j of [
        base('aaaaaaaaaa', 'owner/open'),
        base('bbbbbbbbbb', 'owner/shut'),
        base('cccccccccc', 'owner/cut', { state: 'working', step: 'Making a fork', at: Date.now() }),
      ])
        fs.writeFileSync(path.join(jobs, `${j.id}.json`), JSON.stringify(j));
    const all = fs.readdirSync(jobs).map((f) => JSON.parse(fs.readFileSync(path.join(jobs, f), 'utf8'))),
      by = (re) => all.find((j) => re.test(j.repo.full));
    const hub = fakeGithub({
        slowFork: 1,
        repos: Object.fromEntries(
          all.map((j) => [
            j.repo.full,
            {
              default_branch: j.repo.branch,
              commits: [j.repo.sha],
              refs: { [j.repo.branch]: j.repo.sha },
              archived: /shut|BrowserQuest/.test(j.repo.full),
            },
          ]),
        ),
      }),
      gh = await hub.listen();
    Object.assign(process.env, {
      DATA_DIR: dir,
      GITHUB_GATEWAY: gh.url,
      ACCESS_CODE: 'open sesame',
      PAGE_URL: 'https://page.example',
    });
    const { server, agreed } = await import('../src/server.js');
    await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
    const at = `http://127.0.0.1:${server.address().port}`,
      page = await browser.newPage(process.env.PR_PHONE ? { viewport: { width: 390, height: 844 } } : {}),
      wrong = [];
    page.on('pageerror', (e) => wrong.push(e.message));
    const snap = async (n) => {
      if (process.env.PR_SHOTS) await page.screenshot({ path: `${process.env.PR_SHOTS}/${n}.png` });
    };
    try {
      const open = by(/open|nodecellar/),
        shut = by(/shut|BrowserQuest/);
      await page.goto(`${at}/#${open.id}`);
      await page.click('text=Open a pull request');
      await snap('form');
      await page.fill('#pr-code', 'wrong');
      await page.click('text=Send it');
      await page.waitForSelector('text=needs the access code');
      assert.equal(hub.db.pulls.filter((p) => p.base === open.repo.full).length, 0);
      await page.fill('#pr-code', 'open sesame');
      await page.click('text=Send it');
      await page.waitForSelector('text=Making a fork');
      await snap('working');
      await page.waitForSelector('a:text("See the pull request")', { timeout: 15_000 });
      await snap('done');
      const sent = hub.db.pulls.filter((p) => p.base === open.repo.full);
      assert.equal(sent.length, 1);
      assert.match(sent[0].body, new RegExp(`https://page.example/#${open.id}`));
      if (process.env.PR_SHOTS) fs.writeFileSync(`${process.env.PR_SHOTS}/body.md`, sent[0].body);
      await page.reload();
      assert.equal(await page.getAttribute('a:text("See the pull request")', 'href'), sent[0].html_url);
      await page.goto('about:blank');
      await page.goto(`${at}/#${shut.id}`);
      await page.click('text=Open a pull request');
      await page.fill('#pr-code', 'open sesame');
      await page.click('text=Send it');
      await page.waitForSelector('text=This project is archived', { timeout: 15_000 });
      await snap('archived');
      assert.match(
        await page.getAttribute('a:text("See the fork")', 'href'),
        /^https:\/\/github\.com\/helper\/.+\/tree\/second-wind-recover$/,
      );
      assert.equal(hub.db.pulls.filter((p) => p.base === shut.repo.full).length, 0);
      if (!real) assert.equal((await (await fetch(`${at}/api/jobs/cccccccccc`)).json()).pr.kind, 'pull');
      // Ticking the box at the start lets the agent send it, once the rescue is proven and not before.
      const fresh = (id, over) => ({
        ...base(id, by(/open|nodecellar/).repo.full),
        repo: { full: 'owner/auto', sha: 'tested', branch: 'master' },
        sendPr: true,
        ...over,
      });
      hub.db.repos['owner/auto'] = {
        default_branch: 'master',
        commits: ['tested'],
        refs: { master: 'tested' },
        files: {},
        allow_forking: true,
      };
      for (const [over, sends] of [
        [{ sendPr: undefined }, false],
        [{ status: 'beyond' }, false],
        [{ proof: { seconds: 9, grade: 'opens' } }, false],
        [{}, true],
      ])
        assert.equal(agreed(fresh('dddddddddd', over)), sends);
      for (let n = 0; n < 60 && !hub.db.pulls.some((p) => p.base === 'owner/auto'); n++)
        await new Promise((ok) => setTimeout(ok, 200));
      assert.equal(hub.db.pulls.filter((p) => p.base === 'owner/auto').length, 1);
      await page.goto('about:blank');
      await page.goto(at);
      assert.equal(await page.isChecked('.tick input'), false);
      await snap('home');
      let asked;
      await page.route('**/api/jobs', (r) => {
        asked = r.request().postDataJSON();
        return r.fulfill({ status: 400, json: { error: 'stop here' } });
      });
      await page.fill('#ask', 'owner/auto');
      await page.check('.tick input');
      await page.click('text=Revive it');
      if (await page.isVisible('text=Start the rescue')) {
        await snap('code');
        await page.fill('#ask', 'open sesame');
        await page.click('text=Start the rescue');
      }
      await page.waitForSelector('text=stop here');
      assert.equal(asked.pr, true);
      // Without the box, one click is enough.
      await page.reload();
      await page.fill('#ask', 'owner/auto');
      await page.click('text=Revive it');
      await page.waitForSelector('text=stop here');
      assert.deepEqual([asked.pr, asked.code], [false, '']);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      assert.deepEqual(wrong, []);
    } finally {
      await browser.close();
      server.closeAllConnections();
      server.close();
      gh.close();
      if (!real) fs.rmSync(dir, { recursive: true, force: true });
    }
  },
);
