import assert from 'node:assert/strict';
import { test } from 'node:test';
import { merge, loadAll } from '../src/collect.mjs';
import { isOpen, isTech, openToEthiopia, sameJobKey } from '../src/filter.mjs';
import { isAllowed, parseRobots } from '../src/http.mjs';
import { isWorldwide, payText, readWwr } from '../src/sources/remote.mjs';
import { readJobPosting, readWpList } from '../src/sources/systems.mjs';
import { plain, readDate, readDeadline, readDescription, shorten } from '../src/text.mjs';

const NOW = Date.parse('2027-01-01T09:00:00Z');
const job = (o = {}) => ({ title: 'Software Engineer', company: 'A Bank', local: true, posted: '2026-12-30', closes: null, url: 'https://a.et/1', type: 'Full-Time', ...o });
const src = (name, o = {}) => ({ name, ...o });

test('robots.txt: our group wins over *, and the longest rule decides', () => {
  const rules = parseRobots('User-agent: *\nDisallow: /api/\nAllow: /api/open\n\nUser-agent: OtherBot\nDisallow: /');
  assert.equal(isAllowed(rules, '/api/jobs'), false);
  assert.equal(isAllowed(rules, '/api/open/1'), true);
  assert.equal(isAllowed(rules, '/jobs'), true);
  assert.equal(isAllowed(parseRobots('User-agent: EdilBoardBot\nDisallow: /\n\nUser-agent: *\nAllow: /'), '/jobs'), false);
  assert.equal(isAllowed(parseRobots('User-agent: *\nDisallow: /*.pdf$'), '/a.pdf'), false);
  assert.equal(isAllowed(parseRobots('User-agent: *\nDisallow:'), '/a'), true);
});

test('dates are read, and unclear dates are not guessed', () => {
  assert.equal(readDate('Dec 29, 2026'), '2026-12-29');
  assert.equal(readDate('21 December 2026'), '2026-12-21');
  assert.equal(readDate('2026-09-03T10:00:00+00:00'), '2026-09-03');
  assert.equal(readDate('04/05/2026'), null);
  assert.equal(readDeadline('Role posted December 1, 2026. Applications close on January 04, 2027.'), '2027-01-04');
  assert.equal(readDeadline('We started on January 4, 2020.'), null);
});

test('tech jobs are kept and other jobs are not', () => {
  for (const t of ['Senior Software Engineer', 'IT Officer', 'UI/UX Designer', 'Data Engineer', 'Network Administrator', 'Coordinator, Digital Health', 'System Development Engineer I', 'Cyber Security Expert', 'Technology Internship']) assert.equal(isTech(t), true, t);
  for (const t of ['Civil Engineer', 'Accountant', 'Software Sales Manager', 'AI Task Creation', 'Electrical Engineer', 'Branch Manager', 'Driver', 'Data Annotator']) assert.equal(isTech(t), false, t);
});

test('remote jobs for one country only are removed', () => {
  assert.equal(openToEthiopia('Engineer | Spain | Remote', 'Work from anywhere'), false);
  assert.equal(openToEthiopia('Engineer', 'You must be based in the United States.'), false);
  assert.equal(openToEthiopia('Engineer', 'Join our remote team.'), true);
  assert.equal(openToEthiopia('Engineer', 'Join our remote team.', { needsProof: true }), false);
  assert.equal(openToEthiopia('Engineer', 'Work from anywhere in the world.', { needsProof: true }), true);
  assert.equal(isWorldwide({ region: 'Anywhere in the World', country: 'Canada', state: '' }), false);
  assert.equal(isWorldwide({ region: 'Anywhere in the World', country: '', state: '' }), true);
  assert.equal(isWorldwide({ region: 'USA Only', country: '', state: '' }), false);
});

test('a job closes after its last day, in Addis Ababa time', () => {
  assert.equal(isOpen(job({ closes: '2027-01-01' }), NOW), true);
  assert.equal(isOpen(job({ closes: '2026-12-31' }), NOW), false);
  assert.equal(isOpen(job({ closes: '2027-01-01' }), Date.parse('2027-01-01T21:30:00Z')), false);
  assert.equal(isOpen(job({ local: false, posted: '2026-11-01' }), NOW), false);
  assert.equal(isOpen(job({ posted: '2026-11-01' }), NOW), true);
  assert.equal(isOpen(job({ posted: '2025-10-03' }), NOW), false);
});

test('the description is split into about, duties and needs', () => {
  const d = readDescription('<h3>Job Summary</h3><p>You will build the mobile banking app used by millions of customers.</p><p><strong>Key Responsibilities</strong></p><ul><li>Write clean code for the app</li><li>Test every release</li></ul><h3>Requirements</h3><p>• Degree in Computer Science</p><h3>Benefits</h3><ul><li>Free lunch every single day</li></ul>');
  assert.match(d.about, /^You will build/);
  assert.deepEqual(d.duties, ['Write clean code for the app', 'Test every release']);
  assert.deepEqual(d.needs, ['Degree in Computer Science']);
});

test('small headings inside the duties do not end them, a new part does', () => {
  const d = readDescription('<p><b>What you will do</b></p><h4>Models</h4><ul><li>Train the first model</li></ul><h4>Pipelines</h4><ul><li>Build a data pipeline</li></ul><h3>Our Values</h3><ul><li>We love our customers</li></ul>');
  assert.deepEqual(d.duties, ['Train the first model', 'Build a data pipeline']);
});

test('line breaks in the page code do not cut a sentence', () => {
  const d = readDescription('<h3>Responsibilities</h3><ul><li>Conduct user\n  research and\n  surveys</li></ul>');
  assert.deepEqual(d.duties, ['Conduct user research and surveys']);
});

test('text helpers', () => {
  assert.equal(plain('<p>A&amp;B&nbsp;<b>x</b></p><script>bad()</script>'), 'A&B x');
  assert.ok(shorten('word '.repeat(100), 50).length <= 51);
  assert.equal(payText(null, null, 'USD', 'annual'), '');
  assert.equal(payText(60000, 125000, 'EUR', 'annual'), 'EUR 60,000 to 125,000 a year');
  assert.equal(sameJobKey(job({ company: 'Dashen Bank S.C.' })), sameJobKey(job({ company: 'dashen bank' })));
});

test('We Work Remotely items are read', () => {
  const [j] = readWwr('<item><title>Acme: Go: Developer</title><region>Anywhere in the World</region><country></country><description>&lt;p&gt;Hi&lt;/p&gt;</description><pubDate>Thu, 31 Dec 2026 10:00:00 +0000</pubDate><link>https://w.com/1</link></item>');
  assert.deepEqual([j.title, j.company, j.posted, j.closes, j.html], ['Go: Developer', 'Acme', '2026-12-31', null, '<p>Hi</p>']);
});

test('a source that fails keeps its old jobs', async () => {
  const first = merge([], [{ source: src('A'), ok: true, jobs: [job()] }], NOW);
  assert.equal(first.length, 1);
  assert.equal(first[0].type, 'Full time');
  const results = await loadAll([src('A', { load: async () => { throw new Error('site is down'); } })], NOW, () => true);
  assert.equal(results[0].ok, false);
  assert.deepEqual(merge(first, results, NOW + 18e5), first);
});

test('a job removed by the employer leaves the list, but not from a feed that shows only new jobs', () => {
  const old = merge([], [{ source: src('A'), ok: true, jobs: [job()] }], NOW);
  assert.equal(merge(old, [{ source: src('A'), ok: true, jobs: [] }], NOW).length, 0);
  assert.equal(merge(old, [{ source: src('A', { partial: true }), ok: true, jobs: [] }], NOW).length, 1);
});

test('first-seen time stays, copies go, local jobs come first, bad links are dropped', () => {
  const one = merge([], [{ source: src('A'), ok: true, jobs: [job()] }], NOW);
  const later = NOW + 36e5;
  const remote = job({ local: false, company: 'Zed', posted: '2027-01-01', url: 'https://z.com/1' });
  const list = merge(one, [{ source: src('A'), ok: true, jobs: [job(), job({ url: 'https://a.et/copy' }), job({ title: 'IT Officer', url: 'javascript:alert(1)' })] }, { source: src('Z'), ok: true, jobs: [remote] }], later);
  assert.deepEqual(list.map((j) => j.company), ['A Bank', 'Zed']);
  assert.equal(list[0].firstSeen, one[0].firstSeen);
  assert.equal(list[0].checked, new Date(later).toISOString());
});

test('the shared bank job system is read', () => {
  const [j] = readWpList('<li class="post-1 job_listing type"><a href="https://a.et/job/it/"><h3>IT Officer</h3><div class="location"> Addis Ababa </div><time datetime="2026-12-26">x</time></a></li>');
  assert.deepEqual(j, { url: 'https://a.et/job/it/', title: 'IT Officer', place: 'Addis Ababa', posted: '2026-12-26' });
  assert.equal(readJobPosting('<script type="application/ld+json">{"@type":"JobPosting","validThrough":"2027-01-01"}</script>').validThrough, '2027-01-01');
  assert.equal(readJobPosting('<script type="application/ld+json">{broken</script>'), null);
});
