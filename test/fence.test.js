// What a hostile page in the test browser can reach, and that ordinary apps still work through the filter.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { chromium } from 'playwright';
import { runCheck } from '../src/check.js';
import { isInside } from '../src/fence.js';

const launch = process.env.CHROME_CHANNEL ? { channel: process.env.CHROME_CHANNEL } : {};
const skip = !process.env.CHROME_CHANNEL && !fs.existsSync(chromium.executablePath()) && 'no Chromium';
let app, secret, base, away;
const hits = [];
const up = (h) =>
  new Promise((ok) => {
    const s = http.createServer(h).listen(0, '127.0.0.1', () => ok(s));
  });
before(async () => {
  secret = await up((q, r) => {
    hits.push(`${q.method} ${q.url} ${q.headers.host}`);
    r.end('secret');
  });
  secret.on('upgrade', (q, s) => {
    hits.push('upgrade');
    s.destroy();
  });
  away = secret.address().port;
  app = await up((q, r) => {
    if (q.url === '/go') return r.writeHead(302, { location: `http://127.0.0.1:${away}/redirected` }).end();
    if (q.url === '/cookies')
      return r
        .writeHead(200, { 'set-cookie': ['a=1', 'b=2'], 'content-type': 'text/html' })
        .end('<p id=o></p><script>o.innerText=document.cookie</script>');
    if (q.url === '/events') {
      r.writeHead(200, { 'content-type': 'text/event-stream' });
      return r.write('data: tick\n\n');
    }
    r.setHeader('content-type', 'text/html');
    r.end(
      '<p id=o></p><p id=e></p><script>const w=new WebSocket(`ws://${location.host}/ws`);w.onmessage=(m)=>o.innerText=m.data;new EventSource("/events").onmessage=(m)=>e.innerText=m.data</script>',
    );
  });
  app.on('upgrade', (q, s) => {
    const key = createHash('sha1')
      .update(q.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
      .digest('base64');
    s.on('error', () => {}).on('end', () => s.end());
    s.write(
      `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${key}\r\n\r\n`,
    );
    s.write(Buffer.concat([Buffer.from([0x81, 5]), Buffer.from('hello')]));
  });
  base = `http://127.0.0.1:${app.address().port}`;
});
after(() => {
  for (const s of [app, secret]) {
    s.closeAllConnections();
    s.close();
  }
});
const run = (steps) => runCheck({ name: 't', steps }, base, { launch, timeoutMs: 6000 });

test('internal addresses are recognised in every spelling', () => {
  for (const ip of [
    '198.18.0.1',
    '127.0.0.1',
    '10.1.2.3',
    '169.254.169.254',
    '172.31.0.1',
    '192.168.1.1',
    '100.64.0.1',
    '0.0.0.0',
    '::1',
    '::',
    '::ffff:127.0.0.1',
    'fdaa::3',
    'fe80::1',
    'nonsense',
  ])
    assert.equal(isInside(ip), true, ip);
  for (const ip of ['104.16.1.1', '172.32.0.1', '2606:4700::1111']) assert.equal(isInside(ip), false, ip);
});
test('a hostile page cannot send anything to an internal address', { skip }, async () => {
  const urls = [
    `http://127.0.0.1:${away}/a`,
    `http://localhost:${away}/b`,
    `http://[::ffff:127.0.0.1]:${away}/c`,
    `http://2130706433:${away}/d`,
    `http://127.0.0.1.:${away}/e`,
    `http://sprite.internal/v1/gateway/list`,
    '/go',
  ];
  const js = `Promise.all(${JSON.stringify(urls)}.map((u)=>fetch(u,{method:u=='/go'?'GET':'POST',mode:'no-cors',body:u=='/go'?undefined:'x'}).then(()=>'reached '+u,()=>0)).concat(new Promise((ok)=>{const w=new WebSocket('ws://127.0.0.1:${away}/w');w.onopen=()=>ok('ws');w.onerror=()=>ok(0)}))).then((r)=>r.every((x)=>!x))`;
  const r = await run([{ open: '/cookies' }, { js }]);
  assert.equal(r.pass, true, r.error);
  assert.deepEqual(hits, []);
});
test('cookies, live sockets and event streams still work', { skip }, async () => {
  const r = await run([
    { open: '/' },
    { js: "o.innerText==='hello'&&e.innerText==='tick'" },
    { open: '/cookies' },
    { see: 'a=1; b=2' },
  ]);
  assert.equal(r.pass, true, r.error);
});
