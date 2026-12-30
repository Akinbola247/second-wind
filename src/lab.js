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

