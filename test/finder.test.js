// Finding one person's old projects: the rules on their own, then the whole way through the page.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';
import { judge, findProjects } from '../src/finder.js';

const look = (files, lang) => judge(Object.keys(files), async (f) => files[f] ?? '', lang),
  pkg = (o) => ({ 'package.json': JSON.stringify(o) });
test('a web project is told from a library, a phone app and a plain page', async () => {
  assert.deepEqual(await look(pkg({ dependencies: { express: '3.1.0', mongoose: '~3.8' } })), {
    kind: 'Node',
    stack: ['Express', 'MongoDB'],
    signs: ["its MongoDB driver can't talk to today's MongoDB", 'it was written for Express 3'],
  });
  assert.deepEqual((await look(pkg({ dependencies: { react: '^18.2.0', 'react-scripts': '5.0.1' } }))).signs, []);
  assert.equal((await look(pkg({ devDependencies: { express: 'latest' } }))).signs.length, 0);
  for (const o of [
    { dependencies: { lodash: '4' } },
    { dependencies: { react: '16', 'react-native': '0.6' } },
    { bin: 'x.js', scripts: { start: 'node x' } },
    { devDependencies: { hardhat: '2', express: '4' } },
  ])
    assert.equal(await look(pkg(o)), null);
  assert.equal(await look({ 'index.html': '' }, 'HTML'), null);
  assert.equal((await look({ 'package.json': '{broken', 'index.php': '' })).kind, 'PHP');
  assert.equal((await look({ client: '', server: '' }, 'JavaScript')).kind, 'Node');
  assert.deepEqual(await look({ 'manage.py': '', 'requirements.txt': 'cherrypy\nDjango==1.5' }), {
    kind: 'Python',
    stack: ['Django 1'],
    signs: ["its Django is too old for today's Python"],
  });
  assert.deepEqual((await look({ 'app.py': '', 'requirements.txt': 'CherryPy==3\nflask' })).stack, ['Flask']);
  assert.equal(await look({ 'requirements.txt': 'numpy' }), null);
  assert.deepEqual(await look({ Gemfile: "gem 'rails', '~> 4.0.13'" }), {
    kind: 'Ruby',
    stack: ['Rails 4'],
    signs: ["its Rails is too old for today's Ruby"],
  });
  assert.equal(await look({ Gemfile: "gem 'jekyll'" }), null);
  assert.deepEqual((await look({ artisan: '', 'composer.json': '{"require":{"laravel/framework":"5.1.*"}}' })).stack, [
    'Laravel 5',
  ]);
});

// A GitHub with one busy person on it. Repos beyond the first are named for why they should be left out.
const old = '2016-05-01T00:00:00Z',
  repo = (name, o = {}) => ({
    full_name: `mara/${name}`,
    fork: false,
    private: false,
    size: 50,
    language: 'JavaScript',
    stargazers_count: 0,
    pushed_at: old,
    created_at: old,
    description: '',
    ...o,
  });
const REPOS = [
  repo('chat', { stargazers_count: 9, description: 'Talk to <b>friends</b>' }),
  repo('shop', { language: 'Ruby' }),
  repo('notes'),
  repo('forked', { fork: true }),
  repo('hidden', { private: true }),
  repo('new', { pushed_at: new Date().toISOString() }),
  repo('huge', { size: 900_000 }),
  repo('kernel', { language: 'C' }),
  ...Array.from({ length: 20 }, (_, n) => repo(`page${n}`, { language: 'HTML', stargazers_count: 50 })),
];
const FILES = {
  chat: pkg({ dependencies: { express: '3', 'socket.io': '0.9' } }),
  shop: { Gemfile: "gem 'rails', '3.2'" },
  notes: pkg({ dependencies: { express: '4' } }),
  forked: pkg({ dependencies: { express: '3' } }),
  hidden: pkg({ dependencies: { express: '3' } }),
  new: pkg({ dependencies: { express: '3' } }),
};
const reply = (url, raw) => {
  const p = new URL(url, 'http://x').pathname,
    m = /^\/repos\/mara\/([^/]+)\/contents\/?(.*)$/.exec(p);
  if (p === '/users/mara') return [200, { login: 'Mara', name: 'Mara Lind' }];
  if (p === '/users/mara/repos') return [200, REPOS];
  if (p === '/users/empty') return [200, { login: 'empty', name: null }];
  if (p === '/users/empty/repos') return [200, []];
  const r = /^\/repos\/(mara\/[^/]+)(\/commits)?$/.exec(p);
  if (r)
    return [
      200,
      r[2]
        ? [{ sha: 'abc', commit: { committer: { date: old } } }]
        : { full_name: r[1], default_branch: 'master', size: 5, created_at: old },
    ];
  if (m) {
    const f = FILES[m[1]] || { 'index.html': '' };
    return m[2] ? [f[m[2]] ? 200 : 404, raw ? f[m[2]] : null] : [200, Object.keys(f).map((name) => ({ name }))];
  }
  return [404, {}];
};
test("only the person's own old web projects are listed, code before plain pages", async () => {
  const asked = [],
    fetchImpl = async (u, o) => {
      asked.push(u);
      const [status, b] = reply(u, /raw/.test(o.headers.accept));
      return { ok: status < 300, status, json: async () => b, text: async () => b };
    };
  const r = await findProjects('mara', { fetchImpl });
  assert.deepEqual(
    [r.login, r.name, r.projects.map((p) => p.full)],
    ['Mara', 'Mara Lind', ['mara/chat', 'mara/shop', 'mara/notes']],
  );
  assert.ok(!asked.some((u) => /hidden|forked|kernel|huge/.test(u)));
  await assert.rejects(findProjects('nobody', { fetchImpl }), /nobody called nobody/);
});

let browser;
try {
  browser = await chromium.launch(process.env.CHROME_CHANNEL ? { channel: process.env.CHROME_CHANNEL } : {});
} catch {
  /* no browser here */
}
test('type a name, see your projects, revive one, and be remembered', { skip: !browser && 'Chromium is missing' }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sw-find-')),
    jobs = path.join(dir, 'jobs');
  fs.mkdirSync(jobs);
  let searches = 0;
  fs.writeFileSync(
    path.join(jobs, 'aaaaaaaaaa.json'),
    JSON.stringify({
      id: 'aaaaaaaaaa',
      at: '2026-12-01T00:00:00Z',
      codeDate: '2016-05-01',
      repo: { full: 'mara/shop' },
      status: 'revived',
      doneAt: Date.now() - 1000,
      proof: { seconds: 9, grade: 'strong', at: '2026-12-01', changed: [], patch: '' },
      control: {},
      check: { name: 'Buy', steps: [] },
      story: [],
      recipe: { ruby: '2.3', fixes: [], services: [], packages: {} },
    }),
  );
  const gh = http.createServer((q, s) => {
    if (q.url === '/users/mara') searches++;
    const raw = /raw/.test(q.headers.accept),
      [c, b] = reply(q.url, raw);
    s.writeHead(c).end(raw ? b || '' : JSON.stringify(b));
  });
  await new Promise((ok) => gh.listen(0, '127.0.0.1', ok));
  const port = 45161,
    at = `http://127.0.0.1:${port}`,
    c = spawn('node', ['src/server.js'], {
      cwd: new URL('..', import.meta.url).pathname,
      stdio: 'ignore',
      env: {
        ...process.env,
        PORT: port,
        DATA_DIR: dir,
        GITHUB_GATEWAY: `http://127.0.0.1:${gh.address().port}`,
        LAB_SPRITE: 'no-such-lab',
      },
    });
  const snap = async (p, n) => {
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${n}.png`, fullPage: true });
  };
  try {
    for (let n = 0; n < 100 && !(await fetch(at).catch(() => 0)); n++) await new Promise((ok) => setTimeout(ok, 50));
    const page = await browser.newPage(process.env.PHONE ? { viewport: { width: 390, height: 844 } } : {}),
      wrong = [];
    page.on('pageerror', (e) => wrong.push(e.message));
    await page.goto(at);
    assert.equal(await page.isVisible('.tick'), false);
    await page.fill('#ask', 'owner/thing');
    assert.equal(await page.textContent('.ask .btn'), 'Revive it');
    await page.fill('#ask', 'github.com/mara');
    assert.equal(await page.textContent('.ask .btn'), 'Find my projects');
    await page.click('text=Find my projects');
    await page.waitForSelector('text=Hi Mara. You left three projects behind');
    assert.match(page.url(), /#@mara$/);
    assert.equal(await page.textContent('.pick h2'), 'chat');
    assert.equal(await page.locator('.pick b').count(), 0);
    await snap(page, 'person');
    assert.equal(await page.getAttribute('.mine a.btn', 'href'), '#aaaaaaaaaa');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    let sent;
    await page.route('**/api/jobs', (r) => {
      sent = r.request().postDataJSON();
      return r.fulfill({ status: 429, json: { error: 'The queue is full.' } });
    });
    await page.click('.pick .btn');
    await page.waitForSelector('text=The queue is full.');
    assert.equal(sent.repo, 'mara/chat');
    assert.equal(await page.textContent('.pick .btn'), 'Revive it');
    await page.goto('about:blank');
    await page.goto(at);
    await page.click('text=Yours');
    await page.waitForSelector('text=Hi Mara');
    assert.equal(searches, 1);
    // The list is handed over, and the morning report is there on the next visit.
    await page.evaluate(() => localStorage.setItem('me', JSON.stringify({ login: 'Mara', name: 'Mara Lind', seen: 1 })));
    await page.goto('about:blank');
    await page.goto(`${at}/#@mara`);
    await page.waitForSelector('text=While you were away');
    assert.match(await page.textContent('.news'), /shop is alive\. It rebuilds in 9 seconds/);
    await page.click('text=Bring them all back while I sleep');
    await page.waitForSelector('text=Your agent is working through the list');
    await snap(page, 'night');
    const now = await (await fetch(`${at}/api/state`)).json();
    assert.deepEqual(
      now.jobs
        .filter((j) => j.night)
        .map((j) => j.repo.full)
        .sort(),
      ['mara/chat', 'mara/notes'],
    );
    await page.click('text=Forget my name');
    await page.waitForSelector('#ask');
    assert.equal(await page.locator('text=Yours').count(), 0);
    await page.fill('#ask', 'empty');
    await page.click('text=Find my projects');
    await page.waitForSelector('text=Nothing here needs saving');
    await snap(page, 'empty');
    await page.goto(`${at}/#@nobody`);
    await page.waitForSelector('text=nobody called nobody');
    await page.click('text=Try another name');
    await page.waitForSelector('#ask');
    assert.deepEqual(wrong, []);
  } finally {
    await browser.close();
    c.kill();
    gh.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
