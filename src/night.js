// "Bring them all back": the agent works through one person's list by itself, a few each night, while they are away.
import { config } from './config.js';
import { known, remember, recall } from './store.js';
import { findProjects } from './finder.js';
import { lookup } from './github.js';
import { addRescue } from './queue.js';
import { limited, newJob, refused, guestsToday, tooNew } from './limits.js';

const HOUR = 3_600_000;
const people = new Map(); // a search takes dozens of GitHub requests, so an answer is kept for an hour
const book = recall('plans', { day: '', plans: {} }); // plans: lower-case name -> repos still to do

export async function person(login, ip) {
  const key = login.toLowerCase(),
    had = people.get(key);
  if (had?.until > Date.now()) return had.answer;
  if (limited(`${ip}:who`, 10, 600_000) || limited('who', 60, HOUR))
    throw new Error('Too many searches just now. Try again in a few minutes, or paste one repo.');
  const answer = findProjects(login);
  if (people.size > 500) people.clear();
  people.set(key, { answer, until: Date.now() + HOUR });
  answer.catch(() => people.delete(key));
  return answer;
}

export const planFor = (login) => book.plans[login.toLowerCase()] || null;
const tidy = (key) => {
  if (!book.plans[key].length) delete book.plans[key];
};

/** Starts what the limits allow now. The rest of the list is done on the nights that follow. */
export async function planAll(login, ip, { find = person, look = lookup } = {}) {
  const key = login.toLowerCase();
  if (!book.plans[key]) {
    if (limited(`${ip}:plan`, 2, 24 * HOUR)) throw new Error('You have already set up two lists today.');
    const { projects } = await find(login, ip);
    book.plans[key] = projects.map((p) => p.full).filter((full) => !known(full));
    await next(key, config.eachRescues, (repo) => refused(repo, ip), look);
    tidy(key);
    remember('plans', book);
  }
  return planFor(key);
}

/** Takes the next few off one list. `no` says why one may not start yet, which leaves it for another night. */
async function next(key, count, no, look) {
  const list = book.plans[key];
  for (let n = 0; n < count && list.length;) {
    const full = list[0];
    let repo;
    try {
      repo = await look(full);
    } catch (e) {
      if (/answered 5|timeout|fetch failed/i.test(e.message)) return; // GitHub is having a bad moment
      list.shift(); // gone, private or too big by now
      continue;
    }
    if (known(repo.full) || tooNew(repo)) {
      list.shift();
      continue;
    }
    if (no(repo)) return;
    list.shift();
    addRescue(newJob(repo, { guest: true, night: true }));
    n++;
  }
}

/** Once a day, just after the free models come back. Half the day's open rescues stay free for people who are here. */
export async function tonight(now = new Date(), { look = lookup } = {}) {
  const day = now.toISOString().slice(0, 10);
  if (book.day === day || (now.getUTCHours() === 0 && now.getUTCMinutes() < 2)) return;
  const fresh = !book.day;
  book.day = day;
  if (!fresh) {
    for (const key of Object.keys(book.plans)) {
      await next(key, config.eachRescues, () => guestsToday() >= config.openRescues / 2, look);
      tidy(key);
    }
  }
  remember('plans', book);
}
