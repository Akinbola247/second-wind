const env = process.env;
// LABS lists the test machines as name,checkpoint,public address, with a space between machines.
const one = `${env.LAB_SPRITE || 'sw-lab'},${env.BLANK_CHECKPOINT || 'blank'},${env.LIVE_URL || ''}`;
const labs = (env.LABS || one)
  .trim()
  .split(/\s+/)
  .map((l) => {
    const [name, blank, live] = l.split(',');
    return { name, blank, live: live || '', url: `http://app--${name}.sprite.internal` };
  });

export const config = {
  port: Number(env.PORT || 8080),
  dataDir: env.DATA_DIR || new URL('../data', import.meta.url).pathname,
  labs, // the first one is kept for bringing finished projects back
  accessCode: env.ACCESS_CODE || '',
  gateway: env.MODEL_GATEWAY || '',
  githubGateway: env.GITHUB_GATEWAY || '',
  pageUrl: env.PAGE_URL || '',
  maxPrs: Number(env.MAX_PRS_A_DAY || 10),
  // For visitors without the access code: new rescues a day for the whole site, and for each of them.
  openRescues: Number(env.OPEN_RESCUES_A_DAY ?? 12),
  eachRescues: Number(env.RESCUES_EACH_A_DAY ?? 3),
  // Paid models step in when the free allowance is gone, up to this many dollars a day. 0 means never.
  paidCap: Number(env.PAID_USD_A_DAY || 0),
  paidUntil: env.PAID_UNTIL || '', // the last day to spend anything, such as 2027-01-07 (UTC). Empty means no end.
  paidModels: (env.PAID_MODELS || 'nvidia/nemotron-3.5-super-vl,prime-intellect/intellect-4,nvidia/nemotron-3.5-lightning').split(
    ',',
  ),
  paidPrice: { prompt: 0.3, completion: 1.2 }, // the most to pay for a million tokens, enforced by OpenRouter
  // With the Sprites Claude connector, Claude is the paid model instead. Dollars for a million tokens, up to 100,000 in the prompt and above.
  claudeGateway: (env.CLAUDE_GATEWAY || '').replace(/\/+$/, ''),
  claudeModel: env.CLAUDE_MODEL || 'claude-haiku-5-5',
  claudePrice: { short: { prompt: 0.1, completion: 0.5 }, long: { prompt: 0.5, completion: 2.5 } },
  models: (
    env.MODELS ||
    'nvidia/nemotron-3.5-super-vl:free,nvidia/nemotron-3-ultra-550b-a55b:free,particle-ai/particle-1:free,recursive/flint-v1.1:free,nvidia/nemotron-3.5-lightning:free,z-ai/glm-5.3:free,prime-intellect/intellect-4:free'
  ).split(','),
  maxAttempts: Number(env.MAX_ATTEMPTS || 10),
  maxTrials: Number(env.MAX_TRIALS || 14),
  maxLooks: Number(env.MAX_LOOKS || 8),
  maxTurns: Number(env.MAX_TURNS || 110),
  maxJobMs: Number(env.MAX_JOB_MS || 40 * 60_000),
};
