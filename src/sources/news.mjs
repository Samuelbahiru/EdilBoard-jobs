// Tech news. We show the headline, a short part of the site's own summary, and the link.
import { DAY } from '../filter.mjs';
import { isUnsafe, loadFeed, mostlyEnglish } from '../feed.mjs';
import { shorten } from '../text.mjs';

const TECH = /\b(tech\w*|digital\w*|internet|app|apps|software|startups?|fintech|telecom\w*|telebirr|ethio ?telecom|safaricom|m-?pesa|mobile (money|network|banking)|e-?commerce|ai|artificial intelligence|cyber\w*|hack(ers?|ed|ing)?|data (cent(er|re)s?|protection|breach)|5g|4g|broadband|satellite|fayda|digital id|cloud|comput\w+|robot\w*|innovation|crypto\w*|bitcoin|blockchain|electric vehicles?|evs?|semiconductor\w*|chips?|smartphones?|openai|google|microsoft|apple|meta|nvidia|anthropic|chatgpt|gemini|claude|android|iphone|software developers?|programming|github|linux|browser)\b/i;
// World tech sites also write about films, games, health and shopping.
const OFF_TOPIC = /\b(trailer|movies?|film|season \d|episode|tv show|series finale|review:|deals?|discount|sale|best .{0,30} (to buy|deals|gifts)|recipe|vaccin\w+|cancer|bacteria\w*|dinosaur\w*|fossil\w*|archaeolog\w+|horror|comics?|star wars|marvel|disney|dracula|frankenstein|podcast|crossword)\b/i;

// Ethiopian sites also write about other African countries.
const HOME = /\b(ethiopia\w*|addis|birr|telebirr)\b/i;
const ABROAD = /\b(kenya\w*|nigeria\w*|south africa\w*|ghana\w*|egypt\w*|uganda\w*|rwanda\w*|somalia\w*|sudan\w*|tanzania\w*|djibouti\w*|eritrea\w*|zambia\w*)\b/i;
const feed = (name, url, region, { days, max, all = false, more = 1 }) => ({
  name,
  // Ethiopian sites post less about technology, so the first time we also read older pages.
  load: async ({ known, now }) => (await loadFeed(url, known ? 1 : more))
    .filter((e) => now - e.at < days * DAY && e.at <= now + 36e5 && !isUnsafe(e.title) && mostlyEnglish(e.title) && !OFF_TOPIC.test(e.title)
      && (all || TECH.test(e.title)))
    .slice(0, max)
    .map((e) => ({ title: e.title, text: shorten(e.text, 170), region: region === 'Ethiopia' && ABROAD.test(e.title) && !HOME.test(e.title) ? 'Africa' : region, at: new Date(e.at).toISOString(), url: e.url })),
});
const LOCAL = { days: 30, max: 15, more: 6 }, WORLD = { days: 4, max: 10 };
export const newsSources = [
  feed('Birr Metrics', 'https://birrmetrics.com/feed/', 'Ethiopia', LOCAL),
  feed('Addis Insight', 'https://addisinsight.net/feed/', 'Ethiopia', LOCAL),
  feed('Addis Fortune', 'https://addisfortune.news/feed/', 'Ethiopia', LOCAL),
  feed('The Reporter', 'https://www.thereporterethiopia.com/feed/', 'Ethiopia', LOCAL),
  feed('TechCabal', 'https://techcabal.com/feed/', 'Africa', { days: 7, max: 10, all: true }),
  feed('Disrupt Africa', 'https://disruptafrica.com/feed/', 'Africa', { days: 7, max: 10, all: true }),
  feed('TechCrunch', 'https://techcrunch.com/feed/', 'World', { ...WORLD, all: true }),
  feed('The Verge', 'https://www.theverge.com/rss/index.xml', 'World', WORLD),
  feed('Ars Technica', 'https://feeds.arstechnica.com/arstechnica/index', 'World', WORLD),
  feed('MIT Technology Review', 'https://www.technologyreview.com/feed/', 'World', WORLD),
  feed('OpenAI', 'https://openai.com/news/rss.xml', 'World', { ...WORLD, all: true }),
  feed('Google AI', 'https://blog.google/technology/ai/rss/', 'World', { ...WORLD, all: true }),
  feed('Hugging Face', 'https://huggingface.co/blog/feed.xml', 'World', { ...WORLD, max: 4, all: true }),
];
