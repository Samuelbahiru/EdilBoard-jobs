// Runs every 30 minutes: reads all sources and writes one list for the app.
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { isOpen, sameJobKey } from './filter.mjs';
import { localSources } from './sources/local.mjs';
import { systemSources } from './sources/systems.mjs';
import { remoteSources } from './sources/remote.mjs';
import { LISTS, mergeItems } from './more.mjs';

const MAX_PER_REMOTE_COMPANY = 4;
const idFor = (job) => createHash('sha1').update(`${job.source}|${job.url}|${job.title}`).digest('hex').slice(0, 12);

const tidyType = (t) => {
  const s = (t ?? '').toLowerCase().replace(/[-_]/g, ' ').trim();
  return /full/.test(s) ? 'Full time' : /part/.test(s) ? 'Part time' : /contract|freelance|temporary/.test(s) ? 'Contract' : /intern/.test(s) ? 'Internship' : '';
};
const webLink = (u) => (/^https?:\/\//.test(u ?? '') ? u : null);

/** Joins the last list with what each source shows now. A source that fails keeps its old jobs. */
export function merge(old, results, now) {
  const stamp = new Date(now).toISOString();
  const before = new Map(old.map((j) => [j.id, j]));
  const kept = new Map();
  for (const { source, jobs, ok } of results) {
    if (ok) {
      for (const job of jobs) {
        const url = webLink(job.url);
        const applyUrl = webLink(job.applyUrl) ?? url;
        if (!job.title || !job.company || !url) continue;
        const full = { ...job, type: tidyType(job.type), source: source.name, url, applyUrl };
        const id = idFor(full);
        kept.set(id, { id, ...full, firstSeen: before.get(id)?.firstSeen ?? stamp, checked: stamp });
      }
    }
    if (!ok || source.partial) for (const j of old) if (j.source === source.name && !kept.has(j.id)) kept.set(j.id, j);
  }
  const seen = new Set();
  const perCompany = new Map();
  return [...kept.values()]
    .filter((j) => isOpen(j, now))
    .sort((a, b) => Number(b.local) - Number(a.local) || (b.posted ?? b.firstSeen).localeCompare(a.posted ?? a.firstSeen) || a.title.localeCompare(b.title))
    .filter((j) => {
      const key = sameJobKey(j);
      if (seen.has(key)) return false;
      seen.add(key);
      if (j.local) return true;
      const n = (perCompany.get(j.company) ?? 0) + 1;
      perCompany.set(j.company, n);
      return n <= MAX_PER_REMOTE_COMPANY;
    });
}

export async function loadAll(sources, now, hasOld) {
  return Promise.all(
    sources.map(async (source) => {
      try {
        return { source, ok: true, jobs: await source.load({ known: hasOld(source.name), now }) };
      } catch (e) {
        return { source, ok: false, jobs: [], error: String(e.cause?.code ?? e.message) };
      }
    }),
  );
}

const readOr = async (file, empty) => {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT') return empty;
    throw e;
  }
};
const save = async (file, data, space) => {
  await writeFile(file + '.tmp', JSON.stringify(data, null, space));
  await rename(file + '.tmp', file);
};

/** Scholarships, AI tools and news. A problem here must never stop the jobs. */
async function collectMore(dir, state, now) {
  const at = new Date(now).toISOString();
  await Promise.all(LISTS.map(async (list) => {
    try {
      const old = (await readOr(`${dir}/${list.file}`, { items: [] })).items;
      const results = await loadAll(list.sources, now, (name) => !!state[`${list.file} ${name}`]?.okAt);
      const items = mergeItems(old, results, list, now);
      for (const r of results) {
        const key = `${list.file} ${r.source.name}`;
        state[key] = { ...state[key], triedAt: at, ...(r.ok ? { okAt: at, error: undefined } : { error: r.error }) };
        console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${key}: ${r.jobs.length} read, ${items.filter((i) => i.source === r.source.name).length} in the list${r.error ? ` (${r.error})` : ''}`);
      }
      if (results.some((r) => r.ok)) await save(`${dir}/${list.file}`, { updated: at, items });
    } catch (e) {
      console.log(`FAIL ${list.file}: ${e.message}`);
    }
  }));
}

async function main() {
  const dir = process.env.OUT_DIR ?? 'out';
  await mkdir(dir, { recursive: true });
  const now = Date.now();
  const [list, state] = await Promise.all([readOr(`${dir}/jobs.json`, { jobs: [] }), readOr(`${dir}/state.json`, {})]);
  const results = await loadAll([...localSources, ...systemSources, ...remoteSources], now, (name) => list.jobs.some((j) => j.source === name));
  const jobs = merge(list.jobs, results, now);
  const at = new Date(now).toISOString();
  for (const r of results) {
    const inList = jobs.filter((j) => j.source === r.source.name).length;
    state[r.source.name] = { ...state[r.source.name], triedAt: at, ...(r.ok ? { okAt: at, error: undefined } : { error: r.error }) };
    console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${r.source.name}: ${r.jobs.length} tech jobs read, ${inList} in the list${r.error ? ` (${r.error})` : ''}`);
  }
  if (results.every((r) => !r.ok)) throw new Error('Every source failed, so the old list was kept.');
  await save(`${dir}/jobs.json`, { updated: at, jobs });
  await collectMore(dir, state, now);
  await save(`${dir}/state.json`, state, 1);
  const added = jobs.filter((j) => j.firstSeen === at).length;
  console.log(`${jobs.length} jobs: ${jobs.filter((j) => j.local).length} in Ethiopia, ${jobs.filter((j) => !j.local).length} remote, ${added} new. ${((Date.now() - now) / 1000).toFixed(1)} s`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
