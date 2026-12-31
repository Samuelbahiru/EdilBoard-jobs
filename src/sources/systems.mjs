// Job systems that many employers share. One reader covers every employer that uses the system.
import { getJson, getText } from '../http.mjs';
import { isTech } from '../filter.mjs';
import { decode, plain, readDate, readDeadline, readDescription } from '../text.mjs';

const base = { local: true, mode: 'On-site', place: 'Addis Ababa', type: '', pay: '', posted: null, closes: null, about: '', duties: [], needs: [] };
const inEthiopia = (s) => /ethiopia|addis ababa/i.test(s ?? '');
const town = (s) => plain(s).replace(/,?\s*Ethiopia\s*$/i, '').trim() || base.place;
/** Local date in Addis Ababa from a full time such as 2027-01-01T20:59:00+00:00. */
const localDay = (t) => (Number.isFinite(Date.parse(t ?? '')) ? new Date(Date.parse(t) + 3 * 36e5).toISOString().slice(0, 10) : null);

/** Reads the JobPosting data that a page publishes for search engines. */
export function readJobPosting(html) {
  for (const m of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/g)) {
    try {
      const data = JSON.parse(m[1]);
      const job = [data, ...(data['@graph'] ?? [])].flat().find((x) => x['@type'] === 'JobPosting');
      if (job) return job;
    } catch {} // broken data on the page: use the visible text
  }
  return null;
}

export function readWpList(html) {
  return html.split(/<li\b[^>]*job_listing/).slice(1).map((b) => ({
    url: decode((b.match(/href="([^"]+)"/) ?? [])[1] ?? ''), title: plain((b.match(/<h3[^>]*>([\s\S]*?)<\/h3>/) ?? [])[1]),
    place: plain((b.match(/class="location"[^>]*>([\s\S]*?)<\/div>/) ?? [])[1]), posted: readDate((b.match(/datetime="([^"]+)"/) ?? [])[1]),
  })).filter((j) => j.url && j.title);
}

/** WordPress "WP Job Manager", used by many Ethiopian banks. */
export const wpJobs = (name, site) => ({
  name,
  load: async () => {
    const list = await getJson(`${site}/jm-ajax/get_listings/?per_page=100`);
    if (typeof list.html !== 'string') throw new Error('the job list has changed');
    return Promise.all(readWpList(list.html).filter((j) => isTech(j.title)).map(async (j) => {
      const page = await getText(j.url);
      const data = readJobPosting(page);
      const body = data?.description ?? page.slice(page.indexOf('class="job_description"'), page.indexOf('class="job_application'));
      return { ...base, ...j, company: name, place: town(j.place), closes: localDay(data?.validThrough) ?? readDeadline(plain(body)), ...readDescription(body, { title: j.title }), applyUrl: j.url };
    }));
  },
});

/** Oracle job sites (Safaricom and several UN agencies). They also list other countries, so the country is checked. */
export const oracleJobs = (name, host, site, keyword = '') => ({
  name,
  load: async () => {
    const api = `https://${host}/hcmRestApi/resources/latest`;
    const list = await getJson(`${api}/recruitingCEJobRequisitions?onlyData=true&expand=requisitionList&finder=findReqs;siteNumber=${site},limit=100,${keyword ? `keyword=${keyword}` : 'sortBy=POSTING_DATES_DESC'}`);
    const jobs = (list.items[0].requisitionList ?? []).filter((j) => j.PrimaryLocationCountry === 'ET' && isTech(j.Title));
    return Promise.all(jobs.map(async (j) => {
      const d = (await getJson(`${api}/recruitingCEJobRequisitionDetails?onlyData=true&expand=all&finder=ById;Id=%22${j.Id}%22,siteNumber=${site}`)).items?.[0] ?? {};
      const url = `https://${host}/hcmUI/CandidateExperience/en/sites/${site}/job/${j.Id}/`;
      const part = (head, html) => (html ? `<h2>${head}</h2>${html}` : '');
      const body = [part('Job summary', d.ExternalDescriptionStr || `<p>${j.ShortDescriptionStr ?? ''}</p>`), part('Responsibilities', d.ExternalResponsibilitiesStr), part('Requirements', d.ExternalQualificationsStr)].join('');
      return { ...base, title: j.Title.trim(), company: name, place: town(j.PrimaryLocation), type: d.JobSchedule ?? '', posted: readDate(j.PostedDate), closes: localDay(d.ExternalPostedEndDate) ?? readDate(j.PostingEndDate ?? ''), ...readDescription(body, { title: j.Title }), url, applyUrl: url };
    }));
  },
});

/** Greenhouse, used by international organisations. Its public list is made for reuse on other pages. */
export const greenhouseJobs = (name, board) => ({
  name,
  load: async () => {
    const { jobs } = await getJson(`https://boards-api.greenhouse.io/v1/boards/${board}/jobs?content=true`);
    return jobs.filter((j) => inEthiopia(`${j.location?.name} ${j.title}`) && isTech(j.title)).map((j) => ({
      ...base, title: j.title.trim(), company: name, place: inEthiopia(j.location?.name) ? town(j.location.name) : base.place, posted: localDay(j.first_published), closes: localDay(j.application_deadline),
      ...readDescription(decode(j.content ?? ''), { title: j.title }), url: j.absolute_url, applyUrl: j.absolute_url,
    }));
  },
});

async function vintage() {
  const html = await getText('https://vintechplc.com/jobs');
  if (!html.includes('jobs-grid')) throw new Error('the Vintage Technologies page has changed');
  const cards = html.split('<div class="job-card">').slice(1).map((c) => ({ url: (c.match(/href="(https:\/\/vintechplc\.com\/jobs\/\d+)"/) ?? [])[1], title: plain((c.match(/<h2[^>]*>([\s\S]*?)<\/h2>/) ?? [])[1]), closed: /status-(closed|draft|paused)/.test(c) }));
  return Promise.all(cards.filter((c) => c.url && !c.closed && isTech(c.title)).map(async ({ url, title }) => {
    const page = await getText(url);
    const info = (n) => plain((page.match(new RegExp(`info-label">\\s*${n}\\s*</div>\\s*<div class="job-info-value">([\\s\\S]*?)</div>`)) ?? [])[1]);
    return { ...base, title, company: 'Vintage Technologies', place: info('Location') || base.place, type: info('Job Type'), closes: readDate(info('Deadline')), ...readDescription(page.slice(page.indexOf('<h2 class="job-section-title"')), { title }), url, applyUrl: url };
  }));
}

async function perago() {
  const site = 'https://career.peragosystems.com';
  const { openVacancies } = await getJson(site + '/api/vacancies');
  if (!Array.isArray(openVacancies)) throw new Error('the job list has changed');
  return Promise.all(openVacancies.filter((j) => isTech(j.title)).map(async (j) => {
    const { vacancy } = await getJson(`${site}/api/vacancies/${j.id}`);
    const url = `${site}/vacancy/${j.id}`;
    return { ...base, title: j.title, company: 'Perago Systems', mode: j.locationType === 'REMOTE' ? 'Remote' : 'On-site', place: town(j.location ?? ''), type: j.employmentType, posted: localDay(j.publishedAt), closes: localDay(j.closingDate), ...readDescription(vacancy?.detail ?? '', { title: j.title }), url, applyUrl: url };
  }));
}

/** Sites with one page per job and no shared system: find the links, then read each page's text. */
const linkedJobs = (name, listUrl, linkPattern, marker) => ({
  name,
  load: async () => {
    const html = await getText(listUrl);
    if (!marker.test(html)) throw new Error('the job page has changed');
    const links = new Map();
    for (const m of html.matchAll(new RegExp(`<a[^>]*href="(${linkPattern})"[^>]*>([\\s\\S]*?)</a>`, 'g'))) {
      const url = new URL(m[1], listUrl).href;
      const title = plain((m[2].match(/<h\d[^>]*>([\s\S]*?)<\/h\d>/) ?? [])[1] ?? m[2]);
      if (!links.has(url)) links.set(url, title); // the first link has the title, a later one only says "View details"
    }
    return Promise.all([...links].filter(([, title]) => title.length < 110 && isTech(title)).map(async ([url, title]) => {
      const page = await getText(url);
      const text = plain(page.slice(page.indexOf('<body')));
      if (/\bClosed ·|no longer (open|accepting)/i.test(text)) return null;
      return { ...base, title, company: name, type: (text.match(/\b(Full|Part).time\b/i) ?? [])[0] ?? '', closes: readDate(readJobPosting(page)?.validThrough ?? '') ?? readDeadline(text), ...readDescription(page.slice(page.indexOf('<h1')).split('<footer')[0], { title }), url, applyUrl: url };
    })).then((a) => a.filter(Boolean));
  },
});

export const systemSources = [
  wpJobs('Awash Bank', 'https://awashbank.com'),
  wpJobs('Cooperative Bank of Oromia', 'https://coopbankoromia.com.et'),
  wpJobs('Global Bank Ethiopia', 'https://globalbankethiopia.com'),
  wpJobs('Omo Bank', 'https://omobanksc.com'),
  wpJobs('IE Network Solutions', 'https://ienetworksolutions.com'),
  oracleJobs('Safaricom Ethiopia', 'egjd.fa.us6.oraclecloud.com', 'STEP'),
  oracleJobs('UN agencies (UNDP job site)', 'estm.fa.em2.oraclecloud.com', 'CX_1', 'ethiopia'),
  oracleJobs('IOM, UN Migration', 'fa-evlj-saasfaprod1.fa.ocs.oraclecloud.com', 'CX_1', 'ethiopia'),
  greenhouseJobs('One Acre Fund', 'oneacrefund'),
  greenhouseJobs('GiveDirectly', 'givedirectly'),
  greenhouseJobs('GOAL', 'goal'),
  greenhouseJobs('Winrock International', 'winrock'),
  greenhouseJobs('Resolve to Save Lives', 'resolvetosavelives'),
  { name: 'Vintage Technologies', load: vintage },
  { name: 'Perago Systems', load: perago },
  linkedJobs('Ethiopian Electric Utility', 'https://www.eeu.gov.et/en/careers', '/en/careers/[\\w-]+', /Open vacancies/i),
];
