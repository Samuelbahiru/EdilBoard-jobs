// The three smaller lists: scholarships, AI tools and news. Each one has its own file for the app.
import { createHash } from 'node:crypto';
import { DAY, dayOf, todayInAddis } from './filter.mjs';
import { dropDoubles } from './feed.mjs';
import { newsSources } from './sources/news.mjs';
import { studySources } from './sources/study.mjs';
import { toolSources } from './sources/tools.mjs';

const age = (day, now) => now - Date.parse(day);
export const LISTS = [
  { file: 'study.json', sources: studySources, max: 150,
    keep: (s, now) => (s.closes ? s.closes >= todayInAddis(now) : age(s.posted, now) < 45 * DAY),
    sort: (a, b) => b.posted.localeCompare(a.posted) },
  { file: 'tools.json', sources: toolSources, max: 100,
    keep: (t, now) => age(t.firstSeen, now) < 30 * DAY,
    sort: (a, b) => dayOf(Date.parse(b.firstSeen)).localeCompare(dayOf(Date.parse(a.firstSeen))) || b.score - a.score },
  { file: 'news.json', sources: newsSources, max: 120,
    keep: (n, now) => age(n.at, now) < (n.region === 'Ethiopia' ? 30 : n.region === 'Africa' ? 7 : 4) * DAY,
    sort: (a, b) => b.at.localeCompare(a.at) },
];

/** Feeds show only the newest posts, so an item stays until it is too old, not until it leaves the feed. */
export function mergeItems(old, results, { keep, sort, max }, now) {
  const stamp = new Date(now).toISOString();
  const all = new Map(old.map((i) => [i.id, i]));
  for (const { source, jobs: items, ok } of results) if (ok) for (const item of items) {
    const id = createHash('sha1').update(`${source.name}|${item.url}`).digest('hex').slice(0, 12);
    const before = all.get(id);
    // A post can lose its closing date in a shorter feed text. Then the date we already know stays.
    all.set(id, { id, ...item, ...(before?.closes && !item.closes ? { closes: before.closes } : {}), source: source.name, firstSeen: before?.firstSeen ?? stamp });
  }
  const list = [...all.values()].filter((i) => keep(i, now)).sort(sort);
  // Of two posts about the same thing, the one with a closing date is more useful.
  const best = new Set(dropDoubles([...list].sort((a, b) => Number(!!b.closes) - Number(!!a.closes))).map((i) => i.id));
  return list.filter((i) => best.has(i.id)).slice(0, max);
}
