// Talks to models through the Sprites OpenRouter connector. The key never enters this machine.
// Free models are often busy or slow, so a slow answer is raced against the next model in the list.
import { config } from './config.js';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rested = new Map(), misses = new Map(); // model -> when to try it again, and failures in a row. The list is in order of preference.
/** The free models share a daily allowance. Once it is gone no model will answer until midnight UTC, so there is no point in asking around. */
export class NoAllowance extends Error { constructor(reset) { super('Today\'s free AI allowance is used up'); const r = Number(reset), now = Date.now(); this.until = r > now && r < now + 26 * 3_600_000 ? r + 60_000 : new Date().setUTCHours(24, 5, 0, 0); } }
const order = () => { const now = Date.now(), tired = (m) => (rested.get(m) || 0) > now; return [...config.models.filter((m) => !tired(m)), ...config.models.filter(tired)]; };

