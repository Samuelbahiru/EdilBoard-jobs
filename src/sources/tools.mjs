// New AI tools that are free. A tool is listed only when its licence or its maker says so.
import { DAY, dayOf } from '../filter.mjs';
import { cleanUrl, isUnsafe, mostlyEnglish } from '../feed.mjs';
import { getJson } from '../http.mjs';
import { plain, shorten } from '../text.mjs';

const KINDS = [
  ['Video', /\b(videos?|animation|film|subtitles?|lip.?sync)\b/i], ['Image', /\b(images?|photos?|pictures?|drawing|logo|portrait|inpaint\w*|3d)\b/i], ['Audio', /\b(audio|voices?|speech|music|songs?|podcasts?|tts|transcri\w+)\b/i],
  ['Coding', /\b(cod(e|ing|ex|er)|developers?|programming|github|cli|terminal|sdk|api|repos?|debug\w*|pull requests?|ide|claude|cursor|mcp|agents?|harness|framework|skills?|kubernetes|docker)\b/i],
  ['Writing', /\b(writ(e|ing|er)|documents?|pdfs?|notes?|translat\w+|summar\w+|email|resume|blog)\b/i],
];
export const kindOf = (s) => KINDS.find(([, re]) => re.test(s))?.[0] ?? 'Other';
const NOT_A_TOOL = /\b(leaderboard|benchmark|awesome|paper|course|tutorial|dataset|interview|curated list|roadmap|lora|prompts? collection|cheat ?sheet|prompts?|skills?|pen.?test\w*|pirate\w*|challenge|experiment|\w*-?bench|index)\b/i;
const AI_WORDS = /\b(ai|a\.i\.|llms?|gpt|agents?|agentic|machine learning|neural|chatbot|text-to-\w+|speech-to-text|diffusion|copilot|mcp)\b/i;

/** Why something counts as free, or null. Only a clear statement is accepted. */
export function freeClaim(text) {
  if (/\bopen[- ]?source(d)?\b/i.test(text)) return 'open';
  if (/\b(no longer|not|isn't|hardly) free\b|\bfree trial\b/i.test(text)) return null;
  return /\b(completely|totally|100%|always|forever) free\b|\bfree (to use|tier|plan|forever|tool|app|and (private|open|no))\b|\b(is|it's|for) free\b/i.test(text) ? 'free' : null;
}
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);

async function github({ now }) {
  const found = [];
  for (const topic of ['ai', 'llm', 'ai-tools']) { // one at a time, GitHub refuses several searches at once
    const q = encodeURIComponent(`topic:${topic} created:>${dayOf(now - 14 * DAY)} stars:>=60`);
    try {
      found.push(...(await getJson(`https://api.github.com/search/repositories?q=${q}&sort=stars&per_page=25`, process.env.GITHUB_TOKEN ? { authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {})).items);
    } catch (e) {
      if (!found.length) throw e;
      break; // GitHub asked us to slow down, so we keep what we have
    }
  }
  return found.filter((r) => r.description && r.license && r.license.spdx_id !== 'NOASSERTION' && !r.archived && !r.fork)
    .map((r) => ({ title: r.name.replace(/[-_]+/g, ' '), text: r.description, why: 'open', url: r.html_url, at: Date.parse(r.created_at), score: r.stargazers_count }));
}
async function huggingFace({ now }) {
  const items = await getJson('https://huggingface.co/api/spaces?sort=trendingScore&limit=80&full=true');
  return items.filter((s) => now - Date.parse(s.createdAt) < 45 * DAY && s.cardData?.short_description && !s.tags?.includes('not-for-all-audiences'))
    .map((s) => ({ title: s.cardData.title || s.id.split('/')[1], text: s.cardData.short_description, why: 'browser', url: `https://huggingface.co/spaces/${s.id}`, at: Date.parse(s.createdAt), score: s.likes }));
}
async function hackerNews({ now }) {
  const { hits } = await getJson(`https://hn.algolia.com/api/v1/search_by_date?tags=show_hn&hitsPerPage=200&numericFilters=${encodeURIComponent(`points>=5,created_at_i>${Math.floor((now - 4 * DAY) / 1000)}`)}`);
  return hits.flatMap((h) => {
    const title = plain(h.title).replace(/^Show HN:\s*/i, '');
    const body = plain(h.story_text ?? '').replace(/^(hi|hey|hello)( hn| all| everyone| there)?[,!.:]*\s*|^tl;?dr:?\s*/i, '');
    const why = freeClaim(`${title} ${body}`);
    const [name, ...rest] = title.split(/\s[–—-]\s|[:;,]\s/);
    if (!h.url || !why || !AI_WORDS.test(`${title} ${body.slice(0, 400)}`) || name.split(' ').length > 5) return [];
    return [{ title: name, text: capital(rest.join(', ') || body || title), why, url: h.url, at: Date.parse(h.created_at), score: h.points }];
  });
}

const tidy = (load) => async (o) => (await load(o)).map((t) => {
  const title = plain(t.title).replace(/^[^\p{L}\p{N}]+/u, '');
  const text = shorten(plain(t.text), 170);
  return { title: capital(title), text, why: t.why, kind: kindOf(`${title} ${text}`), url: cleanUrl(t.url), posted: dayOf(t.at), score: t.score };
}).filter((t) => t.url && t.title && t.text.length > 12 && mostlyEnglish(t.title) && !/[\u3040-\u30ff\u4e00-\u9fff]/.test(t.text) && mostlyEnglish(t.text) && !isUnsafe(`${t.title} ${t.text} ${t.url}`) && !NOT_A_TOOL.test(`${t.title} ${t.text}`))
  // Stars, likes and points cannot be compared, so the score is the place inside its own source.
  .sort((a, b) => b.score - a.score).map((t, i) => ({ ...t, score: 1000 - i }));

export const toolSources = [{ name: 'GitHub', load: tidy(github) }, { name: 'Hugging Face', load: tidy(huggingFace) }, { name: 'Hacker News', load: tidy(hackerNews) }];
