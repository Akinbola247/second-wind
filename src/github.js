// Reads public repos, and offers a proven recover.sh to any of them, only when asked and only through the GitHub connector.
// A repo the connected account can write to gets a branch. Any other gets a fork and a pull request from it.
// One that takes no pull requests (archived, or closed to outsiders) keeps the script in the fork.
// Every step looks before it writes, so running it again after a crash or a second rescue never makes a duplicate.
import { config } from './config.js';
import { doorOf } from './recipe.js';

export function parseRepo(input) {
  const m =
    /^(?:https?:\/\/)?(?:www\.)?(?:github\.com\/)?([A-Za-z0-9-]{1,39})\/([A-Za-z0-9._-]{1,100}?)(?:\.git)?\/?(?:[?#].*)?$/.exec(
      String(input || '').trim(),
    );
  if (!m || m[2] === '.' || m[2] === '..') throw new Error('Paste a public GitHub repo, such as https://github.com/owner/name');
  return `${m[1]}/${m[2]}`;
}

export async function lookup(full, fetchImpl = fetch) {
  const base = config.githubGateway || 'https://api.github.com';
  const get = async (p) => {
    const r = await fetchImpl(base + p, {
      headers: { accept: 'application/vnd.github+json', 'user-agent': 'second-wind' },
      signal: AbortSignal.timeout(20_000),
    });
    if (r.status === 404) throw new Error('GitHub has no public repo at that address');
    if (!r.ok) throw new Error(`GitHub answered ${r.status}`);
    return r.json();
  };
  const repo = await get(`/repos/${full}`);
  if (repo.private) throw new Error('GitHub has no public repo at that address'); // the connected account may see private ones; a visitor must not learn of them
  if (repo.size > 200_000) throw new Error('That repo is over 200 MB, which is more than Second Wind will copy');
  const [head] = await get(`/repos/${full}/commits?per_page=1`);
  return {
    full: repo.full_name,
    sha: head.sha,
    branch: repo.default_branch,
    date: head.commit.committer.date.slice(0, 10),
    about: repo.description || '',
    stars: repo.stargazers_count,
    born: repo.created_at,
  };
}

// The reasons are written by a model that has read a stranger's code: no pings, no issue links, no markup.
const plain = (t) =>
  String(t)
    .replace(/[<>[\]`\r\n]+/g, ' ')
    .replace(/\bhttps?:\/\//gi, '')
    .replace(/([@#])(?=\w)/g, '$1\u200b')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300);

const NAMES = {
  node: 'Node',
  python: 'Python',
  ruby: 'Ruby',
  php: 'PHP',
  mysql: 'MySQL',
  mongodb: 'MongoDB',
  postgres: 'PostgreSQL',
  postgresql: 'PostgreSQL',
  redis: 'Redis',
  mariadb: 'MariaDB',
};
const runsOn = (r) => [
  ...['php', 'ruby', 'python', 'node'].filter((k) => r[k]).map((k) => `${NAMES[k]} ${plain(r[k])}`),
  ...(r.services || []).map((x) => {
    const [n, v] = String(x).split('@');
    return `${NAMES[n] || plain(n)}${v ? ` ${plain(v)}` : ''}`;
  }),
];

export function prBody(job, file = 'recover.sh') {
  const { check, proof, recipe, repo } = job,
    patch = (proof.patch || '').slice(0, 8000),
    fence = '`'.repeat(Math.max(3, ...(patch.match(/`+/g) || []).map((x) => x.length + 1)));
  return [
    `This project no longer ran, so [Second Wind](${config.pageUrl ? `${config.pageUrl}/#${job.id}` : 'https://fly.io/sprites'}) worked out what it needs today. This adds one file, \`${file}\`, that rebuilds it from a blank Linux machine. None of your own files are changed.`,
    '',
    `- **Checked in a real browser:** ${plain(check.name)}`,
    `- **Time to rebuild from nothing:** ${proof.seconds} seconds`,
    `- **Tested at commit:** ${repo.sha}`,
    '',
    '### What it runs on',
    '',
    ...runsOn(recipe).map((x) => `- ${x}`),
    '',
    '### How to try it',
    '',
    'On a throwaway 64-bit Ubuntu machine with `git`, `curl` and Node:',
    '',
    '```sh',
    `bash ${file}`,
    'bash ~/revived/run.sh',
    '```',
    '',
    `Then open http://localhost:${doorOf(recipe)}`,
    '',
    '### What was in the way',
    '',
    ...(recipe.fixes.length ? recipe.fixes.map((f) => `- ${plain(f.why)}`) : ['- Only the runtime and package versions']),
    '',
    ...(patch
      ? [
          '<details><summary>What the script changes in its own copy of the code</summary>',
          '',
          `${fence}diff`,
          patch,
          fence,
          '',
          '</details>',
          '',
        ]
      : []),
    `Read \`${file}\` before you run it. It installs old packages with known security holes, so use a throwaway machine.`,
    '',
    "An AI agent found these fixes, and a person chose to send them. If you don't want this, close it and Second Wind won't open another one here.",
  ].join('\n');
}

const BRANCH = 'second-wind-recover',
  FILE = 'recover.sh';
const enc = (s) => s.split('/').map(encodeURIComponent).join('/');

export async function openPr(job, script, { fetchImpl = fetch, say = () => {}, pause = 3000, patience = 100 } = {}) {
  if (!config.githubGateway) throw new Error('The GitHub connector is not set up for this Sprite');
  const call = async (method, path, body) => {
    const r = await fetchImpl(config.githubGateway + path, {
      method,
      signal: AbortSignal.timeout(30_000),
      headers: { accept: 'application/vnd.github+json', 'content-type': 'application/json', 'user-agent': 'second-wind' },
      body: body && JSON.stringify(body),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok)
      throw Object.assign(
        new Error(
          `GitHub refused ${method} ${path.split('?')[0]}: ${[j.message || r.status, ...(j.errors || []).map((e) => e.message)].filter(Boolean).join('. ')}`,
        ),
        { status: r.status },
      );
    return j;
  };
  const maybe = (method, path) =>
    call(method, path).catch((e) => {
      if (e.status === 404) return null;
      throw e;
    });

  say('Reading the project');
  const up = await call('GET', `/repos/${job.repo.full}`),
    full = up.full_name,
    sha = job.repo.sha; // it may have been renamed since
  if (up.private) throw new Error('Only public repos are supported');
  const mine = !!up.permissions?.push;
  const shut = up.archived
    ? 'archived'
    : up.has_pull_requests === false || (up.pull_request_creation_policy === 'collaborators_only' && !mine)
      ? 'closed'
      : '';

  let home = full;
  if (!mine || up.archived) {
    if (up.allow_forking === false) throw new Error('The owner has turned forking off, so there is no way to offer a change');
    say('Making a fork');
    const fork = await call('POST', `/repos/${full}/forks`, { default_branch_only: true });
    home = fork.full_name; // an existing fork comes back too, whatever it is called
    if (home.toLowerCase() === full.toLowerCase())
      throw new Error(
        up.archived ? 'This repo is archived. Unarchive it on GitHub, then try again' : 'GitHub did not make a fork',
      );
    for (
      let n = 0;
      !(await maybe('GET', `/repos/${home}/git/ref/heads/${enc(fork.default_branch || up.default_branch)}`).catch((e) => {
        if (e.status === 409) return null;
        throw e;
      }));
      n++
    ) {
      if (n >= patience) throw new Error('GitHub is still making the fork. Try again in a few minutes');
      await new Promise((ok) => setTimeout(ok, pause));
    }
  }
  const owner = home.split('/')[0],
    head = `${owner}:${BRANCH}`;
  const sent = async () =>
    (await call('GET', `/repos/${full}/pulls?state=all&head=${encodeURIComponent(head)}`)).find((x) => x.head?.ref === BRANCH);

  // Whatever the owner decided about an earlier one stands, so there is never a second.
  const before = shut ? null : await sent();
  if (before) return { kind: 'pull', url: before.html_url, again: true };

  say('Adding recover.sh to a new branch');
  if (!(await maybe('GET', `/repos/${home}/git/ref/heads/${BRANCH}`))) {
    const branch = () => call('POST', `/repos/${home}/git/refs`, { ref: `refs/heads/${BRANCH}`, sha });
    // A fork made long ago may not have the commit that was tested.
    try {
      await branch();
    } catch (e) {
      if (home === full || ![404, 422].includes(e.status)) throw e;
      await call('POST', `/repos/${home}/merge-upstream`, { branch: up.default_branch });
      await branch();
    }
  }
  const file = (await maybe('GET', `/repos/${full}/contents/${FILE}?ref=${sha}`)) ? `second-wind-${FILE}` : FILE; // never replace a file of theirs
  const there = await maybe('GET', `/repos/${home}/contents/${file}?ref=${BRANCH}`),
    content = Buffer.from(script).toString('base64');
  if (there?.content?.replace(/\s/g, '') !== content)
    await call('PUT', `/repos/${home}/contents/${file}`, {
      message: `Add ${file}, a tested way to run this project again`,
      content,
      branch: BRANCH,
      ...(there && { sha: there.sha }),
    });

  const kept = (why) => ({ kind: 'fork', url: `https://github.com/${home}/tree/${BRANCH}`, why });
  if (shut) return kept(shut);
  say('Opening the pull request');
  try {
    return {
      kind: 'pull',
      url: (
        await call('POST', `/repos/${full}/pulls`, {
          title: `Add ${file}, a tested way to run this project again`,
          head: home === full ? BRANCH : head,
          base: up.default_branch,
          body: prBody(job, file),
          maintainer_can_modify: true,
        })
      ).html_url,
    };
  } catch (e) {
    const same = await sent().catch(() => null); // the first answer may have been lost on the way
    if (same) return { kind: 'pull', url: same.html_url, again: true };
    if ([403, 404, 422].includes(e.status)) return { ...kept('refused'), detail: e.message };
    throw e;
  }
}
