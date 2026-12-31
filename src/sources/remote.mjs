// Remote job feeds that allow reuse with a link back. Only jobs open to people in Ethiopia are kept.
import { getJson, getText } from '../http.mjs';
import { DAY, dayOf, isTech, openToEthiopia } from '../filter.mjs';
import { decode, plain, readDescription } from '../text.mjs';

const base = { local: false, mode: 'Remote', type: '', pay: '', closes: null };
const OPEN_TO_US = /\b(anywhere|worldwide|world|global|africa|emea|ethiopia)\b/i;
const tidyTitle = (t) => t.replace(/^#\d+\s*[-–:]\s*/, '').replace(/^(full|part).?time\s*[:–-]\s*/i, '').trim();
const money = (n) => Math.round(n).toLocaleString('en-US');
const PERIOD = { annual: 'a year', yearly: 'a year', monthly: 'a month', weekly: 'a week', daily: 'a day', hourly: 'an hour' };

export function payText(min, max, currency, period) {
  if (!min && !max) return '';
  const range = min && max && min !== max ? `${money(min)} to ${money(max)}` : money(max || min);
  return [currency, range, PERIOD[period] ?? ''].filter(Boolean).join(' ');
}

async function himalayas({ known, now }) {
  const jobs = [];
  // The first run reads further back. Later runs only need the newest pages.
  const pages = known ? 3 : 12;
  for (let p = 1; p <= pages; p++) {
    const page = (await getJson(`https://himalayas.app/jobs/api/search?country=ET&sort=recent&page=${p}`)).jobs ?? [];
    jobs.push(...page);
    if (!page.length || page.every((j) => now - j.pubDate * 1000 > 30 * DAY)) break;
  }
  return jobs.filter((j) => isTech(j.title) && openToEthiopia(j.title, plain(j.description))).map((j) => ({
    ...base, title: tidyTitle(decode(j.title)), company: decode(j.companyName), place: j.locationRestrictions?.length ? 'Open to Ethiopia' : 'Worldwide', type: j.employmentType ?? '',
    pay: payText(j.minSalary, j.maxSalary, j.currency, j.salaryPeriod), posted: dayOf(j.pubDate * 1000), closes: j.expiryDate ? dayOf(j.expiryDate * 1000) : null,
    ...readDescription(j.description ?? '', { title: j.title }), url: j.applicationLink, applyUrl: j.applicationLink,
  }));
}

const FEEDS = ['programming', 'full-stack-programming', 'front-end-programming', 'back-end-programming', 'devops-sysadmin', 'design'];

export function readWwr(xml) {
  const tag = (item, t) => (item.match(new RegExp(`<${t}>([\\s\\S]*?)</${t}>`)) ?? [])[1]?.replace(/^\s*<!\[CDATA\[|\]\]>\s*$/g, '') ?? '';
  return xml.split('<item>').slice(1).map((i) => {
    const [company, ...title] = plain(tag(i, 'title')).split(': ');
    const raw = tag(i, 'description');
    const html = /&lt;/.test(raw) ? decode(raw) : raw;
    const ends = Date.parse(tag(i, 'expires_at'));
    return { title: title.join(': '), company, region: plain(tag(i, 'region')), country: plain(tag(i, 'country')), state: plain(tag(i, 'state')), type: plain(tag(i, 'type')), posted: dayOf(Date.parse(tag(i, 'pubDate'))), closes: Number.isFinite(ends) ? dayOf(ends) : null, html, url: plain(tag(i, 'link')) };
  });
}

/** "Anywhere in the World" can still name one country or state in the next fields. */
export const isWorldwide = (j) => OPEN_TO_US.test(j.region) && !j.state && (!j.country || /ethiopia/i.test(j.country));

// Many of its "anywhere" jobs are copied from US companies, so the job text must also say it.
async function weWorkRemotely() {
  const xml = await Promise.all(FEEDS.map((f) => getText(`https://weworkremotely.com/categories/remote-${f}-jobs.rss`)));
  const jobs = new Map(xml.flatMap(readWwr).map((j) => [j.url, j]));
  return [...jobs.values()].filter((j) => isWorldwide(j) && isTech(j.title) && openToEthiopia(j.title, plain(j.html), { needsProof: !j.country })).map(({ html, region, country, state, ...j }) => ({
    ...base, ...j, title: tidyTitle(j.title), place: /anywhere|world|global/i.test(region) ? 'Worldwide' : 'Africa and nearby regions',
    ...readDescription(html.replace(/<(p|div)>\s*<strong>\s*(Headquarters|URL):[\s\S]*?<\/\1>/gi, ''), { title: j.title }), applyUrl: j.url,
  }));
}

// partial: the feed shows only the newest jobs, so a missing job is not a closed job.
export const remoteSources = [
  { name: 'Himalayas', load: himalayas, partial: true },
  { name: 'We Work Remotely', load: weWorkRemotely },
];
