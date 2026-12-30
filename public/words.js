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

