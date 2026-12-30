// When a pull request may go out, and how it is going. The steps on GitHub itself are in github.js.
import { config } from './config.js';
import { jobs, save } from './store.js';
import { openPr } from './github.js';

const DAY = 86_400_000;

/** Starts one, and returns the reason if it may not. One per project, whichever rescue it came from. */
export function sendPull(job) {
  if (job.pr && job.pr.state !== 'failed') return '';
  const all = [...jobs.values()];
  const twin = all.find((x) => x !== job && x.pr?.kind === 'pull' && x.repo.full === job.repo.full);
  if (twin) {
    job.pr = { ...twin.pr, again: true };
    save(job);
    return '';
  }
  if (all.filter((x) => x.pr?.at > Date.now() - DAY).length >= config.maxPrs) {
    const error = `That is ${config.maxPrs} pull requests in a day, which is the limit. Try again tomorrow.`;
    job.pr = { state: 'failed', error };
    save(job);
    return error;
  }
  offer(job);
  return '';
}

/** Asked for when the project was submitted. A page that only opens is too little to bother an owner with, so that waits for a person. */
export const agreed = (job) => !!job.sendPr && job.status === 'revived' && job.proof.grade !== 'opens' && !sendPull(job);

/** Forking can take GitHub minutes, so this runs on its own and the page asks how it is going. */
async function offer(job) {
  job.pr = { state: 'working', step: 'Starting', at: Date.now() };
  save(job);
  try {
    const say = (step) => {
      job.pr.step = step;
      save(job);
    };
    job.pr = { state: 'done', at: job.pr.at, ...(await openPr(job, job.script, { say })) };
  } catch (e) {
    console.error('pr', job.id, e.message);
    job.pr = { state: 'failed', error: e.message };
  }
  save(job);
}

/** Cut short by a restart. Every step checks what is already there, so doing it again is safe. */
export function resumePulls() {
  for (const job of jobs.values()) if (job.pr?.state === 'working') offer(job);
}
