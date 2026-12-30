// Run by .github/workflows/site-health.yml. Uses only public addresses and the public key in app/config.js.
// Add --dry to print the result without touching GitHub issues.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const SITE = 'https://fantasyfootballassist.com';
const PAGES = ['/', '/app/', '/injury/', '/defense/', '/handcuffs/', '/box-scores/', '/analyze/', '/ask/', '/ask/examples/', '/weather/', '/points-to-win/', '/league-history/', '/guides/'];
const DATA_JOBS = ['update-defense.yml', 'update-handcuffs.yml', 'update-weather.yml'];
const TITLE = 'Site problem';
const LABEL = 'site-health';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** What's wrong right now, as plain sentences. */
export async function findProblems({ get, sb, key, jobs }) {
  const out = [];
  const attempt = async (what, url, opts, check) => {
    try {
      const r = await get(url, opts);
      const bad = await check(r);
      if (bad) out.push(`${what}: ${bad}`);
    } catch (e) { out.push(`${what}: no answer (${e.message})`); }
  };
  const headers = { apikey: key, 'content-type': 'application/json' };
  await Promise.all([
    ...PAGES.map((p) => attempt(`Page ${p}`, SITE + p, {}, async (r) => (r.status !== 200 ? `error ${r.status}`
      : /Football Assist/.test(await r.text()) ? '' : 'loaded, but without the expected content'))),
    attempt('Backend', `${sb}/rest/v1/rpc/server_health`, { method: 'POST', headers, body: '{}' }, async (r) => {
      if (r.status !== 200) return `health check returned error ${r.status}`;
      const h = await r.json();
      return h.ok ? '' : h.problems.join('. ');
    }),
    // These answer the browser's permission check without signing in, which shows the function starts up.
    ...['api', 'ask', 'league-history'].map((f) => attempt(`Server function ${f}`, `${sb}/functions/v1/${f}`, { method: 'OPTIONS', headers: { origin: SITE, 'access-control-request-method': 'POST' } },
      async (r) => (r.status < 400 ? '' : `error ${r.status}`))),
    ...DATA_JOBS.map(async (f) => {
      // each data job retries several times a morning, so only two failures in a row count
      const runs = await jobs(f);
      if (runs.length >= 2 && runs.slice(0, 2).every((c) => c === 'failure')) out.push(`Data job ${f}: the last two runs failed`);
    }),
  ]);
  return out.sort();
}

const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const stable = (s) => s.replace(/\d+ minutes/g, 'a while');

/** What to do about it. Kept separate so it can be tested. */
export function decide(problems, open) {
  if (!problems.length) return open ? 'close' : 'nothing';
  if (!open) return 'open';
  const before = [...open.body.matchAll(/^- (.*)$/gm)].map((m) => stable(m[1]));
  return same(before, problems.map(stable)) ? 'nothing' : 'update';
}

async function main() {
  const dry = process.argv.includes('--dry');
  const cfg = readFileSync(new URL('../app/config.js', import.meta.url), 'utf8');
  const sb = cfg.match(/SUPABASE_URL: "([^"]+)"/)[1], key = cfg.match(/SUPABASE_ANON_KEY: "([^"]+)"/)[1];
  const repo = process.env.GITHUB_REPOSITORY ?? 'jrkline1116/fantasy-football-assist';
  const gh = async (path, method = 'GET', body) => {
    const r = await fetch(`https://api.github.com/repos/${repo}/${path}`, { method, body: body && JSON.stringify(body),
      headers: { accept: 'application/vnd.github+json', ...(process.env.GITHUB_TOKEN ? { authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}) } });
    if (!r.ok) throw new Error(`GitHub ${method} ${path}: ${r.status}`);
    return r.json();
  };
  if (process.env.TEST_ALERT === 'true') {
    const t = await gh('issues', 'POST', { title: 'Test alert (nothing is wrong)', body: `@${repo.split('/')[0]} this is a test of the Fantasy Football Assist problem alerts. Nothing is wrong. A real alert looks like this and lists what's broken.` });
    await wait(60000);
    await gh(`issues/${t.number}`, 'PATCH', { state: 'closed' });
    console.log('Test alert sent: issue', t.number);
    return;
  }
  const deps = {
    sb, key,
    get: (url, opts) => fetch(url, { ...opts, signal: AbortSignal.timeout(20000) }),
    jobs: async (f) => { try { return (await gh(`actions/workflows/${f}/runs?status=completed&branch=main&per_page=2`)).workflow_runs.map((r) => r.conclusion); } catch (e) { console.log(e.message); return []; } },
  };
  let problems = await findProblems(deps);
  if (problems.length) { // give a blip two minutes to clear
    console.log('First look:', problems);
    await wait(dry ? 1000 : 120000);
    const again = new Set((await findProblems(deps)).map(stable));
    problems = problems.filter((p) => again.has(stable(p)));
  }
  console.log(problems.length ? problems : 'All good');
  if (dry) return;

  const open = (await gh(`issues?labels=${LABEL}&state=open&per_page=1`))[0];
  const body = `@${repo.split('/')[0]} something on Fantasy Football Assist needs a look:\n\n${problems.map((p) => `- ${p}`).join('\n')}\n\nThis closes by itself once everything is working again.`;
  const action = decide(problems, open);
  console.log('Action:', action);
  if (action === 'open') await gh('issues', 'POST', { title: TITLE, body, labels: [LABEL] });
  if (action === 'update') {
    await gh(`issues/${open.number}`, 'PATCH', { body });
    await gh(`issues/${open.number}/comments`, 'POST', { body: `The problems have changed:\n\n${problems.map((p) => `- ${p}`).join('\n')}` });
  }
  if (action === 'close') {
    await gh(`issues/${open.number}/comments`, 'POST', { body: 'Everything is working again.' });
    await gh(`issues/${open.number}`, 'PATCH', { state: 'closed' });
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
