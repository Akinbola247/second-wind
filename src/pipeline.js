// One job: look at the project as found, let the agent work, then prove the result without it.
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';
import * as labReal from './lab.js';
import { runCheck, visit, validate, GRADES } from './check.js';
import { normalise, render, renderUntouched, doorOf, runtimeOf } from './recipe.js';
import { firstRecipe, secureScripts, dateCheck } from './forensics.js';
import { runAgent } from './agent.js';

const surveySrc = fs.readFileSync(new URL('./survey.mjs', import.meta.url), 'utf8');
const RUN = '$HOME/revived/run.sh', FOUND = '$HOME/found/run.sh';
const shotPath = (name) => path.join(config.dataDir, 'shots', name);
const tail = (s, n) => (s.length > n ? '...' + s.slice(-n) : s);

/** Text the check looks for must come from the app, not from the repair. */
export function plantedText(recipe, check) {
  const sh = recipe.fixes.map((f) => f.sh).join('\n');
  return check.steps.map((s) => s.see).find((t) => typeof t === 'string' && t.length > 3 && !t.includes('{{token}}') && sh.includes(t)) || null;
}

/** A repair, not a rewrite: long fixes and new code in the project's own files are refused. */
export const MAX_FIX = 500, MAX_ADDED = 12;
export function oversizedFix(recipe, given) {
  const known = new Set(given.map((f) => f.sh));
  return recipe.fixes.find((f) => !known.has(f.sh) && f.sh.length > MAX_FIX) || null;
}
const DIFF = 'cd ~/revived/app && git -c core.fileMode=false diff --no-color --no-ext-diff';
/** The list of fields is for the agent; the page only needs what went wrong. */
const brief = (e) => (e || '').replace(/\. It has(:| no fields)[\s\S]*$/, '');
const NOT_OURS = '-- . ":(exclude)package.json" ":(exclude)*package-lock.json" ":(exclude)*npm-shrinkwrap.json" ":(exclude)*requirements*.txt" ":(exclude)*requirements/*.txt" ":(exclude)*Gemfile*" ":(exclude)*composer.*" ":(exclude)db/schema.rb" ":(exclude)*node_modules/*" ":(exclude)*bower_components/*" ":(exclude)*.pyc" ":(exclude)*__pycache__*"';
// Some apps write into their own folder as they build or run: CodiMD adds to its translation files. A file counts as edited by the agent when a fix names it, or could reach it without naming it.
const LOOSE = /[*?]|\bfind\b|\bxargs\b|\bpatch\b|\bgit\b|<<|\bfor\b|\$\(|`|\beval\b|\bbase64\b|\s-[ecr]\s/;
export function byAgent(numstat, recipe) {
  const text = [...recipe.fixes.map((f) => f.sh), recipe.start, ...recipe.also.map((a) => a.start)].join('\n'), loose = LOOSE.test(text);
  return numstat.trim().split('\n').map((l) => l.split('\t')).filter(([n, , f]) => f && Number(n) && (loose || text.includes(f.split('/').pop()))).map(([n, , file]) => ({ file, n: Number(n) }));
}
const addedLines = async (lab, recipe) => byAgent((await lab.exec(`${DIFF} --numstat ${NOT_OURS}`)).stdout, recipe);

async function replay({ lab, say }, repo, recipe, check, { shot, untouched = false, own = {} } = {}) {
  const t0 = Date.now();
  await lab.wipe();
  const script = untouched ? renderUntouched(repo, recipe, own) : render(repo, recipe);
  const file = untouched ? 'found.sh' : 'recover.sh';
  await lab.putFile(`~/${file}`, script);
  const b = await lab.exec(`bash ~/${file} 2>&1`, { timeoutMs: 720_000 });
  const log = b.stdout + b.stderr;
  if (b.status !== 0) return { stage: 'build', ok: false, log: tail(log, 5000), status: b.status, script };
  const up = await lab.serve(untouched ? FOUND : RUN, doorOf(recipe), Number(recipe.port));
  const seconds = Math.round((Date.now() - t0) / 1000);
  if (!up.up) return { stage: 'start', ok: false, log: up.log, buildLog: tail(log, 1500), script, seconds };
  say('step', `Up in ${seconds}s. Opening it in a browser`);
  const res = await (lab.runCheck || runCheck)(check, config.labUrl, { shot });
  const crashes = await lab.starts() - 1;
  if (crashes > 0) { res.pass = false; res.error = `the server crashed ${crashes} time(s) while the page was being used${res.error ? `; ${res.error}` : ''}`; }
  return { stage: 'check', ok: res.pass, check: res, crashes, seconds, log: await lab.appLog(), script };
}

const seenOn = (r) => (r.check.page ? `\n\nWhat the browser had on screen at the end (${r.check.page.at}):\n${r.check.page.usable.join('\n') || '(nothing to click or type in)'}\nText: ${r.check.page.text || '(none)'}${r.check.page.canvas ? '\nThe page draws on a canvas, so its content is not text. Use drag, press or hold, then {"changed":"canvas"}.' : ''}` : '');
const report = (r) => (r.stage === 'build' ? `The build failed with exit ${r.status}. Output:\n${r.log}`
  : r.stage === 'start' ? `It built, but nothing answered on the port. App log:\n${r.log || '(empty)'}\n\nEnd of build output:\n${r.buildLog}`
    : `It built and started, but the check failed: ${r.check.error}\n\nSteps: ${JSON.stringify(r.check.steps)}\n\nBroken in the browser: ${r.check.broken.join(' | ') || 'nothing'}${seenOn(r)}\n\nApp log:\n${r.log}`);

