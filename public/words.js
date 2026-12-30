// Turns a job's raw data into the words the page shows. No page access here, so the tests can run it.
const MONTHS = 'January February March April May June July August September October November December'.split(' ');
export const day = (d) => {
  const [y, m, n] = String(d || '')
    .slice(0, 10)
    .split('-');
  return n ? `${+n} ${MONTHS[m - 1]} ${y}` : String(d || '');
};
export const monthYear = (d) => day(d).split(' ').slice(1).join(' ');
export const token = (t) =>
  String(t ?? '')
    .replaceAll('{{token}}', 'a one-off word')
    .replace(/\bwind[a-z0-9]{6}\b/g, 'the one-off word');
export const plain = (t) => String(t ?? '').replace(/\u001b?\[\d*m/g, '');
export const count = (n) =>
  ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'][n] ?? String(n);
export const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '');
const cut = (s, n) => (s.length > n ? s.slice(0, n).replace(/\s+\S*$/, '') + '…' : s);
const dates = (s) => s.replace(/\d{4}-\d\d-\d\d/g, day);

// Some repos are named after everything they use. Headings keep the part that says what it is.
const FILLER = /^(node(\.?js)?|socket\.?io|express(js)?|with|and|based|using|in|a|the)$/i;
export const short = (full) => {
  const name = full.split('/').pop();
  if (name.length <= 26) return name;
  const kept = name
    .split('-')
    .filter((w) => w && !FILLER.test(w))
    .join('-');
  return kept || name;
};

export const headline = (tried, back) =>
  !tried
    ? 'No projects yet'
    : back === 0
      ? `None of the ${count(tried)} projects we tried came back`
      : back === tried
        ? `All ${count(tried)} projects we tried came back`
        : `${cap(count(back))} of the ${count(tried)} projects we tried came back`;

export const step = (s) => {
  if (s.say && 'js' in s) return s.say;
  const who = s.as && s.as !== 'a' ? 'As a second person, ' : '';
  const line =
    'open' in s
      ? s.open === '/'
        ? 'open the page'
        : `open ${s.open}`
      : 'fill' in s || 'type' in s
        ? `type ${/\{\{token\}\}/.test(s.text) ? 'a one-off word' : `“${s.text}”`} into ${s.fill ?? s.type}`
        : 'click' in s
          ? `click ${s.click}`
          : 'upload' in s
            ? `send a ${/\.(txt|csv|json|md)$/i.test(s.name || '') ? 'file' : 'picture'}${/\{\{token\}\}/.test(s.name ?? '{{token}}') ? ' named with a one-off word' : ''}`
            : 'dblclick' in s
              ? `double-click ${s.dblclick}`
              : 'press' in s
                ? `press ${s.press}`
                : 'hold' in s
                  ? `hold ${s.hold}`
                  : 'drag' in s
                    ? `draw across the ${s.drag}`
                    : 'reload' in s
                      ? 'reload the page'
                      : 'see' in s
                        ? `see ${/^\{\{token\}\}$/.test(s.see) ? 'that word' : /^\{\{token\}\}@/.test(s.see) ? 'that email address' : `“${token(s.see)}”`}`
                        : 'changed' in s
                          ? `see the ${s.changed} change`
                          : 'js' in s
                            ? `confirm in the page: ${cut(token(s.js), 110)}`
                            : null;
  return line && (who ? who + line : cap(line));
};

/** The same test on both copies: what each one managed. `ok` is true, false, or null for a step that was never reached. */
export function copies(j) {
  const steps = j.check?.steps || [],
    why = j.control?.why || '',
    at = +(/\bstep (\d+) /.exec(why)?.[1] || 0);
  const said = steps.map(step),
    left = [];
  if (!at)
    left.push({
      ok: false,
      text: /crashed/.test(why)
        ? 'The server crashed while it was being used'
        : /^It never/.test(why)
          ? 'It never showed a page, so the test could not begin'
          : cut(token(why) || 'It failed the test', 200),
    });
  else {
    said.forEach((t, i) => {
      if (t && i < at - 1) left.push({ ok: true, text: t });
    });
    if (/crashed/.test(why)) left.push({ ok: false, text: 'The server crashed' });
    const http = /HTTP (\d+)/.exec(why)?.[1];
    left.push({
      ok: false,
      text: `${said[at - 1] || 'The next step'}${http ? `: only an error came back (HTTP ${http})` : ': it never happened'}`,
    });
  }
  return {
    left,
    right: ['Rebuilt by recover.sh, with no agent involved', ...said.filter(Boolean), 'The server never crashed'].map((text) => ({
      ok: true,
      text,
    })),
  };
}

/** One line about a rescue that ended while nobody was looking. */
export function report(j) {
  const name = short(j.repo.full);
  if (j.status === 'revived') return `${name} is alive. It rebuilds in ${j.proof?.seconds} seconds.`;
  if (j.status === 'alive') return `${name} was never dead: the untouched code still passes the test.`;
  if (j.status === 'partial')
    return `${name} opens again, but ${j.waitUntil ? 'the agent has not finished testing it' : "the agent couldn't show that it works"}.`;
  return `${name} didn't come back${j.attempts ? `, after ${count(j.attempts)} ${j.attempts === 1 ? 'try' : 'tries'}` : ''}.`;
}

/** Who did what in a rescue: plain code first, then the agent. */
export function work(events) {
  const n = (k) => events.filter((e) => e.k === k).length,
    some = (x, one, many) => x && `${count(x)} ${x === 1 ? one : many}`;
  const found = n('clue') + events.filter((e) => /^Found by inspection/.test(e.text)).length;
  const did = [
    some(n('attempt'), 'full rebuild from a blank machine', 'full rebuilds from a blank machine'),
    some(n('trial'), 'quick experiment', 'quick experiments'),
    some(n('look'), 'look around the code', 'looks around the code'),
  ].filter(Boolean);
  const list = did.length > 1 ? `${did.slice(0, -1).join(', ')} and ${did.at(-1)}` : did[0];
  return `${found ? `Plain code read the project first and found ${some(found, 'clue', 'clues')}. ` : ''}${list ? `The agent took it from there with ${list}, reading the result each time and deciding what to try next.` : 'That was enough to open the page, before the agent had a turn.'}`;
}

export const crashText = (log) => {
  log = plain(log).replaceAll('/home/sprite/found/app/', '');
  if (/^\$ (npm|pip|bundle|composer) install/.test(log))
    return log
      .split('\n')
      .filter((l) => !/^\s+at |complete log|^\s*$/.test(l))
      .slice(0, 12)
      .join('\n');
  const lines = (log || 'It never showed a page')
    .trim()
    .split('\n')
    .filter((l) => !/^\s*$|Warning:|--trace-|^=== start|circular dependency/.test(l));
  let i = lines.findIndex((l) => /^\s*(Uncaught )?[\w.]*(Error|Exception)\b/.test(l));
  if (i < 0) i = lines.findIndex((l) => /\b\w*(Error|Exception)\b/.test(l));
  if (i > 0 && /^\s*\^/.test(lines[i - 1])) i -= 3;
  const shown = lines.slice(i < 0 ? -12 : Math.max(0, i)).slice(0, 12),
    end = shown.findIndex((l) => /^Node\.js v/.test(l)); // what follows is the next start
  return (end < 0 ? shown : shown.slice(0, end + 1)).join('\n');
};

const clue = (t) => {
  let m;
  if ((m = /^Code last changed (\S+), so (Node|Python|Ruby|PHP) (\S+)(?: \((.*)\))?/.exec(t)))
    return [`${m[2]} ${m[3]}`, `The code was last changed on ${day(m[1])}${m[4] ? `, and ${m[4]}` : ''}.`];
  if ((m = /^Code last changed (\S+)\. It is pages only/.exec(t)))
    return ['A small file server', `It is pages only, last changed on ${day(m[1])}, with no server of its own.`];
  if ((m = /^(.+?) (?:has|have) (C(?:\+\+)? parts), so/.exec(t)))
    return [
      m[1],
      `Has ${m[2]}. ${/ready built/.test(t) ? 'Taken ready built for that version of Python.' : 'Built again for that version of Node.'}`,
    ];
  if ((m = /^It is built on (.+)/.exec(t))) return [m[1], 'The framework it was written with, in the version it asks for.'];
  if (/^Its addresses are rewritten by Apache/.test(t))
    return ['A small router', 'Its addresses rely on Apache rules in .htaccess. The router follows the same rules.'];
  if ((m = /^It is a Rails (\S+) app/.exec(t)))
    return [`Rails ${m[1]}`, 'It runs on the version it was written for, not on a newer one.'];
  if ((m = /^(\S+) (\S+) was withdrawn from RubyGems, so (\S+) takes/.exec(t)))
    return [`${m[1]} ${m[3]}`, `Version ${m[2]} was withdrawn from RubyGems. This is the closest one after it.`];
  if (/^therubyracer no longer compiles/.test(t))
    return [
      'Node builds its scripts',
      'It asked for therubyracer, a JavaScript engine inside Ruby that no longer compiles. Node does the same job.',
    ];
  if ((m = /^It is a (.+?) project, so it starts the way its author started it: (.+)/.exec(t)))
    return [`${m[1]}, started its own way`, `Its author ran it with "${m[2]}", so the rescue does too.`];
  if (/^Package versions come from the repo itself/.test(t))
    return ['Package versions as the project lists them', 'They are exact enough to install as they are.'];
  if ((m = /^Its pages are built with webpack, so (Node \S+)/.exec(t)))
    return [`${m[1]} as well`, 'Its pages are built with webpack.'];
  if ((m = /^It never wrote down its packages\. Its code loads (.+?), so/.exec(t)))
    return ['A list of packages', `It never wrote one down. Its code loads ${m[1]}.`];
  if ((m = /^Its settings name the database (.+?), so/.exec(t)))
    return [`Database ${m[1]}`, 'Its settings name it, so it is created before the start.'];
  if ((m = /^npm start runs (\d+) programs: (.+)/.exec(t)))
    return [`${cap(count(Number(m[1])))} processes`, `It starts ${m[2]}.`];
  if ((m = /^(\S+) was deleted from npm, so it is taken from its source at (\S+)/.exec(t)))
    return [`${m[1]}, from its source`, `It was deleted from npm. The code still exists at ${m[2]}.`];
  if ((m = /^(\S+) is asked for as ">0"/.exec(t)))
    return [
      `Any version of ${m[1]}`,
      'The project asks for ">0". npm once read that as any version, and now reads it as 1.0 or later.',
    ];
  if ((m = /^(.+) (?:was|were) not on npm yet that day/.exec(t)))
    return ['A later install date', `${m[1]} came out after the last change to the code.`];
  if ((m = /^Its server only speaks to the page over a socket.*\((.+)\)/.exec(t)))
    return ['Nothing served its pages', `Its server only answers the page's live connection. The page itself is ${m[1]}.`];
  if (/^It prepares its database before starting/.test(t))
    return ['Database set up first', 'Its own start command does this too.'];
  if ((m = /^It talks to (\w+), so (.+?)(?: from the same era)?$/.exec(t)))
    return [m[2], `It keeps its data in ${m[1]}, so it got a version from the same years.`];
  if ((m = /^It talks to (\w+)$/.exec(t))) return [m[1], `It keeps its data in ${m[1]}.`];
  if ((m = /^Packages as (npm|PyPI|RubyGems|Packagist) offered them on (\S+)/.exec(t)))
    return [`Packages from ${day(m[2])}`, `Installed as ${m[1]} offered them on that day, not as they are now.`];
  if (/^Development tools left out/.test(t))
    return ['No development tools', 'Nothing here builds with them, and they are the first thing to stop installing.'];
  if ((m = /^The port is fixed in the code: (\d+)/.exec(t))) return [`Port ${m[1]}`, 'It is fixed in the code.'];
  if ((m = /^It has no package\.json\. (.*)/.exec(t)))
    return ['A list of packages', `It has no package.json. ${m[1].replace(/\.?$/, '.')}`];
  if ((m = /^(\S+) is listed as a development tool/.exec(t)))
    return [
      m[1],
      cap(
        t
          .slice(m[1].length + 1)
          .replace(/^is /, 'It is ')
          .replace(/\.?$/, '.'),
      ),
    ];
  return [cut(dates(t), 90), t.length > 90 ? dates(t) : ''];
};
/** What the project needs, as [name, reason or list of reasons]. While the agent works these are its first guesses; afterwards they follow the final recipe. */
export function facts(j, events = j.story || []) {
  const clues = events.filter((e) => e.k === 'clue').map((e) => e.text),
    r = j.status === 'revived' && j.recipe;
  if (!r) return clues.map(clue);
  const out = [],
    seen = new Set(),
    add = (k, v) => {
      if (!seen.has(k)) {
        seen.add(k);
        out.push(v);
      }
    };
  for (const t of clues) {
    const [name, why] = clue(t);
    const now = r.python
      ? `Python ${r.python}`
      : r.ruby
        ? `Ruby ${r.ruby.replace(/-p\d+$/, '')}`
        : r.php
          ? `PHP ${r.php}`
          : `Node ${r.node}`;
    if (/^Code last changed .*pages only/.test(t)) add('node', [name, why]);
    else if (/^Code last changed/.test(t))
      add('node', name === now ? [name, why] : [now, `The first guess was ${name}. The agent changed it.`]);
    else if (/^Packages as |^Package versions/.test(t)) {
      const first = /\d{4}-\d\d-\d\d/.exec(t)?.[0];
      add(
        'date',
        !r.before
          ? [
              'Package versions as the project lists them',
              first ? 'The agent dropped the date limit it started with.' : 'They are exact enough to install as they are.',
            ]
          : first === r.before
            ? [name, why]
            : [
                `Packages from ${day(r.before)}`,
                first ? `The first guess, ${day(first)}, did not work.` : 'The agent chose this date.',
              ],
      );
    } else if (/^Development tools left out/.test(t))
      add('dev', r.dropDev ? [name, why] : ['Development tools too', 'The agent found that the project needs them to run.']);
    else if (/^It talks to/.test(t)) add('db' + name.split(' ')[0].toLowerCase(), [name, why]);
    else add(t, [name, why]);
  }
  for (const s of r.services || []) {
    const [n, v] = s.split('@'),
      name = { mongodb: 'MongoDB', redis: 'Redis', postgres: 'PostgreSQL', mysql: 'MySQL' }[n] || n;
    add('db' + name.toLowerCase(), [`${name} ${v || ''}`.trim(), 'The agent found that it needs this to run.']);
  }
  const all = clues.join(' '),
    extra = (r.add || []).filter((a) => !all.includes(a.replace(/(.)@.*/, '$1')));
  if (extra.length) out.push([extra.join(', '), 'The code loads it, but the project never listed it.']);
  const steps = (r.fixes || []).filter((f) => f.setup),
    asText = (l) => l.map((f) => dates(f.why).replace(/\.?$/, '.')),
    many = (l) => (l.length === 1 ? l[0] : l);
  if (r.native?.length && !r.ruby && !clues.some((t) => / C(\+\+)? parts, so/.test(t)))
    out.push(
      r.python
        ? [r.native.join(', '), 'Has C parts. Taken ready built for that version of Python.']
        : [`Compiled ${r.native.join(', ')}`, 'It has C++ parts, built again for that version of Node.'],
    );
  if (r.home)
    out.push([
      'A front door',
      'The app only trusts the address localhost. This makes it work from anywhere, without touching its code.',
    ]);
  if (r.also?.length && !clues.some((t) => /^npm start runs/.test(t)))
    out.push([
      `${cap(count(r.also.length + 1))} processes`,
      `Next to the main one it runs: ${r.also.map((a) => a.start).join('; ')}.`,
    ]);
  if (r.front?.some((f) => f.dir))
    out.push(['A web server for its pages', 'The author left that to a separate web server. A small front door does it now.']);
  else if (r.front?.length)
    out.push([
      'One address for several ports',
      'The page and its live connection used different ports. A small front door joins them.',
    ]);
  if (steps.length) out.push(['The setup any new user would do', many(asText(steps))]);
  const fixes = (r.fixes || []).filter((f) => !f.setup).map((f) => dates(f.why).replace(/\.?$/, '.'));
  if (fixes.length) out.push(fixes.length === 1 ? ['One repair', fixes[0]] : [`${cap(count(fixes.length))} repairs`, fixes]);
  return out;
}

/** What passing the test shows, in one sentence. */
export const meaning = (j) =>
  j.proof?.grade === 'opens'
    ? 'It opened and stayed up, but nothing on it was tried.'
    : j.proof?.grade !== 'strong'
      ? `${j.proof?.meaning}.`
      : `${(j.check?.steps || []).some((s) => /\{\{token\}\}/.test(s.text || '')) ? 'The word it typed was' : 'The name of the file it sent was'} made up for this test, and it came back ${(j.check?.steps || []).some((s) => s.as && s.as !== 'a') ? "on another person's screen" : 'after a reload'}.`;

/** One line on what the rescue did to the project's own files. */
export function edits(p) {
  const list = p?.changed || [],
    added = list.filter((c) => /^(\?\?|A)/.test(c.trim())).length,
    changed = list.length - added,
    n = (k) => `${cap(count(k))} ${k === 1 ? 'file was' : 'files were'}`;
  return !list.length
    ? 'None of its own files were changed.'
    : !changed
      ? `${n(added)} added. None of its own were changed.`
      : `${n(changed)} changed${added ? ` and ${count(added)} added` : ''}.`;
}

export const outcome = (t) => {
  t = plain(t);
  const m = /step \d+ (\{.*?\}): (.*)/s.exec(t);
  if (/server crashed/.test(t)) return 'The server crashed while the page was being used.';
  if (m) {
    const http = /HTTP (\d+)/.exec(m[2])?.[1];
    if (http) return `The page only gave an error (HTTP ${http}).`;
    let s;
    try {
      s = JSON.parse(m[1]);
    } catch {
      /* cut short */
    }
    const line = s && step(s);
    return line
      ? `The test got stuck here: ${line[0].toLowerCase()}${token(line.slice(1))}.`
      : 'The test did not find what it was looking for.';
  }
  return /^The check failed: /.test(t)
    ? 'The test did not find what it was looking for.'
    : token(t)
        .replace(/^It works: /, 'It works. ')
        .replace(/\bcheck\b/g, 'test')
        .replace(/\.?$/, '.');
};
const gist = (t) =>
  cut(
    t
      .replace(/`/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .split(/(?<=[.!?])\s+(?=[A-Z])/)
      .filter((x) => !/^(Now )?let me|^Now I need/i.test(x) || /let me (try|use|move|add)/i.test(x))
      .slice(0, 2)
      .join(' '),
    210,
  );
/** The rescue as a list of tries, newest first. */
export function tries(events) {
  const out = [];
  let idea = '',
    loose = false; // loose: trying ideas in the running app, between two full tries
  for (const e of events) {
    if (e.k === 'thought') idea = gist(e.text) || idea;
    else if (e.k === 'trial') {
      loose = true;
      if (out.length) out.at(-1).trials = (out.at(-1).trials || 0) + 1;
    } else if (e.k === 'attempt') {
      loose = false;
      out.push({
        n: e.n,
        idea:
          idea ||
          (e.n === 1
            ? 'Try what the code itself suggests'
            : e.fixes?.length
              ? cut(e.fixes.at(-1), 180)
              : 'Change the setup and try again'),
        learned: 'Rebuilding on a blank machine now.',
        now: true,
      });
      idea = '';
    } else if (loose) continue;
    else if (out.length && e.k === 'failed') Object.assign(out.at(-1), { learned: outcome(e.text), now: false });
    else if (out.length && (e.k === 'passed' || /^It works/.test(e.text)))
      Object.assign(out.at(-1), {
        learned: outcome(e.text).replace('Asking for a harder test.', 'The next try has to pass a harder test.'),
        now: false,
      });
    else if (out.at(-1)?.now && /^Up in/.test(e.text)) out.at(-1).learned = 'It started. A browser is using it now.';
  }
  return out.reverse();
}

/** For a rescue that failed: how far it got at its best. */
export const closest = (events) =>
  tries(events).find((t) => !/^(The build stopped|It built but|Rebuilding)/.test(t.learned))?.learned;

/** Where a run is: which of the four stages, how far the ground has filled, and what to say. */
export function moment(j, run, elapsed) {
  const name = short(j.repo.full),
    ev = run?.events || [],
    last = ev.at(-1),
    has = (re) => ev.some((e) => re.test(e.text)),
    secs = j.proof?.seconds || 20;
  if (!ev.length && j.waitUntil > Date.now() && j.asIs)
    return {
      at: 0,
      fill: 0.5,
      title: `${name} still opens, untouched`,
      now: `So it may never have died. The agent still has to use it, to see whether it really works. The free AI models are used up for today, so it does that by itself after ${new Date(j.waitUntil).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`,
    };
  if (!ev.length && j.waitUntil > Date.now())
    return {
      at: 0,
      fill: 0.04,
      title: `${name} is waiting for tomorrow's AI`,
      now: `The free AI models have a daily limit, and today's is used up. This rescue starts by itself after ${new Date(j.waitUntil).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}. Projects that are already back can still be opened.`,
    };
  if (!ev.length)
    return {
      at: 0,
      fill: 0.04,
      title: `${name} is next in line`,
      now: `${j.place > 0 ? `${cap(count(j.place))} ahead of it.` : 'The machine is busy with another project.'} This one starts by itself, so you can close the page.`,
    };
  if (run.finished && run.kind === 'replay' && !last?.ok)
    return {
      at: 4,
      fill: 0.5,
      title: 'This replay did not work',
      now: `${name} has come back before, so it may be a passing fault. Try it once more.`,
    };
  if (run.finished)
    return {
      at: 4,
      fill: 1,
      title: last?.ok ? `${name} ${j.status === 'partial' ? 'opens again' : 'is alive'}` : `${name} did not make it`,
      now: last?.ok
        ? `Rebuilt from a blank machine in ${secs} seconds${run.kind === 'rescue' ? ', and the untouched copy fails the same test.' : ', with no AI involved.'}`
        : outcome(last?.text || ''),
    };
  if (run.kind === 'replay') {
    if (has(/^Up in/)) return { at: 2, fill: 0.85, title: `${name} is up`, now: 'A browser is using it now, to be sure.' };
    return {
      at: elapsed < 4 ? 0 : 1,
      fill: Math.min(0.8, 0.08 + 0.7 * (elapsed / secs)),
      title: `Bringing ${name} back`,
      now: `The machine was wiped. One plain script is rebuilding everything, with no AI involved. ${elapsed > secs + 15 ? 'This is slower than usual: after a quiet spell the machine can take two minutes to wake.' : `It took ${secs} seconds last time.`}`,
    };
  }
  if (last.phase === 'found' || !has(/^Working out/))
    return {
      at: 0,
      fill: 0.08,
      title: `Looking at ${name} as it was left`,
      now: "First we run the untouched code on today's software, to see how it fails.",
    };
  if (has(/^Wiping the machine/))
    return {
      at: 2,
      fill: 0.88,
      title: 'It works. Now proving it without the agent',
      now: 'The machine is being wiped. One plain script rebuilds everything, and a browser uses the app again.',
    };
  if (has(/^Proving it/))
    return {
      at: 2,
      fill: 0.76,
      title: 'It works. Now proving the test means something',
      now: 'The same test is running on the untouched copy. That copy has to fail.',
    };
  const [t] = tries(ev),
    n = t?.n || 0;
  if (!t && /^(Trying what inspection|Up in)/.test(last.text))
    return {
      at: 1,
      fill: 0.16,
      title: `Teaching ${name} to run again`,
      now: 'Trying what plain inspection found, on a blank machine. No AI has been asked yet.',
    };
  return {
    at: 1,
    fill: Math.min(0.68, 0.2 + n * 0.07),
    title: `Teaching ${name} to run again`,
    now: t
      ? `Try ${n}. ${t.now ? t.learned : t.trials ? 'The agent is testing ideas in the rebuilt app before it tries again from blank.' : 'The agent is working out what to change.'}`
      : 'The agent is reading the code to work out what it needs.',
  };
}
