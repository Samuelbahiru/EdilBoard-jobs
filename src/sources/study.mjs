// Scholarships, fellowships, internships and training that people in Ethiopia can apply for.
import { dayOf, todayInAddis } from '../filter.mjs';
import { loadFeed } from '../feed.mjs';
import { readDate, shorten } from '../text.mjs';

const COUNTRIES = 'Australia|Austria|Belgium|Brunei|Canada|China|Czech Republic|Denmark|Egypt|Estonia|Ethiopia|Finland|France|Germany|Ghana|Greece|Hong Kong|Hungary|India|Indonesia|Ireland|Israel|Italy|Japan|Kenya|Korea|Luxembourg|Malaysia|Malta|Morocco|Netherlands|New Zealand|Norway|Poland|Portugal|Qatar|Romania|Russia|Rwanda|Saudi Arabia|Scotland|Singapore|South Africa|Spain|Sweden|Switzerland|Taiwan|Thailand|Turkey|Türkiye|UAE|Uganda|UK|USA';
const PLACE = new RegExp(`\\b(${COUNTRIES})\\b`);
const LONG = [[/\b(United States|U\.S\.A?\.?|America)(?![\w])/, 'USA'], [/\b(United Kingdom|London|Oxford|Cambridge|England)\b/, 'UK'], [/\bUnited Arab Emirates|Dubai|Abu Dhabi\b/, 'UAE'], [/\bEurope\b/, 'Europe'], [/\bonline|virtual\b/i, 'Online']];
/** Where the study takes place, if the title or the site's own labels say it. */
export function placeOf(title, tags = []) {
  for (const s of [title, ...tags.filter((t) => t.length < 40)]) {
    const m = s.match(PLACE);
    if (m) return m[1];
    for (const [re, name] of LONG) if (re.test(s)) return name;
  }
  return '';
}

const LEVELS = [['PhD', /\b(ph\.?d|doctora\w*)\b/i], ['Masters', /\b(masters?|master[’']s|msc|mba|postgraduate|graduate (school|stud\w+|scholar\w*))\b/i], ['Bachelor', /\b(bachelor\w*|undergraduates?|first degree)\b/i], ['Fellowship', /\bfellow(ship)?s?\b/i], ['Internship', /\bintern(ship)?s?\b/i], ['Training', /\b(training|summer (school|course|program\w*)|bootcamp|short course|exchange program\w*|certificate)\b/i]];
export const levelsOf = (s) => LEVELS.filter(([, re]) => re.test(s)).map(([n]) => n).slice(0, 3);

const WANTED = /\b(scholarships?|scholars?|fellow(ship)?s?|intern(ship)?s?|studentships?|master[’']?s|ph\.?d|training|bootcamp|summer school|exchange program\w*)\b/i;
const NOT_ONE = /^(top )?\d+\+? |\btop \d+|^new scholarships|^(fully funded )?scholarships (in|for)\b|^(how|why|what|when|best|list)\b|\b(hot job|contest|prize|award|grant|competition|consultancy|challenge)s?\b/i;
// For citizens of other countries only.
const OTHER_PEOPLE = /\b(for|to) (\w+ ){0,3}(nigerians?|ghanaians?|kenyans?|south africans?|ugandans?|indians?|pakistanis?|asians?|americans?|us citizens|west africans?|europeans?|rwandans?|zimbabweans?|egyptians?|indigenous)\b|\b(nigerian|ghanaian|kenyan|south african|ugandan|asean|american|canadian) (\w+ )?(students|citizens|youth|graduates|undergraduates?|media|nationals)|\b(jamb|nysc|ptdf|white house|northern nigeria|petroleum technology development)\b/i;
const OTHER_TAG = /^(US citizens|Asians|Closed|Scholarships (for Nigerians|in Nigeria)|Nigeria|Ghana|Kenya|South Africa|Uganda|Hot Jobs|Contests|Grants|Our Blog|Weekly Roundup|List of|High School Scholarships|Conferences)$/i;
const REGION = /^(Africa|America|Asia|Europe|Australia and Oceania|Middle East)$/;
// Fields that are far from technology. General scholarships for any field stay.
const OTHER_FIELD = /\b(journalis\w+|media professionals|nurs\w+|midwi\w+|medic(al|ine)|health\s?care|global health|translational|diplomats?|government representatives|public health|emergency|epidemiolog\w+|agri\w+|forestry|conservation|insurance|music|sound studies|theolog\w+|law\b|legal|dance|theat(re|er)|film\w*|arts?\b|museum|philanthrop\w*|marine|veterinar\w+|sports?)\b/i;

export function wanted({ title, tags = [] }) {
  const regions = tags.filter((t) => REGION.test(t));
  return WANTED.test(title) && !NOT_ONE.test(title) && !OTHER_PEOPLE.test(title) && !OTHER_FIELD.test(title)
    && !tags.some((t) => OTHER_TAG.test(t)) && (!regions.length || regions.includes('Africa'));
}

/** The closing date, only when the post itself says "deadline". */
export function closesOf(text) {
  const m = text.match(/\b(?:application )?(?:deadline|closing date|apply (?:by|before))\b[^\d.]{0,40}/i);
  return m ? readDate(text.slice(m.index, m.index + m[0].length + 30).split(/[.;] /)[0]) : null;
}
const withoutDate = (s) => s.replace(/^\s*(application )?deadline:?\s*(unspecified|ongoing|rolling|varies|[^.]{0,14}\d{1,2}[^.]{0,14}20\d\d)\s*/i, '').replace(/^[,\s]*(at )?\d{1,2}[:.]\d\d\s*(am|pm)?\s*(\(?[A-Z]{2,4}\)?\s+(?=[A-Z]))?/i, '');
const tidyTitle = (s) => s.replace(/\s*[|(]\s*(fully funded|how to apply|apply now|step.by.step)[^|]*$/i, '').replace(/\s*\((fully funded)[^)]*\)/i, '').replace(/^The (?=[A-Z])/, '').trim();

// Only some sites use labels for the country of study. On the others a country label means who can apply.
const feed = (name, url, more, placeTags = false) => ({
  name,
  async load({ known, now }) {
    // The first time we also read older pages. After that the newest page is enough.
    return (await loadFeed(url, known ? 1 : more)).filter(wanted).map((e) => {
      const all = `${e.title}. ${e.tags.filter((t) => t.length < 60).join('. ')}. ${e.text} ${e.full.slice(0, 1500)}`;
      const about = withoutDate(e.full && e.text.length < 80 ? e.full : e.text).replace(/…$/, '').trim();
      return { title: tidyTitle(e.title), place: placeOf(e.title, placeTags ? e.tags.filter((t) => !/africa|nigeria/i.test(t)) : []), levels: levelsOf(`${e.title}. ${e.tags.filter((t) => t.length < 40).join('. ')}`), funded: /fully.funded|full(y)? scholarship|full tuition/i.test(all), closes: closesOf(`${e.text} ${e.full}`), about: shorten(about, 420), posted: dayOf(e.at), url: e.url };
    }).filter((s) => !s.closes || s.closes >= todayInAddis(now));
  },
});

export const studySources = [
  feed('Opportunities for Africans', 'https://www.opportunitiesforafricans.com/feed/', 6),
  feed('Opportunity Desk', 'https://opportunitydesk.org/feed/', 6),
  feed('Scholars4Dev', 'https://www.scholars4dev.com/feed/', 6, true),
  feed('Scholarship Region', 'https://www.scholarshipregion.com/feed/', 5, true),
];
