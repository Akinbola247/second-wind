// Turns a job's raw data into the words the page shows. No page access here, so the tests can run it.
const MONTHS = 'January February March April May June July August September October November December'.split(' ');
export const day = (d) => { const [y, m, n] = String(d || '').slice(0, 10).split('-'); return n ? `${+n} ${MONTHS[m - 1]} ${y}` : String(d || ''); };
export const monthYear = (d) => day(d).split(' ').slice(1).join(' ');
export const token = (t) => String(t ?? '').replaceAll('{{token}}', 'a one-off word').replace(/\bwind[a-z0-9]{6}\b/g, 'the one-off word');
export const plain = (t) => String(t ?? '').replace(/\u001b?\[\d*m/g, '');
export const count = (n) => ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'][n] ?? String(n);
export const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '');
const cut = (s, n) => (s.length > n ? s.slice(0, n).replace(/\s+\S*$/, '') + '…' : s);
const dates = (s) => s.replace(/\d{4}-\d\d-\d\d/g, day);

// Some repos are named after everything they use. Headings keep the part that says what it is.
const FILLER = /^(node(\.?js)?|socket\.?io|express(js)?|with|and|based|using|in|a|the)$/i;
export const short = (full) => {
  const name = full.split('/').pop(); if (name.length <= 26) return name;
  const kept = name.split('-').filter((w) => w && !FILLER.test(w)).join('-');
  return kept || name;
};

export const headline = (tried, back) => !tried ? 'No projects yet' : back === 0 ? `None of the ${count(tried)} projects we tried came back` : back === tried ? `All ${count(tried)} projects we tried came back` : `${cap(count(back))} of the ${count(tried)} projects we tried came back`;

export const step = (s) => {
  const who = s.as && s.as !== 'a' ? 'As a second person, ' : '';
  const line = 'open' in s ? (s.open === '/' ? 'open the page' : `open ${s.open}`) : 'fill' in s || 'type' in s ? `type ${/\{\{token\}\}/.test(s.text) ? 'a one-off word' : `“${s.text}”`} into ${s.fill ?? s.type}` : 'click' in s ? `click ${s.click}` : 'upload' in s ? `send a ${/\.(txt|csv|json|md)$/i.test(s.name || '') ? 'file' : 'picture'}${/\{\{token\}\}/.test(s.name ?? '{{token}}') ? ' named with a one-off word' : ''}` : 'dblclick' in s ? `double-click ${s.dblclick}` : 'press' in s ? `press ${s.press}` : 'hold' in s ? `hold ${s.hold}` : 'drag' in s ? `draw across the ${s.drag}` : 'reload' in s ? 'reload the page' : 'see' in s ? `see ${/^\{\{token\}\}$/.test(s.see) ? 'that word' : /^\{\{token\}\}@/.test(s.see) ? 'that email address' : `“${token(s.see)}”`}` : 'changed' in s ? `see the ${s.changed} change` : 'js' in s ? `confirm in the page: ${cut(token(s.js), 110)}` : null;
  return line && (who ? who + line : cap(line));
};

/** The same test on both copies: what each one managed. `ok` is true, false, or null for a step that was never reached. */
export function copies(j) {
  const steps = j.check?.steps || [], why = j.control?.why || '', at = +(/\bstep (\d+) /.exec(why)?.[1] || 0);
  const said = steps.map(step), left = [];
  if (!at) left.push({ ok: false, text: /crashed/.test(why) ? 'The server crashed while it was being used' : /^It never/.test(why) ? 'It never showed a page, so the test could not begin' : cut(token(why) || 'It failed the test', 200) });
  else {
    said.forEach((t, i) => { if (t && i < at - 1) left.push({ ok: true, text: t }); });
    if (/crashed/.test(why)) left.push({ ok: false, text: 'The server crashed' });
    const http = /HTTP (\d+)/.exec(why)?.[1];
    left.push({ ok: false, text: `${said[at - 1] || 'The next step'}${http ? `: only an error came back (HTTP ${http})` : ': it never happened'}` });
  }
  return { left, right: ['Rebuilt by recover.sh, with no agent involved', ...said.filter(Boolean), 'The server never crashed'].map((text) => ({ ok: true, text })) };
}

export const crashText = (log) => {
  log = plain(log).replaceAll('/home/sprite/found/app/', '');
  if (/^\$ (npm|pip|bundle|composer) install/.test(log)) return log.split('\n').filter((l) => !/^\s+at |complete log|^\s*$/.test(l)).slice(0, 12).join('\n');
  const lines = (log || 'It never showed a page').trim().split('\n').filter((l) => !/^\s*$|Warning:|--trace-|^=== start|circular dependency/.test(l));
  let i = lines.findIndex((l) => /^\s*(Uncaught )?[\w.]*(Error|Exception)\b/.test(l)); if (i < 0) i = lines.findIndex((l) => /\b\w*(Error|Exception)\b/.test(l)); if (i > 0 && /^\s*\^/.test(lines[i - 1])) i -= 3;
  const shown = lines.slice(i < 0 ? -12 : Math.max(0, i)).slice(0, 12), end = shown.findIndex((l) => /^Node\.js v/.test(l)); // what follows is the next start
  return (end < 0 ? shown : shown.slice(0, end + 1)).join('\n');
};

const clue = (t) => {
  let m;
  if ((m = /^Code last changed (\S+), so (Node|Python|Ruby|PHP) (\S+)(?: \((.*)\))?/.exec(t))) return [`${m[2]} ${m[3]}`, `The code was last changed on ${day(m[1])}${m[4] ? `, and ${m[4]}` : ''}.`];
  if ((m = /^Code last changed (\S+)\. It is pages only/.exec(t))) return ['A small file server', `It is pages only, last changed on ${day(m[1])}, with no server of its own.`];
  if ((m = /^(.+?) (?:has|have) (C(?:\+\+)? parts), so/.exec(t))) return [m[1], `Has ${m[2]}. ${/ready built/.test(t) ? 'Taken ready built for that version of Python.' : 'Built again for that version of Node.'}`];
  if ((m = /^It is built on (.+)/.exec(t))) return [m[1], 'The framework it was written with, in the version it asks for.'];
  if (/^Its addresses are rewritten by Apache/.test(t)) return ['A small router', 'Its addresses rely on Apache rules in .htaccess. The router follows the same rules.'];
  if ((m = /^It is a Rails (\S+) app/.exec(t))) return [`Rails ${m[1]}`, 'It runs on the version it was written for, not on a newer one.'];
  if ((m = /^(\S+) (\S+) was withdrawn from RubyGems, so (\S+) takes/.exec(t))) return [`${m[1]} ${m[3]}`, `Version ${m[2]} was withdrawn from RubyGems. This is the closest one after it.`];
  if (/^therubyracer no longer compiles/.test(t)) return ['Node builds its scripts', 'It asked for therubyracer, a JavaScript engine inside Ruby that no longer compiles. Node does the same job.'];
  if ((m = /^Its pages are built with webpack, so (Node \S+)/.exec(t))) return [`${m[1]} as well`, 'Its pages are built with webpack.'];
  if ((m = /^It never wrote down its packages\. Its code loads (.+?), so/.exec(t))) return ['A list of packages', `It never wrote one down. Its code loads ${m[1]}.`];
  if ((m = /^Its settings name the database (.+?), so/.exec(t))) return [`Database ${m[1]}`, 'Its settings name it, so it is created before the start.'];
  if ((m = /^npm start runs (\d+) programs: (.+)/.exec(t))) return [`${cap(count(Number(m[1])))} processes`, `It starts ${m[2]}.`];
  if ((m = /^(\S+) was deleted from npm, so it is taken from its source at (\S+)/.exec(t))) return [`${m[1]}, from its source`, `It was deleted from npm. The code still exists at ${m[2]}.`];
  if ((m = /^(\S+) is asked for as ">0"/.exec(t))) return [`Any version of ${m[1]}`, 'The project asks for ">0". npm once read that as any version, and now reads it as 1.0 or later.'];
  if ((m = /^(.+) (?:was|were) not on npm yet that day/.exec(t))) return ['A later install date', `${m[1]} came out after the last change to the code.`];
  if ((m = /^Its server only speaks to the page over a socket.*\((.+)\)/.exec(t))) return ['Nothing served its pages', `Its server only answers the page's live connection. The page itself is ${m[1]}.`];
  if (/^It prepares its database before starting/.test(t)) return ['Database set up first', 'Its own start command does this too.'];
  if ((m = /^It talks to (\w+), so (.+?)(?: from the same era)?$/.exec(t))) return [m[2], `It keeps its data in ${m[1]}, so it got a version from the same years.`];
  if ((m = /^It talks to (\w+)$/.exec(t))) return [m[1], `It keeps its data in ${m[1]}.`];
  if ((m = /^Packages as (npm|PyPI|RubyGems|Packagist) offered them on (\S+)/.exec(t))) return [`Packages from ${day(m[2])}`, `Installed as ${m[1]} offered them on that day, not as they are now.`];
  if (/^Development tools left out/.test(t)) return ['No development tools', 'Nothing here builds with them, and they are the first thing to stop installing.'];
  if ((m = /^The port is fixed in the code: (\d+)/.exec(t))) return [`Port ${m[1]}`, 'It is fixed in the code.'];
  if ((m = /^It has no package\.json\. (.*)/.exec(t))) return ['A list of packages', `It has no package.json. ${m[1].replace(/\.?$/, '.')}`];
  if ((m = /^(\S+) is listed as a development tool/.exec(t))) return [m[1], cap(t.slice(m[1].length + 1).replace(/^is /, 'It is ').replace(/\.?$/, '.'))];
  return [cut(dates(t), 90), t.length > 90 ? dates(t) : ''];
};
