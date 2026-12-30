// Reads public repos, and offers a proven recover.sh to any of them, only when asked and only through the GitHub connector.
// A repo the connected account can write to gets a branch. Any other gets a fork and a pull request from it.
// One that takes no pull requests (archived, or closed to outsiders) keeps the script in the fork.
// Every step looks before it writes, so running it again after a crash or a second rescue never makes a duplicate.
import { config } from './config.js';
import { doorOf } from './recipe.js';

export function parseRepo(input) {
  const m = /^(?:https?:\/\/)?(?:www\.)?(?:github\.com\/)?([A-Za-z0-9-]{1,39})\/([A-Za-z0-9._-]{1,100}?)(?:\.git)?\/?(?:[?#].*)?$/.exec(String(input || '').trim());
  if (!m || m[2] === '.' || m[2] === '..') throw new Error('Paste a public GitHub repo, such as https://github.com/owner/name');
  return `${m[1]}/${m[2]}`;
}

export async function lookup(full, fetchImpl = fetch) {
  const base = config.githubGateway || 'https://api.github.com';
  const get = async (p) => {
    const r = await fetchImpl(base + p, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'second-wind' }, signal: AbortSignal.timeout(20_000) });
    if (r.status === 404) throw new Error('GitHub has no public repo at that address');
    if (!r.ok) throw new Error(`GitHub answered ${r.status}`);
    return r.json();
  };
  const repo = await get(`/repos/${full}`);
  if (repo.private) throw new Error('Only public repos are supported');
  if (repo.size > 200_000) throw new Error('That repo is over 200 MB, which is more than Second Wind will copy');
  const [head] = await get(`/repos/${full}/commits?per_page=1`);
  return { full: repo.full_name, sha: head.sha, branch: repo.default_branch, date: head.commit.committer.date.slice(0, 10), about: repo.description || '', stars: repo.stargazers_count };
}

// The reasons are written by a model that has read a stranger's code: no pings, no issue links, no markup.
const plain = (t) => String(t).replace(/[<>[\]`\r\n]+/g, ' ').replace(/\bhttps?:\/\//gi, '').replace(/([@#])(?=\w)/g, '$1\u200b').replace(/\s+/g, ' ').trim().slice(0, 300);

const NAMES = { node: 'Node', python: 'Python', ruby: 'Ruby', php: 'PHP', mysql: 'MySQL', mongodb: 'MongoDB', postgres: 'PostgreSQL', postgresql: 'PostgreSQL', redis: 'Redis', mariadb: 'MariaDB' };
const runsOn = (r) => [...['php', 'ruby', 'python', 'node'].filter((k) => r[k]).map((k) => `${NAMES[k]} ${plain(r[k])}`), ...(r.services || []).map((x) => { const [n, v] = String(x).split('@'); return `${NAMES[n] || plain(n)}${v ? ` ${plain(v)}` : ''}`; })];

export function prBody(job, file = 'recover.sh') {
  const { check, proof, recipe, repo } = job, patch = (proof.patch || '').slice(0, 8000), fence = '`'.repeat(Math.max(3, ...(patch.match(/`+/g) || []).map((x) => x.length + 1)));
  return [`This project no longer ran, so [Second Wind](${config.pageUrl ? `${config.pageUrl}/#${job.id}` : 'https://fly.io/sprites'}) worked out what it needs today. This adds one file, \`${file}\`, that rebuilds it from a blank Linux machine. None of your own files are changed.`, '',
    `- **Checked in a real browser:** ${plain(check.name)}`, `- **Time to rebuild from nothing:** ${proof.seconds} seconds`, `- **Tested at commit:** ${repo.sha}`, '', '### What it runs on', '', ...runsOn(recipe).map((x) => `- ${x}`), '', '### How to try it', '', 'On a throwaway 64-bit Ubuntu machine with `git`, `curl` and Node:', '', '```sh', `bash ${file}`, 'bash ~/revived/run.sh', '```', '', `Then open http://localhost:${doorOf(recipe)}`, '', '### What was in the way', '',
    ...(recipe.fixes.length ? recipe.fixes.map((f) => `- ${plain(f.why)}`) : ['- Only the runtime and package versions']), '',
    ...(patch ? ['<details><summary>What the script changes in its own copy of the code</summary>', '', `${fence}diff`, patch, fence, '', '</details>', ''] : []),
    `Read \`${file}\` before you run it. It installs old packages with known security holes, so use a throwaway machine.`, '',
    'An AI agent found these fixes, and a person chose to send them. If you don\'t want this, close it and Second Wind won\'t open another one here.'].join('\n');
}

