// The check runner against real pages in a real browser. Skipped when Chromium is not installed.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { chromium } from 'playwright';
import { runCheck } from '../src/check.js';

const launch = process.env.CHROME_CHANNEL ? { channel: process.env.CHROME_CHANNEL } : {};
const skip =
  !process.env.CHROME_CHANNEL &&
  !fs.existsSync(chromium.executablePath()) &&
  'no Chromium: run npx playwright install chromium, or set CHROME_CHANNEL=chrome';
const opts = { launch, timeoutMs: 2500 };
let srv, base;
const notes = [];
before(async () => {
  srv = http.createServer((q, r) => {
    const page = (b) => {
      r.setHeader('content-type', 'text/html');
      r.end(`<body>${b}`);
    };
    if (q.method === 'POST') {
      let b = '';
      q.on('data', (d) => (b += d));
      q.on('end', () =>
        setTimeout(() => {
          notes.push(new URLSearchParams(b).get('n'));
          r.writeHead(302, { location: '/' });
          r.end();
        }, 300),
      );
      return;
    }
    if (q.url === '/draw')
      return page(
        '<canvas width=200 height=200></canvas><script>const c=document.querySelector("canvas"),x=c.getContext("2d");let d=0;c.onmousedown=()=>d=1;onmouseup=()=>d=0;c.onmousemove=(e)=>d&&x.fillRect(e.offsetX,e.offsetY,5,5)</script>',
      );
    if (q.url === '/spin')
      return page(
        '<canvas width=200 height=200></canvas><script>const x=document.querySelector("canvas").getContext("2d");let n=0;setInterval(()=>x.fillRect(n++,9,3,3),20)</script>',
      );
    if (q.url === '/late')
      return page(
        '<input id=t><button id=n onclick="setTimeout(()=>0);fetch(`/slow`).then(()=>t.value=`Untitled`)">New</button><button id=s onclick="o.innerText=t.value">Save</button><p id=o></p>',
      );
    if (q.url === '/twin')
      return page(
        '<input name=e type=hidden><input name=gone style="display:none"><input name=e oninput="o.innerText=value"><button id=off disabled>Go</button><p id=o></p>',
      );
    if (q.url === '/files')
      return page(
        '<input type=file onchange="const u=window.URL.createObjectURL(files[0]),i=new Image;i.onload=()=>{localStorage.f=(localStorage.f||``)+files[0].name+i.width;l.innerText=localStorage.f};i.src=u"><p id=l></p><script>l.innerText=localStorage.f||``</script>',
      );
    if (q.url === '/forms')
      return page(
        '<form id=in><input id=user_name name="user[name]"><input type=submit value="Log in"></form><form id=up><input id=user_name name="user[name]"><button>Join</button></form><a href="/about">About</a><input type=hidden name=x>',
      );
    if (q.url === '/slow') return setTimeout(() => page(''), 500);
    if (q.url === '/raw.json') {
      r.setHeader('content-type', 'application/json');
      return r.end(JSON.stringify(notes));
    }
    if (q.url === '/undressed') return page('<link rel=stylesheet href="/gone.css"><p>hi');
    if (q.url === '/broken') {
      r.statusCode = 500;
      return page('oops');
    }
    page(
      `<h1>Notes</h1><form method="post"><input name="n"><button>Add</button></form><ul>${notes.map((n) => `<li>${n}`).join('')}</ul>`,
    );
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${srv.address().port}`;
});
after(() => srv.close());
const run = (steps) => runCheck({ name: 't', steps }, base, opts);

test('a saved word seen after leaving and coming back is strong proof', { skip }, async () => {
  const r = await run([
    { open: '/' },
    { fill: 'input', text: '{{token}}' },
    { click: 'button' },
    { open: '/' },
    { see: '{{token}}' },
  ]);
  assert.equal(r.pass, true, r.error);
  assert.equal(r.grade, 'strong');
});
test('text left sitting in an input is not proof', { skip }, async () => {
  const r = await run([{ open: '/' }, { fill: 'input', text: '{{token}}' }, { see: '{{token}}' }]);
  assert.equal(r.pass, false);
  assert.ok(r.page.usable.some((u) => u.startsWith('input[name="n"]')));
});
test('an expectation that was already true is marked down', { skip }, async () => {
  const r = await run([{ open: '/' }, { click: 'h1' }, { see: 'Notes' }]);
  assert.equal(r.grade, 'opens');
  assert.ok(r.warning);
});
test('drawing on a canvas is seen, and a canvas that moves by itself proves nothing', { skip }, async () => {
  const draw = (url) => run([{ open: url }, { drag: 'canvas' }, { changed: 'canvas' }]);
  const [good, spin, still] = await Promise.all([
    draw('/draw'),
    draw('/spin'),
    run([{ open: '/' }, { drag: 'h1' }, { changed: 'ul' }]),
  ]);
  assert.equal(good.pass, true, good.error);
  assert.equal(good.grade, 'works');
  assert.equal(spin.grade, 'opens');
  assert.equal(still.pass, false);
});
test('typing waits for the page to settle, as a person would', { skip }, async () => {
  const r = await run([
    { open: '/late' },
    { click: '#n' },
    { fill: '#t', text: '{{token}}' },
    { click: '#s' },
    { see: '{{token}}' },
  ]);
  assert.equal(r.pass, true, r.error);
});
test('the picture shows the app, even when the check ends on raw data', { skip }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sw-shot-')),
    size = async (name, steps) => {
      await runCheck({ name, steps }, base, { ...opts, shot: path.join(dir, name + '.png') });
      return fs.readFileSync(path.join(dir, name + '.png'));
    };
  const [app, both, raw] = await Promise.all([
    size('app', [{ open: '/draw' }, { see: '' }]),
    size('both', [{ open: '/draw' }, { open: '/raw.json' }, { see: '[' }]),
    size('raw', [{ open: '/raw.json' }, { see: '[' }]),
  ]);
  assert.ok(both.equals(app));
  assert.ok(!both.equals(raw));
});
test('a stylesheet that is really the home page is noticed', { skip }, async () => {
  assert.deepEqual((await run([{ open: '/undressed' }, { see: 'hi' }])).bare, ['/gone.css']);
  assert.deepEqual((await run([{ open: '/' }, { see: 'Notes' }])).bare, []);
});
test('page expressions may use return', { skip }, async () => {
  assert.equal((await run([{ open: '/' }, { js: 'const a = 1; return a === 1' }])).pass, true);
});
test('an error page fails', { skip }, async () => {
  assert.match((await run([{ open: '/broken' }, { see: 'oops' }])).error, /HTTP 500/);
});
test('a hidden twin of a field is skipped, and a miss says why', { skip }, async () => {
  const ok = await run([{ open: '/twin' }, { fill: '[name=e]', text: 'hello' }, { see: 'hello' }]);
  assert.equal(ok.pass, true, ok.error);
  assert.match((await run([{ open: '/twin' }, { click: '[name=gone]' }, { see: 'x' }])).error, /1 match on \/twin, but hidden/);
  assert.match((await run([{ open: '/twin' }, { click: '#off' }, { see: 'x' }])).error, /disabled/);
  assert.match((await run([{ open: '/twin' }, { click: '#nope' }, { see: 'x' }])).error, /nothing on \/twin matches/);
});
test('a picture can be sent, and is a real picture', { skip }, async () => {
  const r = await run([
    { open: '/files' },
    { upload: 'input[type=file]' },
    { see: '{{token}}.png8' },
    { reload: true },
    { see: '{{token}}' },
  ]);
  assert.equal(r.pass, true, r.error);
  assert.equal(r.grade, 'strong');
});
test('a wrong selector is answered with the ones the page has', { skip }, async () => {
  const r = await run([{ open: '/forms' }, { click: '#nope' }, { see: 'x' }]);
  assert.equal(r.pass, false);
  for (const x of [
    'nothing on /forms matches that selector. It has: ',
    '#in input[name="user[name]"]',
    '#up input[name="user[name]"]',
    'input[value="Log in"]',
    'button:has-text("Join")',
    'a[href="/about"]',
  ])
    assert.ok(r.error.includes(x), x + ' in ' + r.error);
  assert.doesNotMatch(r.error, /name="x"/);
});
test('a page that opens is told from an error dressed up as one', async () => {
  const { OPENS } = await import('../src/pipeline.js');
  const bodies = {
    '/ok': '<h1>Welcome to the calculator</h1>',
    '/draw': '<canvas></canvas>',
    '/none': 'Cannot GET /',
    '/php': 'Fatal error: Uncaught Error: Call to undefined function mysql_connect()',
    '/blank': '<div id="root"></div>',
  };
  const s = http.createServer((q, r) => r.setHeader('content-type', 'text/html').end(bodies[q.url] || ''));
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  const at = (p) =>
    runCheck({ ...OPENS, steps: [{ open: p }, OPENS.steps[1]] }, `http://127.0.0.1:${s.address().port}`, {
      ...opts,
      timeoutMs: 1500,
    });
  try {
    const r = await Promise.all(Object.keys(bodies).map(at));
    assert.deepEqual(
      r.map((x) => x.pass),
      [true, true, false, false, false],
    );
    assert.ok(r.every((x) => x.grade === 'opens'));
  } finally {
    s.close();
  }
});
