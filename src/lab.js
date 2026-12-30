// Drives the lab Sprite from the keeper. There is no token here: the platform
// checks the service grants sprite.exec and sprite.restore on every call.
import { spawn } from 'node:child_process';
import { AsyncLocalStorage } from 'node:async_hooks';
import { config } from './config.js';

// Which lab a piece of work belongs to follows it through every call it makes.
const here = new AsyncLocalStorage();
export const on = (lab, work) => here.run(lab, work);
const lab = () => here.getStore() || config.labs[0];
export const url = () => lab().url;

function spriteEnv(args, timeoutMs) {
  return new Promise((resolve) => {
    const p = spawn('sprite-env', args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '',
      err = '';
    const t = setTimeout(() => p.kill('SIGKILL'), timeoutMs);
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (err += d));
    p.on('error', (e) => {
      clearTimeout(t);
      resolve({ code: 127, out, err: String(e) });
    });
    p.on('close', (code) => {
      clearTimeout(t);
      resolve({ code, out, err });
    });
  });
}

export function lastEvent(text, type) {
  for (const line of text.trim().split('\n').reverse()) {
    try {
      const j = JSON.parse(line);
      if (j.type === type) return j;
    } catch {
      /* progress text */
    }
  }
  return null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** One call to the lab gets cut off after about 40 seconds, so anything that may take longer runs detached and is polled. */
export async function exec(command, opts = {}) {
  const { timeoutMs = 30_000, maxBytes = 60_000 } = opts;
  if (command.length > 5000) {
    const f = `~/.sw/${Math.random().toString(36).slice(2, 10)}.long.sh`;
    await putFile(f, command);
    command = `bash ${f}`;
  }
  if (timeoutMs <= 35_000) return once(command, { timeoutMs, maxBytes });
  const id = `~/.sw/${Math.random().toString(36).slice(2, 10)}`,
    end = Date.now() + timeoutMs,
    b64 = Buffer.from(command).toString('base64');
  const go = await once(
    `mkdir -p ~/.sw; echo ${b64} | base64 -d > ${id}.sh; setsid nohup bash -c 'bash -l ${id}.sh > ${id}.out 2> ${id}.err; echo $? > ${id}.tmp; mv ${id}.tmp ${id}.rc' > /dev/null 2>&1 < /dev/null & echo $! > ${id}.pid`,
    { timeoutMs: 20_000, maxBytes: 2000 },
  );
  if (go.status !== 0) return go;
  while (Date.now() < end) {
    const w = await once(`for i in $(seq 1 60); do [ -f ${id}.rc ] && { cat ${id}.rc; exit 0; }; sleep 0.25; done; echo wait`, {
      timeoutMs: 30_000,
      maxBytes: 2000,
    });
    if (/^\d+$/.test(w.stdout.trim())) {
      const [out, err] = await Promise.all(
        ['out', 'err'].map((x) => once(`tail -c ${maxBytes} ${id}.${x}`, { timeoutMs: 30_000, maxBytes })),
      );
      return { status: Number(w.stdout.trim()), stdout: out.stdout, stderr: err.stdout };
    }
  }
  await once(`pkill -9 -s $(cat ${id}.pid) || true`, { timeoutMs: 20_000, maxBytes: 2000 });
  return {
    status: 124,
    stdout: (await once(`tail -c 8000 ${id}.out`, { timeoutMs: 20_000, maxBytes })).stdout,
    stderr: `timed out after ${timeoutMs / 1000}s`,
  };
}

/** The platform turns calls away while it works on the machine itself. A call turned away never ran, so asking again is safe. */
export async function patient(call, { tries = 30, pause = 2000 } = {}) {
  for (let i = 1; ; i++) {
    const r = await call();
    if (i >= tries || r.code === 0 || !/"code":"\w*operation_in_progress"/.test(r.err + r.out)) return r;
    await sleep(pause);
  }
}

async function once(command, { timeoutMs, maxBytes }) {
  const args = [
    'sprite',
    'exec',
    lab().name,
    '--no-stream',
    '--timeout-ms',
    String(timeoutMs),
    '--max-output-bytes',
    String(maxBytes),
    '--',
    '/bin/bash',
    '-lc',
    command,
  ];
  const r = await patient(() => spriteEnv(args, timeoutMs + 20_000));
  const ev = lastEvent(r.out, 'exec');
  if (ev) return { status: ev.exit_status, stdout: ev.stdout || '', stderr: ev.stderr || '' };
  if (/timeout/i.test(r.out + r.err)) return { status: 124, stdout: '', stderr: `timed out after ${timeoutMs / 1000}s` };
  throw new Error(`lab exec failed: ${(r.err || r.out).slice(0, 300)}`);
}

/** One call may only be so long, so files travel in pieces. */
export async function putFile(path, content) {
  const b64 = Buffer.from(content).toString('base64'),
    part = `${path}.b64`;
  for (let i = 0; i < b64.length || i === 0; i += 6000) {
    const r = await once(
      `${i ? '' : `mkdir -p "$(dirname ${path})" && `}echo ${b64.slice(i, i + 6000)} ${i ? '>>' : '>'} ${part}`,
      { timeoutMs: 20_000, maxBytes: 2000 },
    );
    if (r.status !== 0) throw new Error(`could not write ${path}: ${r.stderr}`);
  }
  const r = await once(`base64 -di ${part} > ${path} && rm ${part}`, { timeoutMs: 20_000, maxBytes: 2000 });
  if (r.status !== 0) throw new Error(`could not write ${path}: ${r.stderr}`);
}

/**
 * Wipe the lab, then prove it is blank. A wipe that silently did nothing must never count, so a mark is left first and has to be gone.
 * After a quiet spell the platform can take two minutes over a wipe. The call is cut off long before that, so the lab itself is asked when it is done.
 */
export async function wipe({
  maxMs = 300_000,
  pause = 2000,
  restore = () => spriteEnv(['sprite', 'restore', lab().name, lab().blank], 90_000),
  ask = exec,
} = {}) {
  const end = Date.now() + maxMs;
  let last = '',
    marked = false;
  const attempt = async (cmd) => {
    try {
      return await ask(cmd);
    } catch (e) {
      last = e.message;
      return null;
    }
  }; // the lab does not answer while it is being replaced
  while (Date.now() < end) {
    if (!marked) {
      marked = (await attempt('touch ~/.before-wipe && echo ok'))?.stdout.trim() === 'ok';
      if (!marked) {
        await sleep(pause);
        continue;
      }
    }
    const r = await restore(),
      done = !!lastEvent(r.out, 'restore'),
      underway = !done && /timed out|timeout|in_progress/i.test(r.err + r.out);
    if (!done) last = r.err || r.out;
    for (let i = 0; i < (underway ? 15 : 3) && Date.now() < end; i++) {
      const seen = await attempt(
        '[ -e ~/.before-wipe ] && echo marked; ls -A ~ | grep -E "^(revived|found)$"; pgrep "mongod|postgres|mariadbd|mysqld|redis-server"; echo asked',
      );
      if (seen?.stdout.trim() === 'asked') return;
      if (seen) last = `machine was not blank after the wipe: ${seen.stdout.trim().slice(0, 80)}`;
      await sleep(pause);
    }
  }
  throw new Error(`The machine could not be wiped. ${last.slice(0, 200)}`);
}

/**
 * Run a script as the supervised `app` service so the keeper's browser can reach it.
 * The supervisor restarts crashed services, which would hide a crash, so every start is counted.
 */
/** `port` is what a browser is sent to. `ready` is the port whose answer means the app itself is up. */
export async function serve(script, port, ready = port) {
  const wrap = `#!/bin/bash\necho start >> ~/starts\necho "=== start $(wc -l < ~/starts)" >> ~/app.log\nexec bash ${script} >> ~/app.log 2>&1\n`;
  const b64 = Buffer.from(wrap).toString('base64');
  const r = await exec(
    `sprite-env services delete app >/dev/null 2>&1; rm -f ~/starts ~/app.log; echo ${b64} | base64 -d > ~/serve.sh; sprite-env services create app --cmd bash --args $HOME/serve.sh --http-port ${port} 2>&1 | tail -c 600; exit \${PIPESTATUS[0]}`,
    { timeoutMs: 45_000 },
  );
  if (r.status !== 0) return { up: false, code: 0, log: (r.stdout + r.stderr).slice(-1500) };
  // Ask inside the lab, so a dead app is not mistaken for a slow network. Three crashes is a verdict.
  // Newer Node versions may listen on ::1 only, so both addresses are tried.
  const w = await exec(
    `for i in $(seq 1 90); do for h in 127.0.0.1 '[::1]'; do code=$(curl -g -s -o /dev/null -m 4 -w '%{http_code}' http://$h:${ready}/); [ "$code" != 000 ] && { echo $code; exit 0; }; done; [ "$(wc -l < ~/starts 2>/dev/null || echo 0)" -gt 3 ] && break; sleep 0.7; done; echo 000; exit 1`,
    { timeoutMs: 180_000 },
  );
  return { up: w.status === 0, code: Number(w.stdout.trim().split('\n').pop()), log: await appLog() };
}

export async function starts() {
  return Number((await exec('wc -l < ~/starts 2>/dev/null || echo 0')).stdout.trim()) || 0;
}

export async function appLog(lines = 60) {
  // If the last lines hold no error, put the first one found in front: a restart can push it out of view.
  const r = await exec(
    `L=$(tail -n ${lines} ~/app.log 2>/dev/null | cut -c1-400 | tail -c 4000); echo "$L" | grep -qE '(Error|Exception)\\b' || grep -m1 -B4 -A4 -E '^ *[A-Za-z]*(Error|Exception)\\b' ~/app.log 2>/dev/null | cut -c1-400; echo "$L"`,
  );
  return r.stdout.trimEnd().slice(-6000);
}
