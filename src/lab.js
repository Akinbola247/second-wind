// Drives the lab Sprite from the keeper. There is no token here: the platform
// checks the service grants sprite.exec and sprite.restore on every call.
import { spawn } from 'node:child_process';
import { config } from './config.js';

function spriteEnv(args, timeoutMs) {
  return new Promise((resolve) => {
    const p = spawn('sprite-env', args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    const t = setTimeout(() => p.kill('SIGKILL'), timeoutMs);
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (err += d));
    p.on('error', (e) => { clearTimeout(t); resolve({ code: 127, out, err: String(e) }); });
    p.on('close', (code) => { clearTimeout(t); resolve({ code, out, err }); });
  });
}

export function lastEvent(text, type) {
  for (const line of text.trim().split('\n').reverse()) {
    try { const j = JSON.parse(line); if (j.type === type) return j; } catch { /* progress text */ }
  }
  return null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** One call to the lab gets cut off after about 40 seconds, so anything that may take longer runs detached and is polled. */
export async function exec(command, opts = {}) {
  const { timeoutMs = 30_000, maxBytes = 60_000 } = opts;
  if (command.length > 5000) { const f = `~/.sw/${Math.random().toString(36).slice(2, 10)}.long.sh`; await putFile(f, command); command = `bash ${f}`; }
  if (timeoutMs <= 35_000) return once(command, { timeoutMs, maxBytes });
  const id = `~/.sw/${Math.random().toString(36).slice(2, 10)}`, end = Date.now() + timeoutMs, b64 = Buffer.from(command).toString('base64');
  const go = await once(`mkdir -p ~/.sw; echo ${b64} | base64 -d > ${id}.sh; setsid nohup bash -c 'bash -l ${id}.sh > ${id}.out 2> ${id}.err; echo $? > ${id}.tmp; mv ${id}.tmp ${id}.rc' > /dev/null 2>&1 < /dev/null & echo $! > ${id}.pid`, { timeoutMs: 20_000, maxBytes: 2000 });
  if (go.status !== 0) return go;
  while (Date.now() < end) {
    const w = await once(`for i in $(seq 1 60); do [ -f ${id}.rc ] && { cat ${id}.rc; exit 0; }; sleep 0.25; done; echo wait`, { timeoutMs: 30_000, maxBytes: 2000 });
    if (/^\d+$/.test(w.stdout.trim())) {
      const [out, err] = await Promise.all(['out', 'err'].map((x) => once(`tail -c ${maxBytes} ${id}.${x}`, { timeoutMs: 30_000, maxBytes })));
      return { status: Number(w.stdout.trim()), stdout: out.stdout, stderr: err.stdout };
    }
  }
  await once(`pkill -9 -s $(cat ${id}.pid) || true`, { timeoutMs: 20_000, maxBytes: 2000 });
  return { status: 124, stdout: (await once(`tail -c 8000 ${id}.out`, { timeoutMs: 20_000, maxBytes })).stdout, stderr: `timed out after ${timeoutMs / 1000}s` };
}

