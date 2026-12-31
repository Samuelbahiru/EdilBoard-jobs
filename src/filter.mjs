// Decides which jobs are tech jobs, and which ones are too old to show.
const TECH =
  /\b(software|programmer|full.?stack|front.?end|back.?end|web (developer|designer|engineer|master)|(android|ios|mobile|flutter|react|node|java|javascript|python|php|laravel|django|\.net|odoo|wordpress|drupal|ruby|golang|rust|unity|game|web3|blockchain|application|app|api|erp|database|systems?|bi|sharepoint|salesforce)\W+(\w+\W+)?(developer|engineer|programmer|architect|administrator|analyst|officer|specialist|manager)|developer|devops|devsecops|sre|site reliability|network (engineer|admin\w*|officer|technician|specialist)|(system|systems) (development|admin\w*)|it (officer|support|manager|expert|infrastructure|applications?|specialist|technician|security|audit\w*|risk|service|implementation|operations|head|director|trainer|project)|ict|data (engineer|analyst|analytics|scien\w*|architect|quality|cent(er|re)|warehouse|platform)|database|dba|cyber\w*|(information|application|cloud|network|product) security|security (engineer|analyst|architect)|information (technology|systems?)|cloud|ui|ux|ui\/ux|product designer|qa|quality assurance engineer|test (engineer|automation)|sdet|machine learning|ml|artificial intelligence|ai|platform engineer\w*|infrastructure engineer|computer|(technology|software|programming|it|tech) (intern|internship|trainee|graduate)|digital (health|systems?|transformation|banking|product)|technical (support|product|lead|architect|writer)|solutions? (architect|engineer)|tech (lead|support)|chief (technology|information)|cto|cio|computer vision|robotics|embedded|firmware)\b/i;
// Words that make a match a different profession.
const NOT_TECH =
  /\b(sales|account (executive|manager)|recruit\w*|talent|marketing|marketer|seo|mechanical|civil|electro.?mechanical|electrical|business development|customer success|accountant|accounting|copywriter|cashier|nurse|teacher|tutor|driver|legal|counsel|attorney|video editor|virtual assistant|payroll|partnerships?|alliances?|content creator|customer support specialist|loan|cash|credit|business relationship)\b/i;
// Paid tasks for training AI models. They are not real tech jobs, and they flood the list.
const AI_GIG = /\b(ai (task|train\w*|tutor|evaluat\w*|annotat\w*|code licensing)|annotat\w*|data label\w*|rater|rlhf|code owners|ai research project|profit share|prompt (writer|evaluator)|llm (trainer|evaluator))\b/i;

export const isTech = (title) => TECH.test(title) && !NOT_TECH.test(title) && !AI_GIG.test(title);

export const DAY = 864e5;
// How long we show a job with no closing date. A local employer's own page still lists it, so it may stay longer.
// The app always shows the posting date, so people can judge.
export const NO_DATE_DAYS = { local: 180, remote: 30 };

export const dayOf = (ms) => new Date(ms).toISOString().slice(0, 10);
/** Today in Addis Ababa (UTC+3), because closing dates are local dates. */
export const todayInAddis = (now) => dayOf(now + 3 * 36e5);

/** True while a job should stay in the list. */
export function isOpen(job, now) {
  if (job.closes) return job.closes >= todayInAddis(now);
  const from = Date.parse(job.posted ?? job.firstSeen);
  return Number.isFinite(from) && now - from <= NO_DATE_DAYS[job.local ? 'local' : 'remote'] * DAY;
}

const PLACES = 'United States|USA|U\\.S\\.A?\\.?|US|UK|United Kingdom|Canada|Mexico|Brazil|Argentina|Chile|Colombia|LATAM|Latin America|North America|Europe|EU|Spain|Sweden|Norway|Denmark|Finland|Switzerland|Austria|Greece|Hungary|Czechia|Croatia|Cyprus|Portugal|France|Germany|Poland|Romania|Bulgaria|Ireland|Netherlands|Italy|Serbia|Ukraine|Turkey|India|Pakistan|Philippines|Vietnam|Thailand|Australia|New Zealand|Japan|Singapore|Israel|Nigeria|Kenya|South Africa|Egypt|APAC|Asia';
const PLACE_IN_TITLE = new RegExp(`(?:^|[^\\p{L}])(?:${PLACES})(?:$|[^\\p{L}])`, 'u');
const ONLY_THERE = new RegExp(`(?:remote (?:in|within|from|across)|(?:must|need to|should) (?:be )?(?:based|located|live|living|reside|residing) in|(?:candidates|applicants|position|role|location:?)[^.]{0,30} (?:based|located) in|authori[sz]ed to work in|eligible to work in|residents? of|open to (?:candidates|applicants) in)(?: the)? (?:${PLACES})\\b`);
const US_STAFF = /\bTS\/SCI\b|security clearance|401\s?\(?k|\b(US|U\.S\.)[- ](based|only|residents|citizen)|san francisco, ca|based in (colorado|california|san francisco)|pay ranges? for this role|equal opportunity employer.{0,200}(veteran|disability)/i;
const FOR_ALL = /\b(anywhere in the world|work from anywhere|worldwide|globally remote|global remote|any country|any location|no geographic restrictions?|all countries|africa|ethiopia)\b/i;

/** Some feeds say "Worldwide" for jobs that are really for one country. The job text decides. */
export function openToEthiopia(title, text, { needsProof = false } = {}) {
  if (/ethiopia/i.test(text)) return true;
  if (PLACE_IN_TITLE.test(title) || ONLY_THERE.test(text)) return false;
  if (/\bTS\/SCI\b/.test(title)) return false;
  return FOR_ALL.test(text) || (!needsProof && !US_STAFF.test(text));
}

const squash = (s) => s.toLowerCase().replace(/&/g, 'and').replace(/\b(plc|s\.?c\.?|inc|ltd|llc|gmbh)\b/g, '').replace(/[^\p{L}\p{N}]/gu, '');
export const sameJobKey = (j) => `${squash(j.title)}|${squash(j.company)}`;
