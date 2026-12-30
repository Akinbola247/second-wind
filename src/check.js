// Runs a check in a real browser. A check is data, never code from the model on this machine:
// `js` steps are evaluated inside the page, which the browser sandboxes.
import { chromium } from 'playwright';
import { fence } from './fence.js';

/** A browser that can reach the app being tested and the public internet, and nothing inside this Sprite's network. */
async function fenced(base, launch = {}) {
  const { proxy, close } = await fence(base);
  try { const browser = await chromium.launch({ ...launch, proxy }); browser.on('disconnected', close); return browser; } catch (e) { close(); throw e; }
}

const ACTIONS = ['open', 'fill', 'type', 'click', 'dblclick', 'press', 'hold', 'drag', 'upload', 'reload', 'wait'];
const ASSERTS = ['see', 'js', 'changed'];
const isAssert = (s) => ASSERTS.some((k) => k in s);
export const GRADES = {
  strong: 'Typed a one-off word and saw it come back after a reload, or on another user\'s screen',
  works: 'Did something in the page and saw the result',
  opens: 'The page opened and stayed up, but nothing was exercised',
};

export function validate(check) {
  const steps = check?.steps;
  if (!Array.isArray(steps) || steps.length < 2) throw new Error('check.steps needs at least an open step and a see, js or changed step');
  if (steps.length > 30) throw new Error('check.steps is limited to 30 steps');
  const opened = new Set();
  steps.forEach((s, i) => {
    const op = [...ACTIONS, ...ASSERTS].filter((k) => k in s);
    if (op.length !== 1) throw new Error(`step ${i + 1} must have exactly one of ${[...ACTIONS, ...ASSERTS].join(', ')}`);
    const who = s.as || 'a';
    if (op[0] === 'open') {
      if (typeof s.open !== 'string' || !s.open.startsWith('/')) throw new Error(`step ${i + 1}: open takes a path such as "/"`);
      opened.add(who);
    } else if (!opened.has(who)) throw new Error(`step ${i + 1}: user "${who}" has not opened a page yet`);
    if (['fill', 'type'].includes(op[0]) && typeof s.text !== 'string') throw new Error(`step ${i + 1}: ${op[0]} takes a selector and needs "text"`);
  });
  if (!steps.some(isAssert)) throw new Error('check needs at least one see, js or changed step');
  if (steps.some((s, i) => 'changed' in s && !steps.slice(0, i).some((x) => 'drag' in x || 'click' in x || 'hold' in x || 'press' in x || 'dblclick' in x || 'upload' in x))) throw new Error('changed needs an action such as drag before it');
  return { name: String(check.name || 'It works').replaceAll('{{token}}', 'a one-off word').slice(0, 160), steps };
}

/** A small file to upload, named after the one-off word so that a list of files can show it. */
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR42mP4f4QBK2IYWhIAThxwwausH18AAAAASUVORK5CYII=';
const fileOf = (s) => { const name = /^[\w{}. -]{1,60}$/.test(s.name || '') ? s.name : '{{token}}.png', ext = name.split('.').pop().toLowerCase(), png = ext === 'png'; return { name, mimeType: { png: 'image/png', csv: 'text/csv', json: 'application/json', md: 'text/markdown' }[ext] || 'text/plain', body: png ? null : String(s.text ?? 'Hello {{token}}') }; };

/** What a check can prove, judged from its shape. The runner can only lower this. */
export function gradeOf(steps) {
  let token = null, acted = false, best = 'opens', reloaded = new Set();
  for (const s of steps) {
    const who = s.as || 'a';
    if ((typeof s.text === 'string' && s.text.includes('{{token}}')) || ('upload' in s && fileOf(s).name.includes('{{token}}'))) { token = who; acted = true; reloaded = new Set(); }
    else if (['click', 'dblclick', 'press', 'hold', 'drag', 'fill', 'type', 'upload'].some((k) => k in s)) acted = true;
    if ('reload' in s || 'open' in s) reloaded.add(who);
    if (typeof s.see === 'string' && s.see.includes('{{token}}') && token && (who !== token || reloaded.has(who))) return 'strong';
    if (isAssert(s) && acted) best = 'works';
  }
  return best;
}

const sub = (v, token) => (typeof v === 'string' ? v.replaceAll('{{token}}', token) : v);
const holds = (page, s, token) => ('see' in s
  // innerText leaves out what is sitting in an input box, so typing alone can never satisfy `see`.
  ? page.evaluate((t) => (document.body?.innerText || '').includes(t), sub(s.see, token))
  // Accepts an expression, or a function body that uses return.
  : page.evaluate(async (c) => !!(await (/^\s*return\b|;\s*return\b/.test(c) ? new Function(c)() : (0, eval)(c))), sub(s.js, token)));
const picture = async (page, css) => (await page.locator(css).first().screenshot({ timeout: 8000 })).toString('base64');

/** What a person could use on the page, as selectors. Keeps the agent from guessing. */
const outline = (page) => page.evaluate(() => {
  const css = (e) => e.tagName.toLowerCase() + (e.id ? `#${e.id}` : e.getAttribute('name') ? `[name="${e.getAttribute('name')}"]` : typeof e.className === 'string' && e.className.trim() ? '.' + e.className.trim().split(/\s+/)[0] : '');
  const all = [...document.querySelectorAll('input,textarea,select,button,a[href],canvas,[contenteditable=true]')].filter((e) => e.type !== 'hidden' && e.getClientRects().length);
  const line = (e) => [css(e), e.type && e.tagName === 'INPUT' ? `type=${e.type}` : '', e.getAttribute('placeholder') || '', e.getAttribute('href') || '', (e.innerText || e.value || '').trim().slice(0, 40)].filter(Boolean).join(' ');
  return { at: location.pathname + location.hash, usable: [...new Set(all.map(line))].slice(0, 40), canvas: !!document.querySelector('canvas'), text: (document.body?.innerText || '').replace(/\s+/g, ' ').slice(0, 500) };
}).catch(() => null);

