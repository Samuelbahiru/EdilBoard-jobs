import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanUrl, isUnsafe, readFeed, sameThing } from '../src/feed.mjs';
import { LISTS, mergeItems } from '../src/more.mjs';
import { closesOf, levelsOf, placeOf, wanted } from '../src/sources/study.mjs';
import { freeClaim, kindOf } from '../src/sources/tools.mjs';

const NOW = Date.parse('2027-01-01T09:00:00Z');
const [study, , news] = LISTS;

test('RSS and Atom are read into one shape', () => {
  const [a] = readFeed('<rss><item><title><![CDATA[A &#8211; B]]></title><link>https://a.org/x?utm_source=rss&amp;id=2</link><pubDate>Fri, 01 Jan 2027 08:00:00 +0000</pubDate><category><![CDATA[Masters]]></category><description>&lt;p&gt;Hello there&lt;/p&gt; The post A appeared first on Site.</description></item></rss>');
  assert.deepEqual([a.title, a.url, a.text, a.tags], ['A – B', 'https://a.org/x?id=2', 'Hello there', ['Masters']]);
  const [b] = readFeed('<feed><entry><title type="html">T</title><link rel="alternate" type="text/html" href="https://b.org/y" /><published>2027-01-01T08:00:00Z</published><summary>S</summary></entry></feed>');
  assert.deepEqual([b.title, b.url, b.text], ['T', 'https://b.org/y', 'S']);
  assert.equal(cleanUrl('javascript:alert(1)'), null);
});
test('scholarships: only the ones people in Ethiopia can use', () => {
  const ok = (title, tags) => wanted({ title, tags });
  assert.ok(ok('KU Leuven Scholarship for African Students in Belgium 2027'));
  assert.ok(ok('OpenAI Foundation Fellowship 2027 for AI Engineers', ['Fellowships']));
  assert.ok(!ok('White House Fellows Program 2027-2028', ['Fellowships', 'America']));
  assert.ok(!ok('PTDF Overseas Scholarship Scheme 2027'));
  assert.ok(!ok('Graduate Internship for South African students'));
  assert.ok(!ok('Fellowship for Community Journalism 2027'));
  assert.ok(!ok('Top 10 Scholarships in Belgium for International Students'));
  assert.ok(!ok('Women Scholarship', ['Scholarships for Nigerians']));
});
test('scholarship facts come from the post', () => {
  assert.equal(closesOf('Application Deadline: 10th February 2027 Applications are open'), '2027-02-10');
  assert.equal(closesOf('Deadline: January 24, 2027 Applications'), '2027-01-24');
  assert.equal(closesOf('Deadline: Unspecified. Founded 3 May 2020'), null);
  assert.equal(closesOf('The course starts 1 May 2027'), null);
  assert.equal(placeOf('Masters at SOAS University of London'), 'UK');
  assert.equal(placeOf('Fellowship for African Professionals'), '');
  assert.deepEqual(levelsOf('Undergraduate, Masters & PhD Scholarship'), ['PhD', 'Masters', 'Bachelor']);
});
test('the same scholarship on two sites is shown once, with its closing date', () => {
  assert.ok(sameThing('Hyundai Motor Group Scholarship SOAS University of London 2027', 'Hyundai Motor Group Scholarships 2027/2028 for young Africans to study at SOAS University of London'));
  assert.ok(!sameThing('University of Leeds International Excellence Scholarships 2027', 'University of Reading International PhD Studentships 2027'));
  const s = (o) => ({ title: 'KAIST Graduate Research Award', url: 'https://a.org/1', posted: '2026-12-30', closes: null, ...o });
  const got = mergeItems([], [{ source: { name: 'A' }, ok: true, jobs: [s()] }, { source: { name: 'B' }, ok: true, jobs: [s({ url: 'https://b.org/1', closes: '2027-02-01', posted: '2026-12-20' })] }], study, NOW);
  assert.deepEqual(got.map((i) => [i.source, i.closes]), [['B', '2027-02-01']]);
});
test('old items stay until they are too old, and a failed source keeps its items', () => {
  const old = [{ id: 'x', title: 'Old news story', url: 'https://a.org/1', at: '2026-12-31T00:00:00Z', region: 'World', source: 'A', firstSeen: '2026-12-31T00:00:00Z' }, { id: 'y', title: 'Very old one', url: 'https://a.org/2', at: '2026-12-20T00:00:00Z', region: 'World', source: 'A' }];
  assert.deepEqual(mergeItems(old, [{ source: { name: 'A' }, ok: false, jobs: [] }], news, NOW).map((i) => i.id), ['x']);
});
test('tools: free only when it says so, and nothing unsafe', () => {
  assert.equal(freeClaim('An open source editor'), 'open');
  assert.equal(freeClaim('Start your free trial'), null);
  assert.equal(freeClaim('It is free to use'), 'free');
  assert.equal(freeClaim('A great editor'), null);
  assert.equal(kindOf('Edit one image from a prompt'), 'Image');
  assert.ok(isUnsafe('Swap a person in, then pull their face'));
  assert.ok(!isUnsafe('Speech to text in 70 languages'));
});
