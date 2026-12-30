import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { randomBytes, timingSafeEqual, createHash } from 'node:crypto';
import { config } from './config.js';
import { parseRepo, lookup, openPr } from './github.js';
import { rescue, prove } from './pipeline.js';
import { NoAllowance } from './model.js';

const jobsDir = path.join(config.dataDir, 'jobs'), pub = new URL('../public/', import.meta.url).pathname;
fs.mkdirSync(jobsDir, { recursive: true }); fs.mkdirSync(path.join(config.dataDir, 'shots'), { recursive: true });

const jobs = new Map();
for (const f of fs.readdirSync(jobsDir)) {
  try { const j = JSON.parse(fs.readFileSync(path.join(jobsDir, f), 'utf8')); jobs.set(j.id, j); } catch { /* skip a damaged file */ }
}
const save = (j) => { const f = path.join(jobsDir, `${j.id}.json`); fs.writeFileSync(f + '.tmp', JSON.stringify(j)); fs.renameSync(f + '.tmp', f); };

