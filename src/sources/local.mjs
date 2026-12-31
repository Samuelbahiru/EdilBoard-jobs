// Employers in Ethiopia. Each reader returns every tech job on the employer's own page.
import { getText } from '../http.mjs';
import { isTech } from '../filter.mjs';
import { decode, plain, readDate, readDeadline, readDescription } from '../text.mjs';

const all = async (items, fn) => (await Promise.all(items.map(fn))).filter(Boolean);
const uniqueBy = (a, key) => [...new Map(a.map((x) => [key(x), x])).values()];
const base = { local: true, mode: 'On-site', place: 'Addis Ababa', type: '', pay: '', posted: null, closes: null, about: '', duties: [], needs: [] };
/** A page that suddenly has no jobs at all has usually changed its design. Say so instead of deleting our jobs. */
const mustFind = (items, what) => {
  if (!items.length) throw new Error(`found no jobs, the ${what} page may have changed`);
  return items;
};

/** A Google form that is closed sends visitors to a "closedform" page. */
async function formIsOpen(url) {
  if (/closedform/.test(url)) return false;
  if (!/forms\.gle|docs\.google\.com\/forms/.test(url)) return true;
  try {
    return !/closedform|no longer accepting responses/i.test(await getText(url));
  } catch {
    return false; // private or deleted form
  }
}

async function dashen() {
  const html = await getText('https://dashenbanksc.com/careers/');
  const posts = mustFind([...html.matchAll(/<h2 class="entry-title">\s*<a href="([^"]+)">([\s\S]*?)<\/a>[\s\S]*?class="published">([^<]*)</g)], 'Dashen Bank');
  return all(posts.map((m) => ({ url: m[1], title: plain(m[2]), posted: readDate(m[3]) })).filter((p) => isTech(p.title)), async (p) => {
    const page = await getText(p.url);
    const start = page.search(/<h[23][^>]*>\s*<strong>\s*Job (Title|Summary)/i);
    const body = page.slice(start < 0 ? 0 : start, page.indexOf('latestupdates') > start ? page.indexOf('latestupdates') : undefined);
    const apply = body.match(/href="(https:\/\/career\d*\.sapsf[^"]+)"/);
    const place = p.title.match(/\bfor (Addis Ababa|[A-Z]\w+(?: [A-Z]\w+)?)$/);
    return {
      ...base, title: p.title.replace(/\s+for Addis Ababa$/i, ''), company: 'Dashen Bank', place: place ? place[1] : base.place, posted: p.posted,
      closes: readDeadline(plain(body)), ...(start < 0 ? {} : readDescription(body, { title: p.title })), url: p.url, applyUrl: apply ? decode(apply[1]) : p.url,
    };
  });
}

async function lastMileHealth() {
  const html = await getText('https://lastmilehealth.applytojob.com/apply');
  const rows = mustFind([...html.matchAll(/list-group-item-heading'>\s*<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?fa-map-marker'><\/i>([^<]*)/g)], 'Last Mile Health');
  return all(rows.map((m) => ({ url: m[1].trim(), title: plain(m[2]), place: plain(m[3]) })).filter((r) => /ethiopia/i.test(r.place) && isTech(r.title)), async (r) => {
    const page = await getText(r.url);
    const from = page.indexOf('id="job-description"');
    const body = page.slice(page.indexOf('>', from) + 1, page.search(/<form|id=['"]resumator-apply|class='col col-xs-5/) > from ? page.search(/<form|id=['"]resumator-apply|class='col col-xs-5/) : undefined);
    const text = plain(body);
    const role = body.search(/>\s*(About the (Role|Position|Job)|Position Summary|Job Summary|The Role|Role Summary|Position Overview|Overview|What You)/i);
    return {
      ...base, title: r.title.replace(/\s*\(Ethiopia\)$/i, ''), company: 'Last Mile Health', place: r.place.replace(/,?\s*Ethiopia$/i, '') || base.place,
      type: plain((page.match(/id='resumator-job-employment'[^>]*>([\s\S]*?)<\/div>/) ?? [])[1]),
      posted: readDate((text.match(/posted on (.{8,30})/i) ?? [])[1]), closes: readDeadline((text.match(/applications? clos.{0,60}/i) ?? [''])[0]),
      ...readDescription(role > 0 ? '<p' + body.slice(role) : body, { title: r.title }), url: r.url, applyUrl: r.url,
    };
  });
}

async function niyat() {
  const site = 'https://erp.niyatconsultancy.com';
  // The visible list leaves some open jobs out, but the sitemap has every one.
  const map = await getText(site + '/sitemap.xml');
  const rows = mustFind([...map.matchAll(/<loc>[^<]*(\/jobs\/([\w-]+)-\d+)<\/loc>/g)], 'Niyat').map((m) => ({ url: site + m[1], title: m[2].replaceAll('-', ' ') }));
  return all(rows.filter((r) => isTech(r.title)), async (r) => {
    const page = await getText(r.url).catch((e) => {
      if (/^40[34] /.test(e.message)) return null; // the employer closed this job
      throw e;
    });
    if (!page) return null;
    const meta = (n) => (page.match(new RegExp(`itemprop="${n}" content="([^"]*)"`)) ?? [])[1] ?? '';
    const body = page.slice(page.indexOf('placeholder="Job Description'), page.indexOf('</main>'));
    const company = plain(meta('name'));
    return {
      ...base, title: plain((page.match(/itemprop="title" content="([^"]*)"/) ?? [])[1]) || r.title, company: /^[^a-z]+$/.test(company) ? company.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()).replace(/\bPlc\b/, 'PLC') : company || 'Niyat Consultancy',
      place: plain((page.match(/itemprop="addressLocality">([^<]*)/) ?? [])[1]) || base.place, type: meta('employmentType').replace('-', ' '), posted: readDate(meta('datePosted')),
      closes: readDate(meta('validThrough')) ?? readDeadline(plain(body)), ...readDescription('<div ' + body, { title: r.title }), url: r.url, applyUrl: r.url,
    };
  });
}

async function anbesa() {
  const html = await getText('https://anbesabank.com/index.php/careers/');
  const cell = (row, name) => plain((row.match(new RegExp(`class="${name}"[^>]*>([\\s\\S]*?)</td>`)) ?? [])[1]);
  const rows = mustFind(html.split(/<tr\b/).filter((r) => /class="department"/.test(r) && /class="last-date"/.test(r)), 'Anbesa Bank');
  return rows.map((r) => ({
    ...base, title: cell(r, 'department'), company: 'Anbesa Bank', place: /head office/i.test(cell(r, 'location')) ? 'Addis Ababa' : cell(r, 'location'), closes: readDate(cell(r, 'last-date')),
    needs: cell(r, 'job-role').split('•').map((t) => t.trim()).filter(Boolean), url: 'https://anbesabank.com/index.php/careers/',
    applyUrl: decode((r.match(/href="(https?:[^"]+)"/) ?? [])[1] ?? 'https://anbesabank.com/index.php/careers/'),
  })).filter((j) => isTech(j.title));
}

async function kifiya() {
  const html = await getText('https://kifiya.com/work-with-us/');
  const blocks = mustFind(html.split(/<p>\s*Application deadline/i).slice(1), 'Kifiya');
  const rows = blocks.map((b) => {
    const p = [...b.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/g)].map((m) => plain(m[1])).filter(Boolean);
    const at = p.findIndex((t) => /^location:?$/i.test(t));
    const title = p.find((t, i) => i < 4 && t.length < 90 && !/^:?\s*\d|^location/i.test(t)) ?? '';
    const place = at > 0 && p[at + 1] && !/:$/.test(p[at + 1]) ? p[at + 1].replace(/\s*[|/]\s*/g, ' or ') : '';
    return { title, place, url: (b.match(/href="(https:\/\/kifiya\.com\/[^"]+)"/) ?? [])[1] };
  });
  return all(uniqueBy(rows.filter((r) => r.url && isTech(r.title)), (r) => r.url), async (r) => {
    const page = await getText(r.url);
    const text = plain(page.slice(page.indexOf('<body')));
    // Some buttons on the page open the wrong job. Then the text would be about another job.
    const words = r.title.toLowerCase().match(/[a-z]{4,}/g)?.filter((w) => !/senior|lead|head|officer|manager/.test(w)) ?? [];
    const heading = plain((page.match(/<title>([\s\S]*?)<\/title>/) ?? [])[1]).toLowerCase();
    if (words.length && !words.some((w) => heading.includes(w))) return null;
    const from = page.search(/>\s*(Role Overview|Job Overview|Job Summary|Position Overview|Role Summary|About the Role|What You.{1,8}ll Do)/i);
    return {
      ...base, title: r.title, company: 'Kifiya', place: r.place || base.place, type: /full.?time/i.test(text) ? 'Full time' : '',
      posted: readDate((page.match(/"datePublished":"([^"]+)"/) ?? [])[1]), closes: readDeadline(text), ...(from < 0 ? {} : readDescription('<p' + page.slice(from, from + 40_000), { title: r.title })), url: r.url, applyUrl: r.url,
    };
  });
}

async function zergaw() {
  const page = 'https://zergaw.com/careers/';
  const html = await getText(page);
  const blocks = mustFind(html.split(/elementor-heading-title[^>]*>\s*(?:Full|Part).?Time\s*</i).slice(1), 'Zergaw');
  const jobs = blocks.map((b) => {
    const title = plain((b.match(/elementor-heading-title[^>]*>([\s\S]*?)<\/h2>/) ?? [])[1]).replace(/!+$/, '').trim();
    return { ...base, title, company: 'Zergaw Cloud', type: 'Full time', closes: readDeadline(plain(b)), ...readDescription(b.slice(b.indexOf('<p>')).split(/>\s*Close\s*</)[0], { title }), url: page, applyUrl: decode((b.match(/href="(https:\/\/(?:forms\.gle|docs\.google)[^"]+)"/) ?? [])[1] ?? '') };
  }).filter((j) => isTech(j.title) && j.applyUrl);
  // The page keeps old jobs and gives no dates, so only jobs whose form still takes answers count.
  return all(uniqueBy(jobs, (j) => j.applyUrl), async (j) => ((await formIsOpen(j.applyUrl)) ? j : null));
}

async function ashewa() {
  const site = 'https://erp.ashewatechnology.com';
  const html = await getText(site + '/jobs');
  const cards = mustFind(html.split(/class="card h-100/).slice(1), 'Ashewa');
  const field = (c, n) => plain((c.match(new RegExp(`${n}:</strong>([\\s\\S]*?)</p>`)) ?? [])[1]);
  return all(cards, async (c) => {
    const title = plain((c.match(/<h5[^>]*>([\s\S]*?)<\/h5>/) ?? [])[1]);
    const url = site + (c.match(/href="(\/job\/detail\/\d+)"/) ?? [])[1];
    if (!isTech(title)) return null;
    const page = await getText(url);
    const pay = field(c, 'Salary');
    return {
      ...base, title, company: 'Ashewa Technology', type: plain((c.match(/class="badge[^>]*>([^<]*)/) ?? [])[1]), pay: /\d/.test(pay) ? `${pay} birr` : '', closes: readDate(field(c, 'Deadline')),
      posted: readDate(plain((page.match(/Posted Date<\/small>([\s\S]*?)<\/strong>/) ?? [])[1])), ...readDescription(page.slice(page.search(/Duties and Resp/i) - 30, page.indexOf('Quick Overview'))), url, applyUrl: url,
    };
  });
}

async function ethiopianAirlines() {
  const url = 'https://corporate.ethiopianairlines.com/AboutEthiopian/careers/vacancies';
  const html = await getText(url);
  const posts = mustFind(html.split(/<div id="collapse\w+_\d+"/).slice(1), 'Ethiopian Airlines');
  const field = (p, n) => plain((p.match(new RegExp(`<strong>${n} : </strong>([\\s\\S]*?)</div>`)) ?? [])[1]);
  return posts.map((p) => {
    const place = field(p, 'Location');
    const text = plain(p);
    return {
      ...base, title: field(p, 'Position'), company: 'Ethiopian Airlines', place: /email|office|addis/i.test(place) || !place ? base.place : place,
      closes: readDate((text.match(/Closing Date\s*:?\s*(.{0,30})/i) ?? [])[1]?.replace(/,(?=\d)/, ', ')), ...readDescription(p.slice(p.indexOf('id="Note"') + 10)), url, applyUrl: url,
    };
  }).filter((j) => isTech(j.title));
}

export const localSources = [
  { name: 'Dashen Bank', load: dashen },
  { name: 'Last Mile Health', load: lastMileHealth },
  { name: 'Niyat Consultancy', load: niyat },
  { name: 'Anbesa Bank', load: anbesa },
  { name: 'Kifiya', load: kifiya },
  { name: 'Zergaw Cloud', load: zergaw },
  { name: 'Ashewa Technology', load: ashewa },
  { name: 'Ethiopian Airlines', load: ethiopianAirlines },
];
