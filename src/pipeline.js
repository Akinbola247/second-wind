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

