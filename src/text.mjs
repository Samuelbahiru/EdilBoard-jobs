const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', ndash: '–', mdash: '—', bull: '•', hellip: '…', euro: '€', pound: '£', eacute: 'é', middot: '·' };

export const decode = (s) =>
  s
    .replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&(\w+);/g, (m, n) => NAMED[n] ?? m);

/** HTML to one line of plain text. */
export const plain = (html = '') =>
  decode(String(html).replace(/<(script|style|svg)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .replace(/ ([.,;:!?])/g, '$1')
    .trim();

/** Cuts at a sentence end if there is one, otherwise at a word. */
export function shorten(text, max) {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  if (end > max * 0.5) return cut.slice(0, end + 1);
  return cut.slice(0, cut.lastIndexOf(' ')).replace(/[,;:\s]+$/, '') + '…';
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const iso = (y, m, d) => (m >= 1 && m <= 12 && d >= 1 && d <= 31 ? `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : null);

/** Reads "December 21, 2026", "21 Dec 2026" or "2026-12-21". Unclear forms such as 04/05/2026 give null. */
export function readDate(text = '') {
  let m = text.match(/\b(20\d\d)-(\d\d)-(\d\d)(?!\d)/);
  if (m) return iso(m[1], +m[2], +m[3]);
  m = text.match(/\b([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(20\d\d)\b/);
  if (m && MONTHS.includes(m[1].slice(0, 3).toLowerCase())) return iso(m[3], MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) + 1, +m[2]);
  m = text.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})\.?,?\s+(20\d\d)\b/);
  if (m && MONTHS.includes(m[2].slice(0, 3).toLowerCase())) return iso(m[3], MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) + 1, +m[1]);
  return null;
}

/** Finds a closing date only when the words around it say so. */
export function readDeadline(text) {
  const m = text.match(/(?:deadline|clos(?:e|es|ing)\b(?: date)?|apply (?:by|before)|not later than|until)[^.]{0,60}/i);
  return m ? readDate(text.slice(m.index, m.index + 110)) : null;
}

const HEAD = {
  role: /about (the|this) (job|role|position)|(job|role|position) (summary|overview|description|purpose)|^summary|^overview|the opportunity/i,
  duties: /responsibilit|dut(y|ies)|what you.{0,14}\b(do|own|work|build)\b|your (tasks|role|mission)|the role\b|key tasks|you will\b|day.to.day/i,
  needs: /requirement|qualification|what (you|we).{0,16}(need|bring|look|seek)|you.?ll need|must.have|skills|experience|education|who you are|about you|competenc|ideal candidate|you have\b/i,
  skip: /benefit|perks|what we offer|we offer|how to apply|apply|about (us|the company|[A-Z])|equal|diversity|behavio|compensation|salary|why (join|work)|process|location|scam|note/i,
};
const kindOf = (h) => (HEAD.role.test(h) ? 'about' : HEAD.duties.test(h) ? 'duties' : HEAD.needs.test(h) ? 'needs' : HEAD.skip.test(h) ? 'skip' : null);

/**
 * Turns a job description into the three short parts of our job page.
 * It only selects text from the post. It never writes anything new.
 */
export function readDescription(html, { title = '' } = {}) {
  const out = { about: [], duties: [], needs: [] };
  let kind = 'about';
  let empty = true; // nothing found yet under the last known heading
  let small = null; // the level of small headings inside the duties or the needs
  const marked = html
    .replace(/<(script|style|svg)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/\s+/g, ' ') // line breaks in the page code mean nothing, only tags do
    .replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h[1-6]>/gi, '\n#H$1 $2\n')
    .replace(/<(p|div)[^>]*>\s*(?:<(?:span|u|em)[^>]*>\s*)*<(strong|b)\b[^>]*>([\s\S]*?)<\/\2>\s*:?\s*(?:<\/(?:span|u|em)>\s*)*(?:<br\s*\/?>\s*)*<\/\1>/gi, (m, _p, _b, t) => (plain(t).length < 90 ? `\n#H7 ${t}\n` : m))
    .replace(/<li[^>]*>/gi, '\n#L ')
    .replace(/<br\s*\/?>\s*[•·*-]\s*/gi, '\n#L ')
    .replace(/<\/(p|div|li|ul|ol|tr|table)>|<br\s*\/?>/gi, '\n');
  for (const line of marked.split('\n')) {
    const isHead = line.startsWith('#H');
    const words = plain(line.replace(/^#(H\d|L)/, ''));
    const isItem = line.startsWith('#L') || /^[•·*–-]\s/.test(words);
    const text = words
      .replace(/^[•·*–-]\s*/, '')
      .trim();
    if (text.length < 3) continue;
    const headLike = isHead || (!isItem && text.length < 70 && kindOf(text) && /^[A-Z]/.test(text) && !/[.!]$/.test(text));
    if (headLike) {
      if (text === title) continue;
      const level = isHead ? Number(line[2]) : 7;
      const known = kindOf(text);
      if (known) [kind, empty, small] = [known, true, null];
      else if (kind !== 'about' && kind !== 'skip') {
        if (empty && small === null) small = level;
        if (level !== small) kind = 'skip';
      }
      continue;
    }
    if (kind === 'skip' || text.length < 12) continue;
    // A short line without a full stop is a small heading inside the list, not a duty.
    if (kind !== 'about' && !isItem && text.length < 60 && !/[.;!]$/.test(text)) continue;
    empty = false;
    // Plain text before the first point of the duties describes the job itself.
    const intro = kind === 'duties' && !isItem && !out.duties.length && text.length > 60;
    out[intro ? 'about' : kind].push(text);
  }
  const list = (a) => [...new Set(a)].filter((t) => t.length < 600).slice(0, 7).map((t) => shorten(t, 170));
  const about = out.about.filter((t) => t.length > 45 && !/offices will be closed|cookie|javascript|all questions marked/i.test(t));
  return { about: shorten(about.slice(0, 2).join(' '), 420), duties: list(out.duties), needs: list(out.needs) };
}
