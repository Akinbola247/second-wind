import { short, headline, copies, crashText, facts, edits, tries, closest, moment, meaning, day, monthYear, token, plain, cap, count } from '/words.js';
const lang = (j) => (j.recipe?.python ? 'Python' : j.recipe?.ruby ? 'Ruby' : j.recipe?.php ? 'PHP' : 'Node');

const $ = (s) => document.querySelector(s), main = $('#main');
const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null && v !== false) k === 'class' ? (n.className = v) : k.startsWith('on') ? n.addEventListener(k.slice(2), v) : n.setAttribute(k, v === true ? '' : v);
  n.append(...kids.flat().filter((k) => k != null && k !== false)); return n;
};
const art = (box, inner) => { const t = document.createElement('template'); t.innerHTML = `<svg aria-hidden="true" viewBox="${box}">${inner}</svg>`; return t.content.firstChild; }; // fixed drawings only, never job data
const api = async (path, body) => { const r = await fetch(path, body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), j = await r.json(); if (!r.ok) throw new Error(j.error || 'Something went wrong. Try again.'); return j; };
const say = (t) => { $('#say').textContent = t; };

