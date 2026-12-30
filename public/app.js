import {
  short,
  headline,
  report,
  work,
  copies,
  crashText,
  facts,
  edits,
  tries,
  closest,
  moment,
  meaning,
  day,
  monthYear,
  token,
  plain,
  cap,
  count,
} from '/words.js';
const lang = (j) => (j.recipe?.python ? 'Python' : j.recipe?.ruby ? 'Ruby' : j.recipe?.php ? 'PHP' : 'Node');

const $ = (s) => document.querySelector(s),
  main = $('#main');
const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs))
    if (v != null && v !== false)
      k === 'class'
        ? (n.className = v)
        : k.startsWith('on')
          ? n.addEventListener(k.slice(2), v)
          : n.setAttribute(k, v === true ? '' : v);
  n.append(...kids.flat().filter((k) => k != null && k !== false));
  return n;
};
const art = (box, inner) => {
  const t = document.createElement('template');
  t.innerHTML = `<svg aria-hidden="true" viewBox="${box}">${inner}</svg>`;
  return t.content.firstChild;
}; // fixed drawings only, never job data
const api = async (path, body) => {
  const r = await fetch(
      path,
      body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) },
    ),
    j = await r.json();
  if (!r.ok) throw new Error(j.error || 'Something went wrong. Try again.');
  return j;
};
const say = (t) => {
  $('#say').textContent = t;
};

let state = null,
  view = '',
  skew = 0,
  ask = { repo: '', code: '', step: 'repo' };
const jobs = new Map(),
  watching = new Set(); // full jobs by id; ids whose run was seen going, so its end is shown before the result
const here = () => /^#([a-f0-9]{10})$/.exec(location.hash)?.[1] || '';
const busyWith = (id) => state.running.some((r) => r.id === id);
const go = (id) => {
  location.hash = id;
};
const who = () => /^#@([A-Za-z0-9-]{1,39})$/.exec(location.hash)?.[1] || '';
// The visitor's GitHub name, kept in their own browser only.
const me = {
  get: () => {
    try {
      return JSON.parse(localStorage.getItem('me'));
    } catch {
      return null;
    }
  },
  set: (v) => {
    try {
      v ? localStorage.setItem('me', JSON.stringify(v)) : localStorage.removeItem('me');
    } catch {
      /* storage is off */
    }
  },
};
const clock = (t) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const seconds = (n) => `${n} second${n === 1 ? '' : 's'}`;
const shot = (j) => `/shots/${j.id}-alive.jpg?${encodeURIComponent(j.proof?.at || '')}`; // a new proof takes a new picture

// Two blades, a first life in grey and a second in yellow, that make an S. They turn while the lab is working. Each letter of the name is a little wider than the last.
const BLADE = 'M32 32 46 6C30 0 8 8 8 22c0 8 10 10 24 10z';
const logo = () => [
  art(
    '0 0 64 64',
    `<g stroke="#1b1c19" stroke-width="5" stroke-linejoin="round"><path fill="#b9bbb5" d="${BLADE}"/><path fill="#ffcf26" transform="rotate(180 32 32)" d="${BLADE}"/></g>`,
  ),
  el(
    'span',
    {},
    [...'Second Wind'].map((c, i) =>
      c === ' ' ? ' ' : el('span', { style: `font-stretch:${50 + i * 10}%;font-weight:${700 + i * 20}` }, c),
    ),
  ),
];
const bar = (home) =>
  el(
    'header',
    { class: 'bar wrap' },
    el('a', { class: 'mark', href: '#', 'aria-label': 'Second Wind, home' }, logo()),
    el(
      'nav',
      { 'aria-label': 'Page' },
      me.get() && !who() && el('a', { href: '#@' + me.get().login }, 'Yours'),
      home
        ? [el('a', { href: '#projects' }, 'Projects'), el('a', { href: '#proof', class: 'far' }, "How it's proven")]
        : el('a', { href: '#' }, 'All projects'),
    ),
  );

async function bringBack(j, button) {
  if (button) {
    button.disabled = true;
    button.textContent = 'Starting';
  }
  try {
    await api(`/api/jobs/${j.id}/replay`, {});
    watching.add(j.id);
    jobs.delete(j.id);
    view = '';
    if (here() === j.id) await tick();
    else go(j.id);
  } catch (e) {
    if (button) {
      button.disabled = false;
      button.textContent = e.message;
    }
    say(e.message);
  }
}

/* Home */
// The newest entry for each project, but a success is kept over a later failure.
function projects() {
  const seen = new Map();
  for (const j of state.jobs) {
    const o = seen.get(j.repo.full);
    if (!o || (j.status === 'revived' && o.status !== 'revived')) seen.set(j.repo.full, j);
  }
  return [...seen.values()];
}
const FIRST = ['BrowserQuest', 'openbadges-backpack', 'nodecellar', 'forum', 'mean', 'Node-Mayhem'];
const rank = (j) => (j.live ? -1 : FIRST.indexOf(j.repo.full.split('/')[1]) + 1 || 9);

function askForm(again) {
  const err = el('p', { class: 'err', role: 'alert' }),
    first = ask.step === 'repo';
  const input = first
    ? el('input', {
        id: 'ask',
        name: 'repo',
        type: 'text',
        autocapitalize: 'off',
        autocomplete: 'off',
        spellcheck: 'false',
        placeholder: 'your-name or owner/project',
        value: ask.repo,
        required: true,
        oninput: () => shape(),
      })
    : el('input', { id: 'ask', name: 'code', type: 'password', autocomplete: 'off', required: true });
  const button = el('button', { class: 'btn main' }, first ? 'Find my projects' : 'Start the rescue');
  // One box for both: a name finds that person's projects, an address goes straight to one.
  const name = () => /^(?:(?:https?:\/\/)?(?:www\.)?github\.com\/|@)?([A-Za-z0-9-]{1,39})\/?$/i.exec(input.value.trim())?.[1],
    idle = () => (!first ? 'Start the rescue' : !input.value.trim() || name() ? 'Find my projects' : 'Revive it');
  const tick =
    first &&
    state.canPr &&
    el(
      'label',
      { class: 'tick' },
      el('input', {
        type: 'checkbox',
        checked: !!ask.pr,
        onchange: (e) => {
          ask.pr = e.target.checked;
        },
      }),
      el('span', {}, 'If it works, send the owner a pull request with the fix (needs an access code)'),
    );
  const shape = () => {
    button.textContent = idle();
    if (tick) tick.hidden = idle() !== 'Revive it';
  };
  if (first) shape();
  const enter = () => {
    ask.step = 'code';
    again();
  };
  const send = async (code) => {
    button.disabled = true;
    button.textContent = 'Starting';
    try {
      const { id, known } = await api('/api/jobs', { repo: ask.repo, code, pr: !!(code && ask.pr) });
      ask = { repo: '', code, step: 'repo' };
      if (!known) watching.add(id);
      view = '';
      state = await api('/api/state');
      go(id);
    } catch (e) {
      button.disabled = false;
      button.textContent = idle();
      err.replaceChildren(e.message);
      if (/access code/.test(e.message)) {
        ask.code = '';
        if (first) err.append(' ', el('button', { type: 'button', class: 'link', onclick: enter }, 'Enter a code'));
      }
    }
  };
  return el(
    'form',
    {
      class: 'ask',
      onsubmit: (ev) => {
        ev.preventDefault();
        err.textContent = '';
        const v = input.value.trim();
        if (!first) return send(v);
        if (name()) return go('@' + name());
        if (!/^(https?:\/\/)?(www\.)?(github\.com\/)?[\w.-]+\/[\w.-]+/i.test(v)) {
          err.textContent =
            "That doesn't look like a GitHub address. Type your GitHub name, or an address that ends in owner/project.";
          input.focus();
          return;
        }
        ask.repo = v;
        if (ask.pr && !ask.code) return enter();
        send(ask.code);
      },
    },
    el(
      'label',
      { for: 'ask' },
      first
        ? 'Your GitHub name, or one repo'
        : `Access code for ${ask.repo.replace(/^(https?:\/\/)?(www\.)?github\.com\//i, '')}`,
    ),
    el('div', { class: 'field' }, input, button),
    err,
    tick,
    !first &&
      el(
        'p',
        { class: 'small' },
        ask.pr
          ? 'Pull requests go out from our GitHub account, so sending one needs a code. '
          : 'A code lifts the daily limits. ',
        el(
          'button',
          {
            type: 'button',
            class: 'link',
            onclick: () => {
              ask.step = 'repo';
              ask.pr = false;
              again();
            },
          },
          'Go back',
        ),
      ),
  );
}

function compare(j) {
  const box = el(
    'div',
    { class: 'cut' },
    el('pre', { 'aria-hidden': 'true' }, crashText(j.control?.log)),
    el('img', { src: shot(j), alt: `${short(j.repo.full)} running again` }),
    el('span', { class: 'tag' }, `On today's ${lang(j)}`),
    el('span', { class: 'tag now' }, 'After the rescue'),
    el(
      'i',
      { 'aria-hidden': 'true' },
      art(
        '0 0 24 24',
        '<path d="M9 6l-6 6 6 6M15 6l6 6-6 6" fill="none" stroke="#1b1c19" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>',
      ),
    ),
    el('input', {
      type: 'range',
      min: 0,
      max: 100,
      value: 42,
      'aria-label': 'Compare the crashed project with the revived one',
      oninput: (e) => box.style.setProperty('--at', e.target.value + '%'),
    }),
  );
  return el(
    'div',
    { class: 'col', style: 'gap:12px' },
    box,
    el(
      'p',
      { class: 'small' },
      `${short(j.repo.full)}, last touched in ${j.codeDate.slice(0, 4)}. Both sides are real. Drag to compare.`,
    ),
  );
}
const card = (j) =>
  el(
    'a',
    { class: 'card', href: '#' + j.id },
    el('span', { class: 'pic' }, el('img', { src: shot(j), alt: '', loading: 'lazy' })),
    el('span', { class: 'a' }, el('strong', {}, short(j.repo.full)), el('span', {}, j.codeDate?.slice(0, 4))),
    el(
      'span',
      { class: 'b' },
      el('span', {}, `Test: ${token(j.check?.name)}`),
      el('span', { class: `pill ${j.live ? 'on' : ''}` }, j.live ? 'Live now' : `Back in ${j.proof?.seconds}s`),
    ),
  );

const PROOF = [
  [
    'It rebuilds from nothing',
    'The machine is wiped, then one plain script does everything again. No agent is in the room.',
    '<rect x="2" y="18" width="150" height="92" rx="10" fill="#fbfbf8" stroke="#1b1c19" stroke-width="4"/><path d="M2 44h150" stroke="#1b1c19" stroke-width="4"/><path d="M176 64h34m-12-12 12 12-12 12" fill="none" stroke="#1b1c19" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><rect x="230" y="18" width="104" height="92" rx="10" fill="#1b1c19"/><path d="M248 46h46M248 64h66M248 82h34" stroke="#ffcf26" stroke-width="6" stroke-linecap="round"/>',
  ],
  [
    'A real browser uses it',
    'It types a made-up word, saves it, reloads the page and looks for that word. A page that merely opens is not enough.',
    '<rect x="2" y="18" width="210" height="92" rx="10" fill="#fbfbf8" stroke="#1b1c19" stroke-width="4"/><path d="M2 44h210" stroke="#1b1c19" stroke-width="4"/><path d="M22 66h96M22 88h60" stroke="#1b1c19" stroke-width="7" stroke-linecap="round"/><path d="M160 62l0 44 12-11 9 19 11-5-9-18 16-2z" fill="#1b1c19" stroke="#fbfbf8" stroke-width="3" stroke-linejoin="round"/>',
  ],
  [
    'The untouched copy fails',
    'The same test runs on your original code. If that passes too, it was never dead, and we tell you so.',
    '<rect x="2" y="18" width="130" height="92" rx="10" fill="#b9bbb5" stroke="#1b1c19" stroke-width="4"/><path d="M46 46l42 42M88 46 46 88" stroke="#1b1c19" stroke-width="8" stroke-linecap="round"/><rect x="160" y="18" width="130" height="92" rx="10" fill="#fbfbf8" stroke="#1b1c19" stroke-width="4"/><path d="M198 66l18 18 36-38" fill="none" stroke="#1b1c19" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>',
  ],
];
function home() {
  const all = projects(),
    back = all.filter((j) => j.status === 'revived').sort((a, b) => rank(a) - rank(b)),
    over = all.filter((j) => !['queued', 'running'].includes(j.status)),
    half = over.filter((j) => j.status === 'partial'),
    gone = over.filter((j) => !['revived', 'partial'].includes(j.status)),
    busy = state.running;
  const hero = back.find((j) => j.repo.full.endsWith(`/${FIRST[0]}`)) || back[0],
    old = hero,
    slot = el('div', {});
  const again = () => {
    slot.replaceChildren(askForm(again));
    slot.querySelector('input').focus();
  };
  slot.append(askForm(again));
  const split = el(
    'div',
    { class: `split wrap ${hero ? '' : 'alone'}` },
    el(
      'div',
      { class: 'col' },
      el('h1', {}, 'Get your dead side project running again'),
      el(
        'p',
        { class: 'lede' },
        'Your agent finds the web projects you left behind on GitHub, rebuilds the software they were written for, and gives you working links.',
      ),
      slot,
      old &&
        el(
          'p',
          {},
          'No old project handy? ',
          el(
            'button',
            { class: 'link', onclick: (e) => bringBack(old, e.currentTarget) },
            `Watch ${short(old.repo.full)}, from ${old.codeDate.slice(0, 4)}, come back`,
          ),
          ` in about ${old.proof.seconds} seconds.`,
        ),
    ),
  );
  if (hero) {
    const place = el('div', { class: 'cut' });
    split.append(place);
    load(hero.id)
      .then((j) => place.replaceWith(compare(j)))
      .catch(() => {});
  }
  const names = (list) =>
    list
      .flatMap((j, i) => [
        i && (i === list.length - 1 ? ' and ' : ', '),
        el('a', { class: 'strong', href: '#' + j.id }, short(j.repo.full)),
      ])
      .filter(Boolean);
  return [
    bar(true),
    el('section', { class: 'hero' }, split),
    el(
      'section',
      { class: 'white', id: 'projects' },
      el(
        'div',
        { class: 'wrap band col', style: 'gap:32px' },
        el(
          'div',
          { class: 'titled' },
          el('h2', {}, headline(over.length, back.length)),
          el(
            'p',
            {},
            busy.length
              ? [
                  'Right now: ',
                  busy
                    .flatMap((b, i) => [
                      i && ' and ',
                      el(
                        'a',
                        { class: 'strong', href: '#' + b.id },
                        `${b.kind === 'replay' ? 'bringing back' : 'rescuing'} ${short(b.repo)}`,
                      ),
                    ])
                    .filter(Boolean),
                  '. Watch it work.',
                ].flat()
              : back.length
                ? 'Pick one. The machine is wiped and the project is rebuilt while you watch, with no AI involved.'
                : 'Paste a repo above to rescue the first one.',
          ),
        ),
        back.length > 0 && el('div', { class: 'cards' }, back.map(card)),
        half.length > 0 && el('p', { class: 'also' }, 'Opening again, not yet proven to work: ', names(half), '.'),
        gone.length > 0 && el('p', { class: 'also' }, 'Not revived: ', names(gone), '. Open it to see why.'),
      ),
    ),
    el(
      'section',
      { class: 'yellow', id: 'proof' },
      el(
        'div',
        { class: 'wrap band col', style: 'gap:36px' },
        el(
          'div',
          { class: 'col', style: 'gap:14px' },
          el('h2', {}, "The agent doesn't get to say it's fixed"),
          el(
            'p',
            { class: 'lede' },
            'Agents like to announce success on a machine full of leftovers. Here a project only counts as alive when it passes all three of these.',
          ),
        ),
        el(
          'div',
          { class: 'three' },
          PROOF.map(([h, p, d]) => {
            const s = art('0 0 340 120', d);
            s.setAttribute('preserveAspectRatio', 'xMinYMid meet');
            return el('div', {}, s, el('h3', {}, h), el('p', {}, p));
          }),
        ),
      ),
    ),
    el(
      'section',
      { class: 'dark' },
      el(
        'div',
        { class: 'wrap band leave' },
        el('h2', {}, 'You leave with three things'),
        el(
          'dl',
          {},
          [
            ['A link that opens', 'Send it to whoever asked about that project on your CV.'],
            ['recover.sh', 'One readable script that rebuilds the project on any blank 64-bit Linux machine.'],
            ['Every edit, listed', "Most projects need few or none. Repairs stay small: the agent can't rewrite your code."],
          ].map(([t, d]) => el('div', {}, el('dt', {}, t), el('dd', {}, d))),
        ),
      ),
      el(
        'footer',
        { class: 'wrap foot' },
        el(
          'p',
          {},
          el('a', { href: 'https://github.com/Akinbola247/second-wind' }, 'Read the code on GitHub'),
          '. ',
          'For public GitHub repos of Node, Python, Ruby and PHP web projects. Runs on three ',
          el('a', { href: 'https://fly.io/sprites' }, 'Fly.io Sprites'),
          ': one that thinks and holds no keys, and two that are wiped before every attempt.',
        ),
      ),
    ),
  ];
}

/* One person's old projects */
const found = new Map(); // answers by lower-case name
// What the search picked, then anything of theirs that was already submitted.
const theirs = (p) => {
  const l = p.projects.map((x) => ({ ...x, job: jobOf(x.full) }));
  return [
    ...l,
    ...projects()
      .filter((j) => j.repo.full.toLowerCase().startsWith(`${p.login.toLowerCase()}/`) && !l.some((x) => x.job === j))
      .map((j) => ({ full: j.repo.full, date: j.codeDate || j.repo.date, about: '', kind: '', stack: [], signs: [], job: j })),
  ];
};
const jobOf = (full) => projects().find((j) => j.repo.full.toLowerCase() === full.toLowerCase());
function personPage(p) {
  const name = p.name.split(/\s+/)[0] || p.login,
    mine = theirs(p),
    back = mine.filter((x) => x.job?.status === 'revived').length,
    n = mine.length,
    left = mine.filter((x) => !x.job).length,
    night = p.plan || mine.some((x) => x.job?.night && ['queued', 'running'].includes(x.job.status));
  const say1 = (x) =>
    [
      `${x.kind ? `${[x.kind, ...x.stack].join(', ')}. ` : ''}Last touched ${monthYear(x.date)}.`,
      x.signs.length ? `${cap(x.signs[0])}.` : '',
    ]
      .filter(Boolean)
      .join(' ');
  const act = (x, main) => {
    const s = x.job?.status,
      err = el('span', { class: 'err', role: 'alert' });
    if (s === 'partial') return el('a', { class: 'btn', href: '#' + x.job.id }, 'It opens again');
    if (s === 'revived') return el('a', { class: 'btn sun', href: '#' + x.job.id }, 'See it running');
    if (['queued', 'running'].includes(s))
      return el(
        'a',
        { class: 'btn', href: '#' + x.job.id },
        x.job.asIs ? 'It still opens' : x.job.waitUntil ? 'Waiting its turn' : 'Watch the rescue',
      );
    const b = el(
      'button',
      {
        class: `btn ${main ? 'main' : ''}`,
        'aria-label': `Revive ${short(x.full)}`,
        onclick: async () => {
          b.disabled = true;
          b.textContent = 'Starting';
          err.textContent = '';
          try {
            const { id, known } = await api('/api/jobs', { repo: x.full, code: ask.code });
            if (!known) watching.add(id);
            state = await api('/api/state');
            go(id);
          } catch (e) {
            b.disabled = false;
            b.textContent = 'Revive it';
            err.textContent = e.message;
          }
        },
      },
      s ? 'Try again' : 'Revive it',
    );
    return el('span', { class: 'act' }, b, err);
  };
  const next = mine.find((x) => !x.job),
    rest = mine.filter((x) => x !== next);
  const top = el(
    'div',
    { class: 'col' },
    el('p', { class: 'strong' }, el('a', { href: `https://github.com/${p.login}` }, `github.com/${p.login}`)),
    el(
      'h1',
      {},
      n
        ? `Hi ${name}. You left ${n === 1 ? 'a project' : `${count(n)} projects`} behind`
        : `Hi ${name}. Nothing here needs saving`,
    ),
    el(
      'p',
      { class: 'lede' },
      n
        ? `Your agent went through your ${p.repos} public repos and picked out the web projects you haven't touched for a while. The ones most likely to be broken come first.${back ? ` ${cap(count(back))} ${back === 1 ? 'is' : 'are'} already back.` : ''}`
        : p.repos
          ? `Your agent looked through your ${p.repos} public repos and found no web project in Node, Python, Ruby or PHP that has been left alone for six months.`
          : 'There are no public repos of your own on this account yet.',
    ),
    el(
      'div',
      { class: 'row', style: 'gap:8px 24px' },
      el('a', { class: 'strong', href: '#' }, 'Paste a repo instead'),
      me.get()?.login === p.login &&
        el(
          'button',
          {
            class: 'link',
            onclick: () => {
              me.set(null);
              go('');
            },
          },
          'Forget my name',
        ),
    ),
  );
  return [
    bar(),
    el(
      'section',
      { class: `wrap ${next ? 'top' : 'top one'}` },
      top,
      next &&
        el(
          'div',
          { class: 'pick' },
          el('p', { class: 'strong' }, 'Start with this one'),
          el('h2', {}, short(next.full)),
          next.about && el('p', {}, next.about),
          el('p', {}, say1(next)),
          act(next, true),
          left > 1 && !night && all(p, left),
        ),
    ),
    night &&
      el(
        'section',
        { class: 'dark' },
        el(
          'div',
          { class: 'wrap band col', style: 'gap:10px;padding-top:36px;padding-bottom:36px' },
          el('h2', { class: 'mid' }, 'Your agent is working through the list'),
          el(
            'p',
            {},
            'It takes up to three a night, even with this page closed. Come back to this address in the morning to see how it went.',
          ),
        ),
      ),
    news(mine),
    rest.length > 0 &&
      el(
        'section',
        { class: 'white' },
        el(
          'div',
          { class: 'wrap band col', style: 'gap:28px' },
          el('h2', {}, next ? 'Then these' : 'Your projects'),
          el(
            'ul',
            { class: 'mine' },
            rest.map((x) => el('li', {}, el('div', {}, el('h3', {}, short(x.full)), el('p', {}, say1(x))), act(x))),
          ),
          el(
            'p',
            { class: 'small' },
            'You can start three rescues a day. Forks, plain HTML pages and other languages are left out.',
          ),
        ),
      ),
  ];
}
// The whole list, a few a night, with nobody watching.
function all(p, left) {
  const err = el('p', { class: 'err', role: 'alert' }),
    b = el(
      'button',
      {
        class: 'btn',
        onclick: async () => {
          b.disabled = true;
          b.textContent = 'Starting';
          err.textContent = '';
          try {
            found.set(p.login.toLowerCase(), await api(`/api/people/${p.login}/all`, {}));
            state = await api('/api/state');
            view = '';
            paint();
            scrollTo(0, 0);
            say('Your agent is working through the list');
          } catch (e) {
            b.disabled = false;
            b.textContent = 'Bring them all back while I sleep';
            err.textContent = e.message;
          }
        },
      },
      'Bring them all back while I sleep',
    );
  return el(
    'div',
    { class: 'act' },
    b,
    el('span', { class: 'small' }, `Your agent works through all ${count(left)}, up to three a night. You don't have to stay.`),
    err,
  );
}
// What finished since this browser last looked. The moment is read once, so the news stays put while the page is open.
let since = null;
function news(mine) {
  if (since === null) {
    since = Number(me.get()?.seen) || Date.now();
    if (me.get()) me.set({ ...me.get(), seen: Date.now() });
  }
  const done = mine.filter((x) => x.job?.doneAt > since);
  if (!done.length) return null;
  return el(
    'section',
    { class: 'yellow' },
    el(
      'div',
      { class: 'wrap band col', style: 'gap:20px' },
      el('h2', {}, 'While you were away'),
      el(
        'ul',
        { class: 'mine news' },
        done.map((x) =>
          el(
            'li',
            {},
            el('p', {}, report(x.job)),
            el('a', { class: 'btn', href: '#' + x.job.id }, x.job.status === 'revived' ? 'See it running' : 'See what happened'),
          ),
        ),
      ),
    ),
  );
}
async function person(name) {
  const key = name.toLowerCase();
  let p = found.get(key);
  if (!p) {
    if (view !== 'seek' + key) {
      view = 'seek' + key;
      main.replaceChildren(
        bar(),
        el(
          'section',
          { class: 'wrap top one' },
          el(
            'div',
            { class: 'col' },
            el('h1', {}, `Looking through ${name}'s old projects`),
            el('p', { class: 'beat' }, 'Reading what each one was built with'),
          ),
        ),
      );
      say(`Looking through ${name}'s projects`);
    }
    try {
      p = await api(`/api/people/${name}`);
    } catch (e) {
      if (who() === name) {
        view = 'lost' + key;
        lastScreen = '@' + key;
        main.replaceChildren(
          bar(),
          el(
            'section',
            { class: 'wrap top one' },
            el(
              'div',
              { class: 'col' },
              el('h1', {}, "We couldn't look that up"),
              el('p', { class: 'lede' }, e.message),
              el('div', { class: 'row' }, el('a', { class: 'btn main', href: '#' }, 'Try another name')),
            ),
          ),
        );
      }
      return;
    }
    found.set(key, p);
    me.set({ ...(me.get()?.login === p.login && me.get()), login: p.login, name: p.name });
  }
  if (who() === name) paint();
}

/* While a rescue or a replay runs */
const factList = (list, few) =>
  el(
    'dl',
    { class: `facts ${few ? 'few' : ''}` },
    list.map(([t, d]) =>
      el(
        'div',
        {},
        el('dt', {}, t),
        d &&
          el(
            'dd',
            {},
            Array.isArray(d)
              ? el(
                  'ul',
                  {},
                  d.map((x) => el('li', {}, x)),
                )
              : d,
          ),
      ),
    ),
  );
const logText = (ev) =>
  ev
    .map(
      (e) =>
        `${String(Math.round(e.t / 1000)).padStart(4)}s  ${token(plain(e.text))}${e.fixes?.length ? e.fixes.map((f) => `\n         - ${f}`).join('') : ''}`,
    )
    .join('\n');
const STAGES = {
  rescue: ['Look at it as it was left', 'Repair it', 'Prove it on a blank machine', 'Hand it over'],
  replay: ['Wipe the machine', 'Rebuild it from the script', 'Use it in a browser', 'Hand it over'],
};
function rescue(j) {
  const kind = j.run?.finished === false || j.run?.events?.length ? j.run.kind : 'rescue',
    h1 = el('h1'),
    now = el('p', { class: 'lede' }),
    foot = el('div', { class: 'row', style: 'gap:12px 24px;padding-top:8px' }),
    ground = el('section', { class: 'ground' }),
    stages = el('ol', { class: 'stages wrap' });
  const list = el('ol', { class: 'tries' }),
    needs = el('div'),
    log = el('pre', { class: 'log', hidden: true, tabindex: 0, 'aria-label': 'Full log' }),
    clk = el('p', { class: 'beat' });
  const toggle = el(
    'button',
    {
      class: 'btn',
      'aria-expanded': 'false',
      onclick: () => {
        log.hidden = !log.hidden;
        toggle.textContent = log.hidden ? 'Show the full log' : 'Hide the full log';
        toggle.setAttribute('aria-expanded', String(!log.hidden));
        log.scrollTop = log.scrollHeight;
      },
    },
    'Show the full log',
  );
  ground.append(
    bar(),
    el(
      'div',
      { class: 'wrap col' },
      el(
        'p',
        { class: 'strong' },
        el('a', { href: `https://github.com/${j.repo.full}` }, j.repo.full),
        j.codeDate ? `, last touched ${monthYear(j.codeDate)}` : '',
      ),
      h1,
      now,
      foot,
    ),
  );
  let at = -1,
    drawn = -1;
  const draw = (job) => {
    const run = job.run,
      ev = run?.events || [],
      last = ev.at(-1);
    const elapsed = run ? (run.finished ? last.t : Math.max(last?.t || 0, Date.now() + skew - run.startedAt)) / 1000 : 0,
      m = moment(job, job.status === 'queued' ? null : run, elapsed);
    ground.style.setProperty('--fill', m.fill);
    if (h1.textContent !== m.title) {
      h1.textContent = m.title;
      say(m.title);
    }
    now.textContent = m.now;
    if (m.at === 4) {
      if (at !== 4)
        foot.replaceChildren(
          (job.live &&
            job.liveUrl &&
            el('a', { class: 'btn main', href: job.liveUrl, target: '_blank', rel: 'noopener' }, 'Open the app')) ||
            '',
          el(
            'button',
            {
              class: `btn ${job.live ? '' : 'main'}`,
              onclick: () => {
                watching.delete(job.id);
                view = '';
                paint();
                scrollTo(0, 0);
                main.focus();
              },
            },
            last?.ok ? 'See the proof' : 'See what happened',
          ),
        );
    } else {
      if (!clk.isConnected)
        foot.replaceChildren(
          ...(job.asIs && job.liveUrl
            ? [el('a', { class: 'btn main', href: job.liveUrl, target: '_blank', rel: 'noopener' }, 'Open it as it is')]
            : []),
          clk,
        );
      const s = Math.round(elapsed);
      clk.textContent = !ev.length
        ? 'Waiting'
        : kind === 'replay'
          ? `${seconds(s)} in`
          : `${s < 90 ? seconds(s) : `${Math.round(s / 60)} minutes`} in. Small projects take 3 to 10 minutes, big ones up to 40.`;
    }
    if (m.at !== at) {
      at = m.at;
      stages.replaceChildren(
        ...STAGES[kind].map((t, i) =>
          el(
            'li',
            { class: i < at ? 'was' : i === at ? 'is' : '', 'aria-current': i === at ? 'step' : null },
            art('0 0 26 26', '<circle cx="13" cy="13" r="11"/><path d="M8 13.5l3.500 3.500 7-7.500"/>'),
            el('span', {}, t),
          ),
        ),
      );
    }
    if (ev.length !== drawn) {
      drawn = ev.length;
      const stick = log.scrollHeight - log.scrollTop - log.clientHeight < 60;
      log.textContent = logText(ev);
      if (stick) log.scrollTop = log.scrollHeight;
      if (kind === 'rescue') {
        const t = tries(ev);
        list.replaceChildren(
          ...(t.length
            ? t.map((x) =>
                el(
                  'li',
                  { class: x.now ? 'now' : '' },
                  el('span', { class: 'n' }, String(x.n)),
                  el('div', {}, el('strong', {}, x.idea), el('span', {}, x.learned)),
                ),
              )
            : [
                el(
                  'li',
                  { class: 'now' },
                  el('span', { class: 'n' }, '1'),
                  el('div', {}, el('strong', {}, 'Nothing tried yet'), el('span', {}, 'It looks and reads first.')),
                ),
              ]),
        );
        const f = facts({ ...job, status: '' }, ev);
        needs.replaceChildren(f.length ? factList(f, true) : el('p', {}, 'Still finding out.'));
      }
    }
  };
  const other =
    kind === 'rescue' &&
    projects()
      .filter((p) => p.status === 'revived' && p.id !== j.id)
      .sort((a, b) => rank(a) - rank(b))[0];
  const body =
    kind === 'rescue'
      ? el(
          'div',
          { class: 'wrap duo' },
          el('div', { class: 'col' }, el('h2', {}, 'What the agent has tried'), list, el('div', {}, toggle), log),
          el(
            'div',
            { class: 'col', style: 'gap:32px' },
            el('div', { class: 'col', style: 'gap:10px' }, el('h2', {}, 'What it seems to need'), needs),
            el(
              'div',
              { class: 'box' },
              el('strong', {}, 'You can close this page'),
              el('span', {}, 'The rescue carries on without you. Come back to this address for the result.'),
              other && el('a', { class: 'strong', href: '#' + other.id }, 'Look at a finished rescue meanwhile'),
            ),
          ),
        )
      : el(
          'div',
          { class: 'wrap band col' },
          el('h2', { class: 'mid' }, 'The script that rebuilds it'),
          script(j),
          el('div', {}, toggle),
          log,
        );
  draw(j);
  return Object.assign([ground, el('section', { class: 'dark' }, stages), el('section', { class: 'white' }, body)], { draw });
}
function script(j) {
  const box = el('pre', { class: 'script', tabindex: 0, 'aria-label': 'recover.sh' }, 'Loading recover.sh');
  fetch(`/api/jobs/${j.id}/recover.sh`)
    .then((r) => (r.ok ? r.text() : Promise.reject()))
    .then(
      (t) => {
        box.textContent = t;
      },
      () => {
        box.textContent = 'recover.sh could not be loaded. Reload the page to try again.';
      },
    );
  return box;
}

/* Results */
const TICK = '<path d="M5 12.500l4.500 4.500L19 7"/>',
  CROSS = '<path d="M6 6l12 12M18 6 6 18"/>';
const marks = (list) =>
  el(
    'ol',
    {},
    list.map((x) =>
      el(
        'li',
        {},
        art('0 0 24 24', x.ok ? TICK : CROSS),
        el('span', {}, el('span', { class: 'sr' }, x.ok ? 'Passed: ' : 'Failed: '), x.text),
      ),
    ),
  );
const story = (j) => {
  const t = tries(j.story || []).reverse();
  return (
    t.length > 0 &&
    el(
      'details',
      {},
      el(
        'summary',
        {},
        `${j.status === 'revived' ? 'How the agent got there' : 'What the agent tried'}, in ${count(t.length)} ${t.length === 1 ? 'try' : 'tries'}`,
      ),
      el(
        'ol',
        { class: 'steps' },
        t.map((x) => el('li', {}, el('strong', {}, x.idea), el('br'), x.learned)),
      ),
    )
  );
};
const agentWork = (j) => {
  const t = tries(j.story || []).reverse();
  return (
    j.story?.length > 0 &&
    el(
      'section',
      { class: 'yellow' },
      el(
        'div',
        { class: 'wrap band col', style: 'gap:28px' },
        el('h2', {}, 'What the agent did'),
        el('p', { class: 'lede' }, work(j.story)),
        t.length > 0 &&
          el(
            'ol',
            { class: 'did' },
            t.map((x) =>
              el(
                'li',
                {},
                el('span', { class: 'n' }, String(x.n)),
                el('div', {}, el('strong', {}, x.idea), el('span', {}, x.learned)),
              ),
            ),
          ),
      ),
    )
  );
};
const share = (j) => {
  const text = `${short(j.repo.full)}, last touched in ${j.codeDate?.slice(0, 4)}, runs again. Second Wind rebuilt it from a blank machine in ${j.proof.seconds} seconds.`,
    url = `${location.origin}/p/${j.id}`;
  const to = (name, href) => el('a', { class: 'strong', href, target: '_blank', rel: 'noopener' }, name);
  return el(
    'p',
    {},
    "Tell people it's back: ",
    to('X', `https://x.com/intent/post?${new URLSearchParams({ text, url })}`),
    ', ',
    to('Bluesky', `https://bsky.app/intent/compose?${new URLSearchParams({ text: `${text} ${url}` })}`),
    ' or ',
    to('LinkedIn', `https://www.linkedin.com/sharing/share-offsite/?${new URLSearchParams({ url })}`),
    '.',
  );
};
const fullLog = (j) =>
  j.story?.length > 0 &&
  el('details', {}, el('summary', {}, 'Read the full log'), el('pre', { class: 'log', tabindex: 0 }, logText(j.story)));

const KEPT = {
  archived: "This project is archived, so it can't take pull requests. The script is in a fork instead.",
  closed: "This project doesn't take pull requests from outside. The script is in a fork instead.",
  refused: "GitHub didn't accept the pull request. The script is in a fork instead.",
};
function pullRequest(j) {
  if (!j.canPr && j.pr?.state !== 'done') return null;
  const slot = el('div', { class: 'col', style: 'gap:10px' });
  const done = (pr) =>
    slot.replaceChildren(
      el(
        'div',
        {},
        el(
          'a',
          { class: 'btn', href: pr.url, target: '_blank', rel: 'noopener' },
          pr.kind === 'pull' ? 'See the pull request' : 'See the fork',
        ),
      ),
      pr.kind === 'pull' ? '' : el('p', { class: 'small' }, KEPT[pr.why] || KEPT.refused),
    );
  const wait = async () => {
    const note = el('p', { role: 'status' }, 'Starting');
    slot.replaceChildren(note);
    for (let lost = 0; lost < 5;) {
      try {
        const { pr } = await api(`/api/jobs/${j.id}`);
        lost = 0;
        if (pr.state === 'done') {
          say(pr.kind === 'pull' ? 'Pull request opened' : 'Script saved in a fork');
          return done(pr);
        }
        if (pr.state === 'failed') return start(pr.error);
        if (note.textContent !== pr.step) note.textContent = pr.step;
      } catch {
        lost++;
      }
      await new Promise((ok) => setTimeout(ok, 1500));
    }
    start('The connection was lost. Reload the page to see how it went.');
  };
  const form = () => {
    const err = el('p', { class: 'err', role: 'alert' }),
      input = el('input', {
        id: 'pr-code',
        type: 'password',
        autocomplete: 'off',
        required: true,
        value: ask.code,
        'aria-describedby': 'pr-what',
      }),
      b = el('button', { class: 'btn main' }, 'Send it');
    slot.replaceChildren(
      el(
        'form',
        {
          class: 'ask',
          onsubmit: async (ev) => {
            ev.preventDefault();
            b.disabled = true;
            err.textContent = '';
            try {
              await api(`/api/jobs/${j.id}/pr`, { code: input.value });
              await wait();
            } catch (e) {
              err.textContent = e.message;
              b.disabled = false;
            }
          },
        },
        el(
          'p',
          { id: 'pr-what' },
          `This offers recover.sh to ${j.repo.full} on GitHub, where everyone can see it, and its owner is notified. If the repo isn't yours, it goes through a fork.`,
        ),
        el('label', { for: 'pr-code' }, 'Access code'),
        el('div', { class: 'field' }, input, b),
        err,
      ),
    );
    input.focus();
  };
  const start = (error) =>
    slot.replaceChildren(
      el('div', {}, el('button', { class: 'btn', onclick: form }, error ? 'Try the pull request again' : 'Open a pull request')),
      error ? el('p', { class: 'err', role: 'alert' }, error) : '',
    );
  if (j.pr?.state === 'done') done(j.pr);
  else if (j.pr?.state === 'working') wait();
  else start(j.pr?.error);
  return slot;
}
function revived(j) {
  const name = short(j.repo.full),
    p = j.proof,
    c = copies(j),
    crash = j.control?.log && crashText(j.control.log),
    busy = busyWith(j.id),
    half = j.status === 'partial';
  const open = () =>
    j.live && j.liveUrl
      ? el('a', { class: 'btn main', href: j.liveUrl, target: '_blank', rel: 'noopener' }, 'Open the app')
      : el('button', { class: 'btn main', disabled: busy, onclick: (e) => bringBack(j, e.currentTarget) }, 'Bring it back');
  const copy = () => {
    const b = el(
      'button',
      {
        class: 'btn',
        onclick: async () => {
          try {
            await navigator.clipboard.writeText(`${location.origin}/p/${j.id}`);
            b.textContent = 'Link copied';
            say('Link copied');
          } catch {
            b.textContent = 'Copy it from the address bar';
          }
        },
      },
      'Copy link',
    );
    return b;
  };
  const picture = el(
    'figure',
    { class: 'shot' },
    el('figcaption', {}, el('span', {}, 'Taken by the browser that tested it'), el('span', {}, day(p.at))),
    el('img', { src: shot(j), alt: `${name} running again` }),
  );
  return [
    el(
      'div',
      { class: half ? '' : 'yellow' },
      bar(),
      el(
        'section',
        { class: 'wrap top' },
        el(
          'div',
          { class: 'col' },
          el(
            'p',
            { class: 'strong' },
            el('a', { href: `https://github.com/${j.repo.full}` }, j.repo.full),
            `, last touched ${monthYear(j.codeDate)}`,
          ),
          el('h1', {}, half ? `${name} opens again` : `${name} is alive`),
          half &&
            el(
              'p',
              { class: 'strong' },
              j.waitUntil
                ? `Nobody has shown yet that it works. The free AI models are used up for today, so the agent carries on by itself after ${clock(j.waitUntil)}.`
                : `The agent couldn't show that it works${j.attempts ? `, in ${count(j.attempts)} ${j.attempts === 1 ? 'try' : 'tries'}` : ''}, so this doesn't count as revived. The link and the script are yours all the same.`,
            ),
          el('p', { class: 'lede' }, `Rebuilt from a blank machine in ${seconds(p.seconds)}. ${edits(p)}`),
          p.bare?.length > 0 &&
            el(
              'p',
              {},
              `It works, but looks plain: ${p.bare.join(', ')} ${p.bare.length > 1 ? 'were' : 'was'} never committed to the repo.`,
            ),
          el('div', { class: 'row acts' }, open(), copy()),
          el(
            'p',
            { class: 'small' },
            j.live
              ? 'This link works until the machine is needed for another project.'
              : `This one has been put away to make room for others. Bringing it back takes about ${seconds(p.seconds)}, with no AI involved.`,
          ),
        ),
        picture,
      ),
    ),
    el(
      'section',
      { class: 'white' },
      el(
        'div',
        { class: 'wrap band col', style: 'gap:32px' },
        el(
          'div',
          { class: 'col', style: 'gap:10px' },
          el('h2', {}, 'Same test, two copies'),
          el('p', {}, `${token(j.check.name).replace(/\.?$/, '.')} ${meaning(j)}`),
        ),
        el(
          'div',
          { class: 'copies' },
          el(
            'div',
            { class: 'copy' },
            el('strong', {}, `The code as it was left, on today's ${lang(j)}`),
            marks(c.left),
            crash && el('pre', { class: 'err-box', tabindex: 0 }, crash.split('\n').slice(0, 7).join('\n')),
          ),
          el('div', { class: 'copy yellow' }, el('strong', {}, 'After the rescue, on a machine wiped blank'), marks(c.right)),
        ),
      ),
    ),
    agentWork(j),
    el(
      'section',
      {},
      el(
        'div',
        { class: 'wrap band half' },
        el(
          'div',
          { class: 'col' },
          el('h2', {}, 'What it needed'),
          factList(facts(j)),
          p.changed.length > 0 &&
            el(
              'details',
              {},
              el('summary', {}, `Files added or changed: ${p.changed.length}`),
              el(
                'pre',
                { class: 'log', tabindex: 0 },
                [p.changed.map((x) => `${/^\s*(\?\?|A)/.test(x) ? 'added  ' : 'changed'}  ${x.slice(3)}`).join('\n'), p.patch]
                  .filter(Boolean)
                  .join('\n\n'),
              ),
            ),
          fullLog(j),
        ),
        el(
          'div',
          { class: 'col' },
          el('h2', {}, 'Keep it'),
          script(j),
          el('p', {}, 'This script is all it takes. Use a throwaway Linux machine: software this old has known security holes.'),
          el(
            'div',
            { class: 'row' },
            el('a', { class: 'btn main', href: `/api/jobs/${j.id}/recover.sh`, download: 'recover.sh' }, 'Get recover.sh'),
            !half && pullRequest(j),
          ),
          !half && share(j),
        ),
      ),
    ),
    el(
      'section',
      { class: 'dark docked' },
      el(
        'div',
        { class: 'wrap cta' },
        el('h2', { class: 'mid' }, 'Got one of your own?'),
        el('a', { class: 'btn sun', href: '#' }, 'Revive a project'),
      ),
    ),
    el('div', { class: 'dock' }, open(), copy()),
  ];
}

function notRevived(j) {
  const name = short(j.repo.full),
    fine = j.status === 'alive',
    noList = /package\.json/.test(j.reason || ''),
    n = j.attempts || 0,
    log = j.lastLog || j.found?.log;
  const help = [
    [
      "If it's your repo",
      noList
        ? 'Add a package.json that lists the packages your code loads, push it, and try again.'
        : 'The full log shows where it stopped. Fix that in the repo, push it, and try again.',
    ],
    ["If it isn't", 'Show its owner the full log. It names the step that stopped, which is usually the hard part to find.'],
    [
      "What we can't fix",
      'Projects that depend on an outside service that has shut down, and projects in languages other than JavaScript, Python, Ruby and PHP.',
    ],
  ];
  return [
    bar(),
    el(
      'section',
      { class: 'wrap top' },
      el(
        'div',
        { class: 'col' },
        el(
          'p',
          { class: 'strong' },
          el('a', { href: `https://github.com/${j.repo.full}` }, j.repo.full),
          j.codeDate ? `, last touched ${monthYear(j.codeDate)}` : '',
        ),
        el('h1', {}, fine ? `${name} was never dead` : `We couldn't revive ${name}`),
        el(
          'p',
          { class: 'lede' },
          fine
            ? "The untouched code passes the same test on today's software, so there was nothing to repair."
            : `${n > 1 ? `The agent tried ${count(n)} times. ${closest(j.story || []) ? `The closest it got: ${closest(j.story).replace(/^./, (c) => c.toLowerCase())}` : j.reason}` : token(j.reason || 'It stopped before it could be repaired.').replace(/\.?$/, '.')}`,
        ),
        el(
          'div',
          { class: 'row' },
          !fine &&
            el(
              'button',
              {
                class: 'btn main',
                onclick: () => {
                  ask = { ...ask, repo: `github.com/${j.repo.full}`, step: 'repo' };
                  go('');
                },
              },
              'Try again',
            ),
          el('a', { class: `btn ${fine ? 'main' : ''}`, href: '#' }, 'Pick another project'),
        ),
      ),
      log
        ? el(
            'pre',
            { class: 'err-box', tabindex: 0, style: 'padding:26px 28px;border-radius:14px' },
            crashText(log).split('\n').slice(0, 7).join('\n'),
          )
        : el('div'),
    ),
    el(
      'section',
      { class: 'white' },
      el(
        'div',
        { class: 'wrap band col', style: 'gap:28px' },
        !fine && [
          el('h2', {}, 'What would help'),
          el(
            'div',
            { class: 'three lined' },
            help.map(([t, d]) => el('div', {}, el('h3', {}, t), el('p', {}, d))),
          ),
        ],
        story(j),
        fullLog(j),
      ),
    ),
  ];
}

/* Drawing: a screen is built once and only rebuilt when what it shows has changed. */
let live = null,
  lastScreen = '';
async function load(id) {
  const j = await api(`/api/jobs/${id}`);
  jobs.set(id, j);
  return j;
}
function paint() {
  if (!state) return;
  document.body.classList.toggle('busy', state.running.length > 0);
  const id = here(),
    j = id && jobs.get(id),
    whose = who().toLowerCase(),
    p = found.get(whose);
  let key,
    make,
    title = 'Second Wind: get your dead side project running again';
  if ((id && !j) || (whose && !p)) return;
  if (whose) {
    key = '@' + whose + JSON.stringify([!!p.plan, theirs(p).map((x) => x.job && [x.job.id, x.job.status, !!x.job.waitUntil])]);
    make = () => personPage(p);
    title = `${p.login}'s old projects | Second Wind`;
  } else if (!id) {
    key =
      'home' +
      JSON.stringify([state.jobs.map((x) => [x.id, x.status, x.live, x.proof?.seconds]), state.running.map((x) => x.id)]);
    make = home;
    if (view && lastScreen === 'home' && main.contains(document.activeElement) && document.activeElement.matches('input,button'))
      return;
  } // don't redraw under someone's hands
  else {
    const going = ['queued', 'running'].includes(j.status) || (j.run && !j.run.finished && !j.waitUntil) || busyWith(id);
    if (going) watching.add(id);
    const screen =
      going || (watching.has(id) && j.run?.finished) ? 'rescue' : ['revived', 'partial'].includes(j.status) ? 'revived' : 'not';
    if (screen !== 'rescue') watching.delete(id);
    key =
      screen +
      id +
      (screen === 'rescue'
        ? (j.run?.kind || '') + !!j.asIs + !!j.live
        : JSON.stringify([j.live, j.proof?.at, j.pr, j.status, busyWith(id)]));
    make = () => ({ rescue, revived, not: notRevived })[screen](j);
    title = `${short(j.repo.full)}: ${screen === 'rescue' ? 'in progress' : screen === 'revived' ? (j.status === 'partial' ? 'opens again' : 'alive') : 'not revived'} | Second Wind`;
  }
  if (key === view) {
    live?.(j);
    return;
  }
  const parts = make(),
    screen = id || (whose ? '@' + whose : 'home'),
    moved = lastScreen && lastScreen !== screen;
  live = parts.draw || null;
  view = key;
  main.replaceChildren(...parts.filter(Boolean));
  document.title = title;
  if (moved) {
    scrollTo(0, 0);
    main.focus({ preventScroll: true });
  }
  lastScreen = screen;
}
async function tick() {
  try {
    state = await api('/api/state');
    if (state.now) skew = state.now - Date.now();
    const id = here();
    if (id) {
      try {
        await load(id);
      } catch (e) {
        if (/No such/.test(e.message)) {
          location.hash = '';
          return;
        }
        throw e;
      }
    }
    if (who() && !found.has(who().toLowerCase())) {
      if (!view.startsWith('seek') && !view.startsWith('lost' + who().toLowerCase())) await person(who());
      return;
    }
    paint();
  } catch {
    if (!view) main.replaceChildren(el('p', { class: 'wait' }, "Can't reach the machine right now. Trying again."));
  }
}
addEventListener('hashchange', async () => {
  if (/^#(projects|proof)$/.test(location.hash)) {
    if (lastScreen !== 'home') paint();
    $(location.hash)?.scrollIntoView();
    return;
  }
  paint();
  await tick();
});
(async function loop() {
  await tick();
  setTimeout(loop, state?.running.length || !state ? 1500 : 12000);
})();
