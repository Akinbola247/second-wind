// Turns a survey into a first recipe, with a reason for each choice. No AI here.
import path from 'node:path';
import { builtinModules } from 'node:module';
import { nodeFor } from './recipe.js';
import { firstPython } from './python.js';
import { firstRuby, gemCheck } from './ruby.js';
import { firstPhp } from './php.js';
import { mongoFor, mysqlFor, postgresFor, schemaFix } from './services.js';
const day = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);

/** Reads "npm start" the way npm would, down to the processes it really runs, without the tools that only watch for changes. */
export function readStart(pkg, { runs = [], entry } = {}) {
  const scripts = pkg.scripts || {}, better = pkg.betterScripts || {}, unquote = (x) => x.replace(/^(['"])(.*)\1$/, '$2');
  const words = (x) => x.match(/"[^"]*"|'[^']*'|\S+/g) || [];
  const env = (o) => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [k, String(v)]));
  const one = (line, own, depth) => { // one command, no && or &
    let w = words(line.split(/\s\|\s/)[0].trim()), e = { ...own };
    for (;;) {
      if (/^(cross-env|env|exec)$/.test(w[0] || '')) w.shift();
      else if (/^[A-Za-z_]\w*=/.test(w[0] || '')) { const [k, ...v] = w.shift().split('='); e[k] = unquote(v.join('=')); } else break;
    }
    const cmd = w.join(' '), via = /^(?:npm run(?:-script)?|yarn(?: run)?)\s+([\w:.-]+)$/.exec(cmd), bnr = /^(?:better-npm-run|bnr)\s+([\w:.-]+)$/.exec(cmd);
    if (depth > 4) return [];
    if (via && scripts[via[1]]) return all(scripts[via[1]], e, depth + 1);
    if (bnr && better[bnr[1]]) { const b = better[bnr[1]]; return typeof b === 'string' ? all(b, e, depth + 1) : all(b.command || '', { ...e, ...env(b.env) }, depth + 1); }
    if (/^(concurrent|concurrently|run-p|npm-run-all)$/.test(w[0] || '')) {
      const named = /^(run-p|npm-run-all)$/.test(w[0]);
      return w.slice(1).filter((x) => (named ? !x.startsWith('-') : /^["']/.test(x))).flatMap((x) => all(named ? `npm run ${unquote(x)}` : unquote(x), e, depth + 1));
    }
    if (/^(nodemon|supervisor|node-dev|node-supervisor|nodejs)$/.test(w[0] || '') || (w[0] === 'forever' && w.length > 1)) w = ['node', ...w.slice(1).filter((x) => x !== 'start')];
    const file = w[0] === 'node' ? w.slice(1).find((x) => !x.startsWith('-')) : w[0];
    if (w[0] === 'node' && file) return [{ start: w.join(' '), env: e }];
    if (file && runs.includes(file)) return [{ start: `${file.includes('/') && !/^[./]/.test(file) ? './' : ''}${w.join(' ')}`, env: e }];
    return [];
  };
  const before = [];
  const all = (text, own, depth) => {
    const parts = text.split('&&').map((x) => x.trim()).filter(Boolean), last = parts.pop() || '';
    for (const p of parts) if (/migrat|seed|\bdb[:.-]|schema|\bsync/i.test(p) && !/[`$]/.test(p)) before.push(p);
    return last.split(/\s&\s/).filter((x) => !/^\(?\s*(sleep|open)\b/.test(x.trim())).flatMap((x) => one(x, own, depth));
  };
  const procs = scripts.start ? all(scripts.start, {}, 0) : [], [main, ...rest] = procs;
  return { start: main?.start || (entry ? `node ${entry}` : 'node app.js'), env: main?.env || {}, also: rest.slice(0, 3), before };
}

/** Settings every newcomer is told to copy into place. */
export const sampleFix = (s) => (s.samples || []).map(({ from, to }) => ({ from: path.posix.relative(s.root || '.', from), to: path.posix.relative(s.root || '.', to) })).filter((x) => !x.from.startsWith('..')).map(({ from, to }) => ({ why: `Its instructions say to copy ${from} to ${path.posix.basename(to)}`, sh: `cp -n '${from}' '${to}'`, setup: true }));

const NODE_SERVER = /^(express|koa|hapi|@hapi\/hapi|connect|restify|sails|fastify|next|nuxt|meteor|@nestjs\/core|socket\.io|ws)$/;
/** What kind of project is this? The code that serves the pages decides, not the tools around it. */
export function kindOf(s) {
  const nodeSide = Object.keys(s.pkg?.dependencies || {}).some((n) => NODE_SERVER.test(n)) || /(^|\s)node\s/.test(s.pkg?.scripts?.start || '');
  if (s.rb?.web && !nodeSide) return 'ruby';
  if (s.php?.web && !nodeSide) return 'php';
  if (s.py && !nodeSide && (s.py.manage || s.py.framework)) return 'python';
  const served = s.pkg ? nodeSide || s.entry || s.pkg.scripts?.start : s.entry && (s.serverRequired || []).length;
  return !served && s.still ? 'static' : 'node';
}

/** Only pages: the smallest web server there is, and whatever the browser needs. */
function firstStatic(s, repoDate) {
  const date = s.codeDate || repoDate, dir = path.posix.dirname(s.still), node = nodeFor(date, s.nodeHint?.version || '');
  const build = s.pkg?.scripts?.build ? 'build' : null;
  return { recipe: { bare: !s.pkg, node: '18.20.8', before: null, manager: 'npm', dropDev: true, add: ['http-server@14.1.1'], bower: s.bower, services: [], dir: '.', fixes: [...mechanicalFixes({ ...s, root: '.' }), ...styleFix({ ...s, root: '.' }), ...sampleFix({ ...s, root: '.' })], env: {}, start: `http-server ${dir === '.' ? '.' : `'${dir}'`} -p 3000 -c-1`, port: 3000 },
    why: [`Code last changed ${date}. It is pages only, with no server of its own, so a small file server shows them`, ...(build ? [`It has a build step (${build}) for the tools of its time, Node ${node}`] : [])] };
}

