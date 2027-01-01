// Reads RSS and Atom feeds, and the small text rules that scholarships, tools and news share.
import { getText } from './http.mjs';
import { decode, plain } from './text.mjs';

const tag = (x, t) => (x.match(new RegExp(`<${t}(?:\\s[^>]*)?>([\\s\\S]*?)</${t}>`)) ?? [])[1]?.replace(/^\s*<!\[CDATA\[|\]\]>\s*$/g, '') ?? '';
/** Feeds are often escaped twice, so the text is cleaned twice. */
const clean = (s) => plain(decode(plain(s)));

/** The page address without tracking words, so the same page always looks the same. */
export function cleanUrl(value) {
  try {
    const u = new URL(decode(String(value).trim()));
    if (!/^https?:$/.test(u.protocol)) return null;
    for (const k of [...u.searchParams.keys()]) if (/^(utm_|ref$|ref_|fbclid|gclid)/i.test(k)) u.searchParams.delete(k);
    u.hash = '';
    return u.toString();
  } catch {
    return null;
  }
}

export function readFeed(xml) {
  return (xml.match(/<(item|entry)[\s>][\s\S]*?<\/\1>/g) ?? [])
    .map((x) => {
      const links = [...x.matchAll(/<link\b([^>]*)\/?>/g)].map((m) => m[1]).filter((a) => /href=/.test(a));
      const atom = (links.find((a) => /rel="alternate"/.test(a)) ?? links.find((a) => !/rel=/.test(a)))?.match(/href="([^"]+)"/)?.[1];
      const at = Date.parse(clean(tag(x, 'pubDate') || tag(x, 'published') || tag(x, 'updated')));
      return {
        title: clean(tag(x, 'title')),
        url: cleanUrl(atom ?? clean(tag(x, 'link'))),
        text: clean(tag(x, 'description') || tag(x, 'summary')).replace(/\s*(The post .{0,300}? (first )?appeared (first )?on .*|Read more\s*[»›].*|\[(…|\.\.\.)\]|Continue reading.*)$/i, '').trim(),
        full: clean(tag(x, 'content:encoded') || tag(x, 'content')),
        tags: [...x.matchAll(/<category\b([^>]*?)(?:\/>|>([\s\S]*?)<\/category>)/g)].map((m) => clean((m[2] ?? '').replace(/<!\[CDATA\[|\]\]>/g, '')) || m[1].match(/term="([^"]+)"/)?.[1] || '').filter(Boolean),
        at: Number.isFinite(at) ? at : null,
      };
    })
    .filter((e) => e.title && e.url && e.at);
}

/** The newest page must work. Older pages are a bonus, and some sites do not have them. */
export async function loadFeed(url, pages = 1) {
  const [first, ...older] = await Promise.allSettled(Array.from({ length: pages }, (_, i) => getText(i ? `${url}?paged=${i + 1}` : url)));
  if (first.status === 'rejected') throw first.reason;
  return [first, ...older].flatMap((p) => (p.status === 'fulfilled' ? readFeed(p.value) : []));
}

const STOP = new Set('a an the and or of for to in on with is are be at by from as it its this that new how why what your you says apply now open applications application fully funded scholarship scholarships programme program international students'.split(' '));
const words = (s) => new Set(s.toLowerCase().split(/[^\p{L}\p{N}+#]+/u).filter((w) => w.length > 1 && !STOP.has(w) && !/^20\d\d$/.test(w)));
/** True when two titles are very likely about the same thing. */
export function sameThing(a, b) {
  const x = words(a), y = words(b);
  const both = [...x].filter((w) => y.has(w)).length;
  const small = Math.min(x.size, y.size);
  return (both >= 2 && both === small && small / Math.max(x.size, y.size) >= 0.5) || (both >= 4 && both / small >= 0.6);
}
export const dropDoubles = (list) => list.reduce((out, e) => (out.some((o) => o.url === e.url || o.title.toLowerCase() === e.title.toLowerCase() || sameThing(o.title, e.title)) ? out : [...out, e]), []);

/** Things an app store does not allow. */
export const isUnsafe = (s) => /uncensored|unfiltered|nsfw|porn|xxx|hentai|\bnud(e|es|ity|ify)\b|jailbreak|\bcracked\b|keygen|undress|erotic|\bsexy?\b|fetish|onlyfans|deep ?fake|(face|outfit|clothes|body)[- ]?swap|swap (a )?(face|person|outfit|clothes)|casino|betting|\b18\+/i.test(s);
export const mostlyEnglish = (s) => {
  const letters = s.match(/\p{L}/gu) ?? [];
  return letters.length > 0 && letters.filter((c) => /[a-z]/i.test(c)).length / letters.length > 0.85;
};
