// Runs a check in a real browser. A check is data, never code from the model on this machine:
// `js` steps are evaluated inside the page, which the browser sandboxes.
import { chromium } from 'playwright';
import { fence } from './fence.js';

/** A browser that can reach the app being tested and the public internet, and nothing inside this Sprite's network. */
async function fenced(base, launch = {}) {
  const { proxy, close } = await fence(base);
  try {
    const browser = await chromium.launch({ ...launch, proxy });
    browser.on('disconnected', close);
    return browser;
  } catch (e) {
    close();
    throw e;
  }
}

const ACTIONS = ['open', 'fill', 'type', 'click', 'dblclick', 'press', 'hold', 'drag', 'upload', 'reload', 'wait'];
const ASSERTS = ['see', 'js', 'changed'];
const isAssert = (s) => ASSERTS.some((k) => k in s);
export const GRADES = {
  strong: "Typed a one-off word and saw it come back after a reload, or on another user's screen",
  works: 'Did something in the page and saw the result',
  opens: 'The page opened and stayed up, but nothing was exercised',
};

export function validate(check) {
  const steps = check?.steps;
  if (!Array.isArray(steps) || steps.length < 2)
    throw new Error('check.steps needs at least an open step and a see, js or changed step');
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
    if (['fill', 'type'].includes(op[0]) && typeof s.text !== 'string')
      throw new Error(`step ${i + 1}: ${op[0]} takes a selector and needs "text"`);
  });
  if (!steps.some(isAssert)) throw new Error('check needs at least one see, js or changed step');
  if (
    steps.some(
      (s, i) =>
        'changed' in s &&
        !steps
          .slice(0, i)
          .some((x) => 'drag' in x || 'click' in x || 'hold' in x || 'press' in x || 'dblclick' in x || 'upload' in x),
    )
  )
    throw new Error('changed needs an action such as drag before it');
  return {
    name: String(check.name || 'It works')
      .replaceAll('{{token}}', 'a one-off word')
      .slice(0, 160),
    steps,
  };
}

/** A small file to upload, named after the one-off word so that a list of files can show it. */
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR42mP4f4QBK2IYWhIAThxwwausH18AAAAASUVORK5CYII=';
const fileOf = (s) => {
  const name = /^[\w{}. -]{1,60}$/.test(s.name || '') ? s.name : '{{token}}.png',
    ext = name.split('.').pop().toLowerCase(),
    png = ext === 'png';
  return {
    name,
    mimeType: { png: 'image/png', csv: 'text/csv', json: 'application/json', md: 'text/markdown' }[ext] || 'text/plain',
    body: png ? null : String(s.text ?? 'Hello {{token}}'),
  };
};

/** What a check can prove, judged from its shape. The runner can only lower this. */
export function gradeOf(steps) {
  let token = null,
    acted = false,
    best = 'opens',
    reloaded = new Set();
  for (const s of steps) {
    const who = s.as || 'a';
    if ((typeof s.text === 'string' && s.text.includes('{{token}}')) || ('upload' in s && fileOf(s).name.includes('{{token}}'))) {
      token = who;
      acted = true;
      reloaded = new Set();
    } else if (['click', 'dblclick', 'press', 'hold', 'drag', 'fill', 'type', 'upload'].some((k) => k in s)) acted = true;
    if ('reload' in s || 'open' in s) reloaded.add(who);
    if (typeof s.see === 'string' && s.see.includes('{{token}}') && token && (who !== token || reloaded.has(who)))
      return 'strong';
    if (isAssert(s) && acted) best = 'works';
  }
  return best;
}

const sub = (v, token) => (typeof v === 'string' ? v.replaceAll('{{token}}', token) : v);
const holds = (page, s, token) =>
  'see' in s
    ? // innerText leaves out what is sitting in an input box, so typing alone can never satisfy `see`.
      page.evaluate((t) => (document.body?.innerText || '').includes(t), sub(s.see, token))
    : // Accepts an expression, or a function body that uses return.
      page.evaluate(
        async (c) => !!(await (/^\s*return\b|;\s*return\b/.test(c) ? new Function(c)() : (0, eval)(c))),
        sub(s.js, token),
      );
const picture = async (page, css) => (await page.locator(css).first().screenshot({ timeout: 8000 })).toString('base64');

/** What a person could use on the page, as selectors. Keeps the agent from guessing. */
const outline = (page) =>
  page
    .evaluate(() => {
      const css = (e) =>
        e.tagName.toLowerCase() +
        (e.id
          ? `#${e.id}`
          : e.getAttribute('name')
            ? `[name="${e.getAttribute('name')}"]`
            : typeof e.className === 'string' && e.className.trim()
              ? '.' + e.className.trim().split(/\s+/)[0]
              : '');
      const all = [...document.querySelectorAll('input,textarea,select,button,a[href],canvas,[contenteditable=true]')].filter(
        (e) => e.type !== 'hidden' && e.getClientRects().length,
      );
      const line = (e) =>
        [
          css(e),
          e.type && e.tagName === 'INPUT' ? `type=${e.type}` : '',
          e.getAttribute('placeholder') || '',
          e.getAttribute('href') || '',
          (e.innerText || e.value || '').trim().slice(0, 40),
        ]
          .filter(Boolean)
          .join(' ');
      return {
        at: location.pathname + location.hash,
        usable: [...new Set(all.map(line))].slice(0, 40),
        canvas: !!document.querySelector('canvas'),
        text: (document.body?.innerText || '').replace(/\s+/g, ' ').slice(0, 500),
      };
    })
    .catch(() => null);

export async function runCheck(check, base, { shot, timeoutMs = 25_000, launch = {} } = {}) {
  const { steps } = validate(check);
  const token = 'wind' + Math.random().toString(36).slice(2, 8);
  const out = { pass: false, grade: gradeOf(steps), steps: [], broken: [], bare: [], token };
  const browser = await fenced(base, launch);
  const pages = new Map(),
    quiet = new Map();
  const note = (x) => {
    if (out.broken.length < 25 && !out.broken.includes(x)) out.broken.push(x.slice(0, 240));
  };
  const pageFor = async (who) => {
    if (pages.has(who)) return pages.get(who);
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const p = await ctx.newPage();
    p.setDefaultTimeout(timeoutMs);
    const open = new Set();
    quiet.set(p, open);
    p.on('request', (r) => open.add(r));
    for (const e of ['requestfinished', 'requestfailed']) p.on(e, (r) => open.delete(r));
    p.on('pageerror', (e) => note(`page error: ${e.message}`));
    p.on('response', (r) => {
      if (r.status() >= 400) note(`${r.status()} ${r.url().replace(base, '')}`);
      // A server that answers every address with its home page hides missing files: a stylesheet that is really HTML.
      const kind = r.request().resourceType(),
        url = r.url();
      if (
        kind === 'stylesheet' &&
        url.startsWith(base) &&
        (r.status() >= 400 || /text\/html/.test(r.headers()['content-type'] || ''))
      ) {
        const f = url.replace(base, '').split('?')[0];
        if (!out.bare.includes(f)) out.bare.push(f);
      }
    });
    p.on('requestfailed', (r) => {
      if (!/ERR_ABORTED/.test(r.failure()?.errorText || ''))
        note(`failed ${r.url().replace(base, '')} ${r.failure()?.errorText || ''}`);
    });
    p.on('dialog', (d) => {
      note(`dialog: ${d.message()}`);
      d.dismiss().catch(() => {});
    });
    pages.set(who, p);
    return p;
  };
  // People wait for a page to settle before the next click. A script that doesn't can have its typing overwritten by a late answer.
  const settle = async (p) => {
    for (let calm = 0, t = 0; calm < 3 && t < 15; t++) {
      calm = quiet.get(p).size ? 0 : calm + 1;
      await p.waitForTimeout(100);
    }
  };
  let taken = false;
  const photo = async (p, always) => {
    if (p.url() === 'about:blank') return;
    const html = await p.evaluate(() => document.contentType === 'text/html').catch(() => false);
    if (html || always || !taken)
      taken = !!(await p.screenshot({ path: shot, type: 'jpeg', quality: 82 }).catch(() => null)) && html;
  };
  let vacuous = 0,
    asserts = 0,
    lastPage;
  const before = new Map();
  try {
    for (let i = 0; i < steps.length; i++) {
      const s = steps[i],
        p = await pageFor(s.as || 'a');
      lastPage = p;
      if (!isAssert(s) && p.url() !== 'about:blank') await settle(p);
      if (shot && ('open' in s || 'reload' in s)) await photo(p); // the last real page, in case the check ends on raw data
      const label = JSON.stringify(s).replaceAll('{{token}}', token);
      try {
        if ('open' in s) {
          // A form submitted a moment ago may still be loading its answer. Leaving early would cancel it.
          if (p.url() !== 'about:blank') await p.waitForLoadState('load').catch(() => {});
          const go = () => p.goto(base + s.open, { waitUntil: 'load', timeout: 60_000 });
          const r = await go().catch((e) => {
            if (!/ERR_ABORTED|interrupted/.test(e.message)) throw e;
            return p.waitForTimeout(1000).then(go);
          });
          if (r && r.status() >= 400) throw new Error(`HTTP ${r.status()}`);
        } else if ('reload' in s) {
          await p.waitForLoadState('load').catch(() => {});
          await p.reload({ waitUntil: 'load', timeout: 60_000 });
        } else if ('wait' in s) await p.waitForTimeout(Math.min(Number(s.wait) || 0, 10_000));
        else if ('changed' in s) {
          const was = before.get((s.as || 'a') + s.changed),
            end = Date.now() + timeoutMs;
          let now = was;
          while (now === was && Date.now() < end) {
            await p.waitForTimeout(250);
            now = await picture(p, s.changed);
          }
          if (was === undefined || now === was)
            throw new Error('that part of the page looks exactly as it did before the action');
        } else if ('see' in s || 'js' in s) {
          asserts++;
          const end = Date.now() + timeoutMs;
          let ok = false,
            err = '';
          while (!ok && Date.now() < end) {
            try {
              ok = await holds(p, s, token);
            } catch (e) {
              err = e.message.split('\n')[0];
            }
            if (!ok) await p.waitForTimeout(250);
          }
          if (!ok)
            throw new Error(
              `never became true${err ? ` (${err})` : ''}; page text: ${(await p.evaluate(() => document.body?.innerText || '').catch(() => '')).replace(/\s+/g, ' ').slice(0, 300)}`,
            );
        } else {
          // If the very next expectation already holds before we act, the action proves nothing.
          const next = steps.slice(i + 1).find(isAssert);
          if (next && 'changed' in next && pages.has(next.as || 'a')) {
            // Picture it before acting. Something that moves by itself can't show that the action did anything.
            const q = pages.get(next.as || 'a'),
              k = (next.as || 'a') + next.changed;
            if (!before.has(k)) {
              const one = await picture(q, next.changed);
              await q.waitForTimeout(600);
              const two = await picture(q, next.changed);
              if (one !== two) vacuous++;
              before.set(k, two);
            }
          } else if (
            next &&
            pages.has(next.as || 'a') &&
            (await holds(pages.get(next.as || 'a'), next, token).catch(() => false))
          )
            vacuous++;
          if ('fill' in s) await (await seen(p, s.fill, timeoutMs)).fill(sub(s.text, token));
          else if ('type' in s) {
            await (await seen(p, s.type, timeoutMs)).click();
            await p.keyboard.type(sub(s.text, token));
          } else if ('click' in s) await (await seen(p, s.click, timeoutMs)).click();
          else if ('upload' in s) {
            const f = fileOf(s);
            await p
              .locator(s.upload)
              .first()
              .setInputFiles({
                name: sub(f.name, token),
                mimeType: f.mimeType,
                buffer: f.body === null ? Buffer.from(PNG, 'base64') : Buffer.from(sub(f.body, token)),
              });
          } else if ('dblclick' in s) await (await seen(p, s.dblclick, timeoutMs)).dblclick();
          else if ('press' in s) await p.keyboard.press(s.press);
          else if ('drag' in s) {
            const b = await p.locator(s.drag).first().boundingBox();
            if (!b) throw new Error('nothing to drag on there');
            await p.mouse.move(b.x + b.width * 0.3, b.y + b.height * 0.3);
            await p.mouse.down();
            await p.mouse.move(b.x + b.width * 0.6, b.y + b.height * 0.6, { steps: 15 });
            await p.mouse.up();
          } else if ('hold' in s) {
            await p.bringToFront();
            await p.keyboard.down(s.hold);
            await p.waitForTimeout(Math.min(Number(s.ms) || 1000, 5000));
            await p.keyboard.up(s.hold);
          }
        }
        out.steps.push({ step: label, ok: true });
      } catch (e) {
        // The browser knows why it could not act: say so, instead of only that time ran out.
        const stuck = /element is not (enabled|editable|stable)/.exec(e.message)?.[1],
          over = /(<[^>]{1,120}>)[^\n]*intercepts pointer events/.exec(e.message)?.[1];
        const text =
          e.message.split('\n')[0].slice(0, 600) +
          (stuck === 'enabled'
            ? ' It is there but disabled. Pages often enable a button after real key presses, so try type instead of fill, and fill in every field'
            : stuck
              ? ` It is not ${stuck}`
              : over
                ? ` It is covered by ${over}`
                : '');
        out.steps.push({ step: label, ok: false, error: text });
        out.error = `step ${i + 1} ${label}: ${text}`;
        break;
      }
    }
    if (!out.error) {
      // Still standing after real use? Load the front page once more.
      const r = await lastPage
        .context()
        .request.get(base + (steps[0].open || '/'), { timeout: 20_000 })
        .catch((e) => ({ status: () => 0, e }));
      if (r.status() === 0 || r.status() >= 500) out.error = 'the app stopped answering after the check';
      else out.pass = true;
    }
    if (vacuous && out.grade === 'works') {
      out.grade = 'opens';
      out.warning = 'An expectation was already true before the action, so the action proves nothing.';
    }
    if (lastPage) out.page = await outline(lastPage);
    if (shot && lastPage) await lastPage.waitForTimeout(700); // let animations settle
    if (shot && lastPage) await photo(lastPage, out.error);
  } finally {
    await browser.close();
  }
  return out;
}

/** What a page does have, as selectors ready to use, so the next check needs no guessing. */
async function offers(p) {
  const list = await p
    .evaluate(() => {
      const show = (e) => {
          const r = e.getBoundingClientRect();
          return r.width > 0 && r.height > 0;
        },
        esc = (t) => t.replace(/["\\]/g, ''),
        out = [];
      for (const e of [...document.querySelectorAll('input:not([type=hidden]),textarea,select,button,[contenteditable=true]')]
        .filter(show)
        .slice(0, 14)) {
        const tag = e.tagName.toLowerCase(),
          many = e.id && document.querySelectorAll('#' + CSS.escape(e.id)).length > 1,
          form =
            many && e.form
              ? e.form.id
                ? '#' + e.form.id + ' '
                : `form[action="${esc(e.form.getAttribute('action') || '')}"] `
              : '';
        out.push(
          form +
            (e.name
              ? `${tag}[name="${esc(e.name)}"]`
              : e.id
                ? '#' + e.id
                : e.type === 'submit' && tag === 'input'
                  ? `input[value="${esc(e.value)}"]`
                  : `${tag}:has-text("${esc((e.innerText || '').trim().slice(0, 30))}")`),
        );
      }
      for (const e of [...document.querySelectorAll('a[href]')]
        .filter((x) => show(x) && x.innerText.trim() && !/^https?:/.test(x.getAttribute('href')))
        .slice(0, 10))
        out.push(`a[href="${esc(e.getAttribute('href'))}"]`);
      return [...new Set(out)];
    })
    .catch(() => []);
  return list.length ? `It has: ${list.join(', ')}`.slice(0, 1100) : 'It has no fields, buttons or links to its own pages.';
}

/** The first match a person could see. Pages often hold a hidden twin of the same field. */
async function seen(p, sel, timeout) {
  const all = p.locator(sel),
    one = p.locator(`${sel} >> visible=true`).first();
  try {
    await one.waitFor({ state: 'visible', timeout: Math.min(timeout, 15_000) });
  } catch (e) {
    if (!/Timeout/i.test(e.message)) throw e;
    const n = await all.count().catch(() => 0);
    throw new Error(
      n
        ? `${n} match${n > 1 ? 'es' : ''} on ${new URL(p.url()).pathname}, but hidden: something must be clicked or opened first`
        : `nothing on ${new URL(p.url()).pathname} matches that selector. ${await offers(p)}`,
    );
  }
  return one;
}

/** Load a page the way a person would and report what they would get. */
export async function visit(base, path, shot) {
  const browser = await fenced(base);
  const res = { ok: false, status: 0, broken: [] };
  try {
    const p = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    p.on(
      'requestfailed',
      (r) => res.broken.length < 8 && res.broken.push(`${r.url().replace(base, '')} ${r.failure()?.errorText || ''}`),
    );
    try {
      res.status = (await p.goto(base + path, { waitUntil: 'load', timeout: 25_000 }))?.status() || 0;
    } catch (e) {
      res.error = e.message.split('\n')[0].slice(0, 200);
    }
    await p.waitForTimeout(800);
    try {
      res.second = (await p.reload({ waitUntil: 'load', timeout: 25_000 }))?.status() || 0;
    } catch (e) {
      res.error ||= e.message.split('\n')[0].slice(0, 200);
    }
    res.ok = res.status > 0 && res.status < 400 && res.second > 0 && res.second < 400 && !res.error;
    if (shot) await p.screenshot({ path: shot, type: 'jpeg', quality: 82 }).catch(() => {});
  } finally {
    await browser.close();
  }
  return res;
}
