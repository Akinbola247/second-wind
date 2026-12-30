// Projects and small settings, kept as JSON files so a restart loses nothing.
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';

const folder = path.join(config.dataDir, 'jobs');
fs.mkdirSync(folder, { recursive: true });
fs.mkdirSync(path.join(config.dataDir, 'shots'), { recursive: true });

/** Written beside the old file and then swapped in, so a crash never leaves half a file. */
function write(file, value) {
  fs.writeFileSync(file + '.tmp', JSON.stringify(value));
  fs.renameSync(file + '.tmp', file);
}
export const remember = (name, value) => write(path.join(config.dataDir, `${name}.json`), value);
export function recall(name, fallback) {
  try {
    return JSON.parse(fs.readFileSync(path.join(config.dataDir, `${name}.json`), 'utf8'));
  } catch {
    return fallback;
  }
}

export const jobs = new Map();
for (const f of fs.readdirSync(folder)) {
  try {
    const job = JSON.parse(fs.readFileSync(path.join(folder, f), 'utf8'));
    jobs.set(job.id, job);
  } catch {
    /* skip a damaged file */
  }
}
export function save(job) {
  jobs.set(job.id, job);
  write(path.join(folder, `${job.id}.json`), job);
}

const sameRepo = (job, full) => job.repo.full.toLowerCase() === full.toLowerCase();
/** A rescue of this repo that makes another one pointless: it is back already, or on its way. */
export function known(full) {
  const all = [...jobs.values()].filter((j) => sameRepo(j, full));
  return (
    all.find((j) => j.status === 'revived') ||
    all.find((j) => ['queued', 'running'].includes(j.status)) ||
    all.find((j) => j.status === 'partial' && j.deepen)
  );
}
