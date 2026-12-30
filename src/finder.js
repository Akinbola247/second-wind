// Goes through one person's public repos and picks out the old web projects that have probably stopped working.
// Reads lists and manifests only: nothing is copied or run, and no model is asked.
import { config } from './config.js';

const OLD = 180 * 86_400_000,
  LANGS = /^(JavaScript|TypeScript|CoffeeScript|Vue|Svelte|HTML|CSS|SCSS|Less|EJS|Pug|Handlebars|Python|Ruby|PHP|Blade|Hack)$/,
  BATCH = 15,
  DEEP = 45,
  SHOWN = 8;
const major = (v) => Number(/\d+/.exec(String(v || ''))?.[0] ?? NaN);
const oldest = (v, limit) => major(v) < limit; // false when no number is given

const NAMES = [
  ['next', 'Next.js'],
  ['nuxt', 'Nuxt'],
  ['gatsby', 'Gatsby'],
  ['@angular/core', 'Angular'],
  ['angular', 'AngularJS'],
  ['react', 'React'],
  ['vue', 'Vue'],
  ['svelte', 'Svelte'],
  ['meteor', 'Meteor'],
  ['sails', 'Sails'],
  ['hapi', 'hapi'],
  ['koa', 'Koa'],
  ['express', 'Express'],
  ['socket.io', 'Socket.IO'],
  ['mongoose', 'MongoDB'],
  ['mongodb', 'MongoDB'],
  ['pg', 'PostgreSQL'],
  ['mysql', 'MySQL'],
];
const WEB =
  /^(next|nuxt|gatsby|@angular\/core|angular|react-dom|react-scripts|vue|svelte|sails|hapi|koa|express|connect|socket\.io|webpack-dev-server|vite|parcel|parcel-bundler|browser-sync|grunt-contrib-connect|gulp-connect|http-server|ws|restify|fastify)$/;
// Things known to stop an old project on today's versions, in words its owner will recognise.
const TROUBLE = [
  [(d) => d['node-sass'], "node-sass no longer builds on today's Node"],
  [(d) => d.phantomjs || d['phantomjs-prebuilt'], 'phantomjs can no longer be downloaded the old way'],
  [(d) => oldest(d['react-scripts'], 5) || oldest(d.webpack, 5), "its build tools are too old for today's Node"],
  [(d) => oldest(d.gulp, 4), 'gulp 3 crashes on Node 12 and later'],
  [(d) => oldest(d.bcrypt, 5), 'an old bcrypt has to be compiled'],
  [(d) => oldest(d.mongoose, 5), "its MongoDB driver can't talk to today's MongoDB"],
  [(d) => oldest(d.express, 4), 'it was written for Express 3'],
];

/** What a repo's front folder says about it, or null if it isn't a web project we can revive. `read` fetches one file. */
export async function judge(names, read, language = '') {
  const has = (re) => names.find((n) => re.test(n)),
    out = (kind, stack, signs = []) => ({ kind, stack: [...new Set(stack)].slice(0, 3), signs });
  if (has(/^manage\.py$/)) {
    const v = /^django\s*[=~<]=?\s*(\d+)/im.exec(has(/^requirements\.txt$/) ? await read('requirements.txt') : '')?.[1];
    return out('Python', [v ? `Django ${v}` : 'Django'], oldest(v, 2) ? ["its Django is too old for today's Python"] : []);
  }
  if (has(/^artisan$/)) {
    const v = /"laravel\/framework"\s*:\s*"[^\d"]*(\d+)/.exec(has(/^composer\.json$/) ? await read('composer.json') : '')?.[1];
    return out('PHP', [v ? `Laravel ${v}` : 'Laravel'], oldest(v, 8) ? ["its Laravel is too old for today's PHP"] : []);
  }
  if (has(/^Gemfile$/) || has(/^config\.ru$/)) {
    const g = has(/^Gemfile$/) ? await read('Gemfile') : '',
      rails = /gem ['"]rails['"](?:, *['"][^\d'"]*(\d+))?/.exec(g);
    if (/gem ['"]jekyll|github-pages/.test(g)) return null;
    if (rails)
      return out(
        'Ruby',
        [rails[1] ? `Rails ${rails[1]}` : 'Rails'],
        oldest(rails[1], 6) ? ["its Rails is too old for today's Ruby"] : [],
      );
    if (has(/^config\.ru$/) || /sinatra/.test(g)) return out('Ruby', [/sinatra/.test(g) ? 'Sinatra' : 'Rack']);
  }
  if (has(/^package\.json$/)) {
    let p = {};
    try {
      p = JSON.parse((await read('package.json')).replace(/^\ufeff/, ''));
    } catch {
      /* the rescue will say more */
    }
    const d = { ...p.devDependencies, ...p.dependencies };
    if (d['react-native'] || d.expo || d.electron || d.hardhat || d.truffle || d['discord.js'] || p.engines?.vscode) return null;
    if (Object.keys(d).some((k) => WEB.test(k)))
      return out(
        'Node',
        NAMES.filter(([k]) => d[k]).map(([, n]) => n),
        TROUBLE.filter(([t]) => t(d)).map(([, why]) => why),
      );
    if (!has(/^composer\.json$/) && !has(/\.php$/) && !(p.scripts?.start && !p.bin)) return null;
    if (p.scripts?.start && !has(/\.php$/)) return out('Node', []);
  }
  const reqs = has(/^requirements\.txt$/) || has(/^Pipfile$/);
  if (reqs || has(/^(app|server|wsgi|main)\.py$/)) {
    const t = reqs ? await read(reqs) : await read(has(/^(app|server|wsgi|main)\.py$/)),
      f = ['Django', 'Flask', 'Bottle', 'Tornado', 'Pyramid', 'FastAPI', 'CherryPy', 'aiohttp', 'web.py'].find((n) =>
        new RegExp(`\\b${n.replace('.', '\\.')}\\b`, 'i').test(t),
      );
    if (f) return out('Python', [f]);
  }
  if (has(/^index\.php$/))
    return has(/^(style\.css)$/) && has(/^functions\.php$/)
      ? null
      : out('PHP', has(/^wp-/) ? ['WordPress'] : has(/^(system|application)$/) ? ['CodeIgniter'] : []);
  if (/^(Java|Type|Coffee)Script$/.test(language) && has(/^(client|frontend|web)$/i) && has(/^(server|backend|api)$/i))
    return out('Node', ['a client and a server']);
  return null;
}

const score = (r) =>
  r.signs.length * 3 +
  Math.min(4, Math.log10(r.stars + 1) * 2) +
  (r.stack.length ? 2 : 0) +
  Math.min(3, (Date.now() - Date.parse(r.date)) / 31_536_000_000 / 3) -
  (r.size > 50_000 ? 2 : 0);

export async function findProjects(login, { fetchImpl = fetch, now = Date.now() } = {}) {
  const base = config.githubGateway || 'https://api.github.com';
  const get = async (p, accept = 'application/vnd.github+json') =>
    fetchImpl(base + p, { headers: { accept, 'user-agent': 'second-wind' }, signal: AbortSignal.timeout(20_000) });
  const [who, list] = await Promise.all([
    get(`/users/${login}`),
    get(`/users/${login}/repos?per_page=100&type=owner&sort=pushed&direction=asc`),
  ]);
  if (who.status === 404 || list.status === 404) throw new Error(`There is nobody called ${login} on GitHub`);
  if (!who.ok || !list.ok) throw new Error("GitHub didn't answer. Try again in a minute.");
  const [person, all] = [await who.json(), (await list.json()).filter((r) => !r.private)];
  const own = all.filter((r) => !r.fork && r.size > 0),
    aged = own.filter((r) => now - Date.parse(r.pushed_at) > OLD && now - Date.parse(r.created_at) > OLD),
    fits = aged.filter((r) => LANGS.test(r.language || '') && r.size <= 200_000);
  // Reading every repo of a busy account would take hundreds of requests. Code goes before plain pages, then the starred, then the oldest, until there are enough.
  const page = (r) => /^(HTML|CSS|SCSS|Less)$/.test(r.language),
    line = [...fits]
      .sort(
        (a, b) =>
          page(a) - page(b) || b.stargazers_count - a.stargazers_count || Date.parse(a.pushed_at) - Date.parse(b.pushed_at),
      )
      .slice(0, DEEP);
  const look = async (r) => {
    try {
      const top = await get(`/repos/${r.full_name}/contents`);
      if (!top.ok) return null;
      const names = (await top.json()).map((f) => f.name),
        read = async (f) => {
          const x = await get(`/repos/${r.full_name}/contents/${f}`, 'application/vnd.github.raw+json');
          return x.ok ? (await x.text()).slice(0, 100_000) : '';
        };
      const v = await judge(names, read, r.language);
      return (
        v && {
          full: r.full_name,
          date: r.pushed_at.slice(0, 10),
          stars: r.stargazers_count,
          about: (r.description || '').slice(0, 160),
          size: r.size,
          ...v,
        }
      );
    } catch {
      return null;
    }
  };
  const found = [];
  for (let n = 0; n < line.length && found.length < SHOWN; n += BATCH)
    found.push(...(await Promise.all(line.slice(n, n + BATCH).map(look))).filter(Boolean));
  found.sort((a, b) => score(b) - score(a));
  return {
    login: person.login,
    name: (person.name || '').slice(0, 60),
    repos: own.length,
    projects: found.slice(0, SHOWN).map(({ size, ...r }) => r),
  };
}
