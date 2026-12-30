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

