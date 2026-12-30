// Runs a check in a real browser. A check is data, never code from the model on this machine:
// `js` steps are evaluated inside the page, which the browser sandboxes.
import { chromium } from 'playwright';
import { fence } from './fence.js';

/** A browser that can reach the app being tested and the public internet, and nothing inside this Sprite's network. */
async function fenced(base, launch = {}) {
  const { proxy, close } = await fence(base);
  try { const browser = await chromium.launch({ ...launch, proxy }); browser.on('disconnected', close); return browser; } catch (e) { close(); throw e; }
}

