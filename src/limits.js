// Anyone may start a rescue. The limits keep one visitor from filling the machines or using up the free models for everyone else.
import { randomBytes } from 'node:crypto';
import { config } from './config.js';
import { jobs } from './store.js';

const DAY = 86_400_000,
  OLD = 180 * DAY;
const hits = new Map();

/** True when this key has had its share. A refused try is not counted, so waiting always helps. */
export function limited(key, max, ms) {
  const now = Date.now(),
    recent = (hits.get(key) || []).filter((t) => now - t < ms);
  if (recent.length >= max) return true;
  recent.push(now);
  if (hits.size > 5000) hits.clear();
  hits.set(key, recent);
  return false;
}

export const newJob = (repo, extra = {}) => ({
  id: randomBytes(5).toString('hex'),
  at: new Date().toISOString(),
  repo,
  status: 'queued',
  ...extra,
});
/** Counted by UTC day, like the free models' allowance. */
export const guestsToday = () => {
  const today = new Date().toISOString().slice(0, 10);
  return [...jobs.values()].filter((j) => j.guest && j.at.startsWith(today)).length;
};
export const tooNew = (repo) => !(Date.now() - Date.parse(repo.born) > OLD);

/** Why a visitor without the access code may not start this rescue, or nothing. */
export function refused(repo, ip) {
  if (tooNew(repo)) return 'That repo is less than six months old. Second Wind is for projects that time has broken.';
  if (guestsToday() >= config.openRescues)
    return "All of today's open rescues are taken. Try again tomorrow, or use an access code.";
  if (limited(`${ip}:new`, config.eachRescues, DAY))
    return `You have started ${config.eachRescues} rescues today, which is the most without an access code. Try again tomorrow.`;
  return '';
}
