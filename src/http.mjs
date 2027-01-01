// Every request goes through here: honest name, robots.txt respected, few requests at a time per site.
export const USER_AGENT = 'EdilBoardBot/0.1 (job list robot)';
const TIMEOUT = 20_000;
const PER_HOST = 2;

const robots = new Map();
const hosts = new Map();

async function raw(url, headers = {}) {
  const res = await fetch(url, { headers: { 'user-agent': USER_AGENT, ...headers }, signal: AbortSignal.timeout(TIMEOUT) });
  return res;
}

/** Returns the rules that apply to us from a robots.txt text: our own group if there is one, else "*". */
export function parseRobots(text) {
  const groups = [];
  let group = null;
  let inAgents = false;
  for (const line of text.split(/\r?\n/)) {
    const m = line.replace(/#.*/, '').match(/^\s*([\w-]+)\s*:\s*(.*?)\s*$/);
    if (!m) continue;
    const key = m[1].toLowerCase();
    if (key === 'user-agent') {
      if (!inAgents) groups.push((group = { agents: [], rules: [] }));
      group.agents.push(m[2].toLowerCase());
      inAgents = true;
    } else if (group && (key === 'allow' || key === 'disallow')) {
      inAgents = false;
      if (m[2]) group.rules.push({ allow: key === 'allow', path: m[2] });
    } else if (group) inAgents = false;
  }
  const own = groups.filter((g) => g.agents.some((a) => a !== '*' && 'edilboardbot'.startsWith(a)));
  return (own.length ? own : groups.filter((g) => g.agents.includes('*'))).flatMap((g) => g.rules);
}

/** The longest matching rule wins; Allow wins a tie. */
export function isAllowed(rules, path) {
  let best = null;
  for (const r of rules) {
    const pattern = r.path.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$');
    if (!new RegExp('^' + pattern).test(path)) continue;
    if (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow)) best = r;
  }
  return !best || best.allow;
}

async function rulesFor(origin) {
  if (!robots.has(origin)) {
    robots.set(
      origin,
      (async () => {
        const res = await raw(origin + '/robots.txt');
        if (res.status >= 500 || res.status === 429) throw new Error(`robots.txt answered ${res.status}`);
        const text = res.ok ? await res.text() : '';
        return /^\s*</.test(text) ? [] : parseRobots(text);
      })(),
    );
  }
  return robots.get(origin);
}

async function slot(host) {
  const h = hosts.get(host) ?? { busy: 0, waiting: [] };
  hosts.set(host, h);
  if (h.busy >= PER_HOST) await new Promise((r) => h.waiting.push(r));
  else h.busy++;
  return () => {
    const next = h.waiting.shift();
    if (next) next();
    else h.busy--;
  };
}

export async function getText(url, headers) {
  const u = new URL(url);
  if (!isAllowed(await rulesFor(u.origin), u.pathname + u.search)) throw new Error(`robots.txt does not allow ${url}`);
  const release = await slot(u.host);
  try {
    const res = await raw(url, headers);
    if (!res.ok) throw new Error(`${res.status} from ${url}`);
    return await res.text();
  } finally {
    release();
  }
}

export const getJson = async (url, headers) => JSON.parse(await getText(url, { accept: 'application/json', ...headers }));
