// All questions in one message, all answers in one reply. Pure functions, no DOM, no network.
//   togetherPrompt(questions)       the message to paste into an AI. It never says which brand this is about.
//   splitTogether(reply, questions) { answers: [{ id, text }], missing: [id] }
// questions: [{ id, text }]. When the reply does not say clearly which answer belongs to which question, that question goes to `missing`.
// A gap can be filled by hand; an answer filed under the wrong question would spoil the count without anyone noticing.

/** The one message to paste. Leave questions that name the brand out before calling this. */
export function togetherPrompt(questions) {
  const q = questions.map(x => String(x.text ?? x).trim().replace(/\s+/g, " ")), n = q.length;
  return [`I have ${n === 1 ? "a question" : `${n} separate questions`}. Answer ${n === 1 ? "it" : "each one on its own"}, as fully as you would if ${n === 1 ? "it were" : "that question were"} the only thing I asked.`,
    "Search the web if you can. Name specific options when a question asks for a recommendation, and don't ask me anything back.", "",
    ...q.map((t, i) => `Question ${i + 1}: ${t}`), "",
    `Write your reply like this, with ${n === 1 ? "this line" : "each of these lines"} on its own and the full answer under it:`, "",
    ...q.map((_, i) => `Question ${i + 1}:`), "",
    `${n === 1 ? "After the answer" : "After each answer"}, list the web addresses you used for it, if any.`].join("\n");
}

const STRIP = /[*_`#>|]+/g;
const norm = s => String(s).normalize("NFKC").toLowerCase().replace(STRIP, " ").replace(/[^\p{L}\p{N}\p{M}]+/gu, " ").trim();
const words = s => new Set(norm(s).split(" ").filter(Boolean));
/** Is this line the question itself, perhaps with a number or "Question 2:" in front, or a word changed? */
function sameQuestion(line, q) {
  const a = norm(line), b = norm(q); if (!a || !b) return false; if (a === b) return true;
  if (b.length > 12 && a.endsWith(b) && a.length - b.length <= 16) return true;
  const A = words(line), B = words(q); if (B.size < 4) return false; let both = 0; for (const w of B) if (A.has(w)) both++;
  return both / B.size >= .85 && both / A.size >= .8;
}
const LABEL = /^\s*(?:[-•]\s+)?(?:#{1,6}\s*)?[*_\s[(]*(?:(?:answer|response) to question|question|answer|q|a|ans)[ .#*_]*(\d{1,3})(?=\s*(?:[:.)\]*_]|$|[–—-]\s)|\s+\()(?!\.\d)[\])]*(.*)$/i;   // "**Question 2:** ..."  "Q2."  "### Answer 2", not "A 3-star clinic" or "Answer: 3 of them"
const NUM = /^(\s*)((?:#{1,6}\s*)?[*_]*)(\d{1,3})(?:[.):]|️?⃣)[*_]*(?=\s|\*|$)\s*(.*)$/u;                                                       // "2. ..."  "## 2) ..."  "**2.** ..."
/** What is left of the line after the label. An open "**" before it is closed here, a "**" that starts the answer stays. */
const tail = (line, rest) => { let s = rest, open = (line.slice(0, line.length - rest.length).match(/\*\*|__/g) || []).length % 2 === 1;
  for (let was = ""; was !== s;) { was = s; s = s.replace(/^\s*[:.)\]–-]*\s*/, ""); if (open && /^(?:\*\*|__)/.test(s)) { s = s.slice(2); open = false; } }
  return /^[\s*_]*$/.test(s) ? "" : s; };

const CLOSING = /^(?:let me know|if you(?:'d|’d| would)? (?:like|want|tell|share|need)|would you like|do you want|want me to|i hope|hope (?:this|that)|shall i|i can also|feel free)/i;
/** Takes off what is not part of the answer: rules between answers, an "Answer:" label, and a goodbye after the last one. */
function tidy(text, last) {
  let L = text.replace(/\r/g, "").split("\n"); const rule = s => /^\s*(?:[-*_]\s*){3,}$/.test(s), blank = s => !s.trim();
  const ends = () => { while (L.length && (blank(L[0]) || rule(L[0]))) L.shift(); while (L.length && (blank(L.at(-1)) || rule(L.at(-1)))) L.pop(); }; ends();
  if (last && L.length > 1) { let i = L.length; while (i > 1 && !blank(L[i - 1]) && !rule(L[i - 1])) i--; if (i > 1 && CLOSING.test(L[i].replace(STRIP, "").trim()) && !/https?:/.test(L.slice(i).join(" "))) { L = L.slice(0, i); ends(); } }
  const t = L.join("\n").replace(/^\s*[*_]*answer[*_]*\s*:[*_]*\s*/i, "").trim();
  return /^(?:[-–—.…]*|n\/?a|none|no answer|\(?(?:no answer|skipped|not answered)\)?\.?)$/i.test(t.replace(STRIP, "").trim()) ? "" : t;
}

export function splitTogether(reply, questions) {
  const Q = questions.map((q, i) => ({ id: q.id ?? String(i + 1), text: String(q.text ?? q) })), n = Q.length, none = { answers: [], missing: Q.map(q => q.id) };
  const src = String(reply || "").replace(/\r\n?/g, "\n"); if (!src.trim() || !n) return none;
  const lines = src.split("\n"), at = []; let pos = 0, code = false;
  for (const s of lines) { at.push(pos); pos += s.length + 1; }
  // Every line that could start an answer. kind: "text" = the question is written there, "label" = "Question 2", "num" = a bare number.
  const marks = [];
  lines.forEach((s, i) => {
    if (/^\s*```/.test(s)) code = !code; if (code || !s.trim() || /^\s*\|/.test(s)) return;
    const lab = s.match(LABEL), num = !lab && s.match(NUM), rest = lab ? lab[2] : num ? num[4] : s, k = lab ? +lab[1] : num ? +num[3] : 0;
    // The question may be followed by its answer on the same line: "2. Which one is best? Smile Care is."
    const cut = rest.search(/[?？]/), head = cut < 0 ? rest : rest.slice(0, cut + 1), after = cut < 0 ? "" : rest.slice(cut + 1);
    let hit = -1; Q.forEach((q, j) => { if (hit < 0 && (sameQuestion(head, q.text) || sameQuestion(rest, q.text))) hit = j; });
    if (hit >= 0 && lab && k >= 1 && k <= n && k - 1 !== hit) { const own = sameQuestion(head, Q[k - 1].text); if (own) hit = k - 1; }   // two questions that look alike: the number decides
    if (hit >= 0) return marks.push({ i, q: hit, kind: "text", rest: cut < 0 || sameQuestion(rest, Q[hit].text) ? "" : tail(s, after) });
    if (lab) return marks.push({ i, q: k - 1, kind: "label", rest: tail(s, rest) });
    if (num) marks.push({ i, q: k - 1, kind: "num", rest: tail(s, rest), big: /[#*_]/.test(num[2]), deep: num[1].length > 1, gap: i === 0 || !lines[i - 1].trim() });
  });
  const sure = marks.filter(m => m.kind !== "num" && m.q >= 0 && m.q < n); let use = sure;
  if (!sure.length) use = numbered(marks.filter(m => m.kind === "num" && !m.deep), n);
  else if (new Set(sure.map(m => m.q)).size < n) {   // some are marked clearly: a bare number may fill a gap only where the clear ones are bare numbers too ("1. <question>")
    const withNum = sure.filter(m => m.kind === "text" && NUM.test(lines[m.i])), have = new Set(sure.map(m => m.q));
    if (withNum.length >= 2 && withNum.length === sure.length) use = [...sure, ...marks.filter(m => m.kind === "num" && !m.deep && m.q >= 0 && m.q < n && !have.has(m.q) && m.gap && fits(m, withNum) && !marks.some(o => o !== m && o.kind === "num" && o.q === m.q && !o.deep && fits(o, withNum)))].sort((a, b) => a.i - b.i);
  }
  if (!use.length) return table(lines, Q) || (n === 1 && tidy(src, true) ? { answers: [{ id: Q[0].id, text: tidy(src, true) }], missing: [] } : none);
  const best = new Map();
  use.forEach((m, k) => {   // a heading right under another one for the same question ("Question 2" then the question) continues it
    let end = k + 1; while (end < use.length && use[end].q === m.q && lines.slice(m.i + 1, use[end].i).every(s => !s.trim())) end++;
    const stop = end < use.length ? at[use[end].i] : src.length, first = m.rest, from = use.slice(k, end).at(-1), body = from.i + 1 < lines.length ? src.slice(Math.min(at[from.i + 1], stop), stop) : "";
    const t = tidy([from === m ? first : from.rest, body].filter(x => x.trim()).join("\n"), end >= use.length); if (t && t.length > (best.get(m.q)?.length || 0)) best.set(m.q, t);   // a list of the questions at the top has no text under it
  });
  const answers = Q.flatMap((q, j) => best.has(j) ? [{ id: q.id, text: best.get(j) }] : []);
  return answers.length || n > 1 ? { answers, missing: Q.filter((_, j) => !best.has(j)).map(q => q.id) } : none;
}
/** A lone number may stand for a question only between the answers of its neighbours. */
const fits = (m, sure) => { const before = sure.filter(s => s.i < m.i).map(s => s.q), after = sure.filter(s => s.i > m.i).map(s => s.q); return before.every(q => q < m.q) && after.every(q => q > m.q); };

/** Only bare numbers in the whole reply. They may also be lists inside an answer, so take them only when there is one reading. */
function numbered(m, n) {
  const style = big => m.filter(x => x.big === big);
  for (const set of [style(true), style(false), m]) {   // "## 1." and "**1.**" first: lists inside an answer are usually plain
    const seen = set.map(x => x.q + 1); if (!seen.length) continue;
    if (new Set(seen).size === seen.length && Math.max(...seen) <= n && (seen.length >= 2 || n === 1)) { if (seen.length > n / 2) return set; continue; }
    // Numbers repeat: walk through. 1 again means a list has started inside the answer. Its own numbers are skipped while they run on without a gap.
    const out = []; let want = 1, inner = 0, ok = true;
    for (const x of set) { const k = x.q + 1;
      if (inner && k === inner + 1 && !(k === want && x.gap)) { inner = k; continue; }
      if (inner && k === inner + 1 && k === want && x.gap) { if (set.filter(y => y.q === x.q && y.gap).length > 1) { ok = false; break; } }
      if (k === want) { out.push(x); want++; inner = 0; continue; }
      if (k === 1) { inner = 1; continue; }
      if (inner) { inner = k; continue; } ok = false; break; }
    if (ok && out.length === n) return out;
  }
  return [];
}
/** "| 2 | Smile Care is... |" or "| <question> | <answer> |", when nothing else marks the answers. */
function table(lines, Q) {
  const rows = lines.filter(s => /^\s*\|.*\|/.test(s) && !/^\s*\|[\s:|-]+\|?\s*$/.test(s)).map(s => s.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map(c => c.trim())); if (!rows.length) return null;
  const isHead = /question|answer|response/i.test(rows[0].join(" ")), out = new Map();
  for (const r of rows) { let j = -1, k = -1; r.forEach((c, i) => { if (j < 0) Q.forEach((q, x) => { if (j < 0 && sameQuestion(c, q.text)) { j = x; k = i; } }); });
    if (j < 0 && isHead) { const m = r[0].replace(STRIP, "").trim().match(/^(?:q(?:uestion)?\.?\s*)?(\d{1,3})[.)]?$/i); if (m && +m[1] >= 1 && +m[1] <= Q.length) { j = m[1] - 1; k = 0; } }
    const t = j < 0 ? "" : tidy(r.slice(k + 1).filter(Boolean).join("\n").replace(/<br\s*\/?>/gi, "\n"), false); if (t && !out.has(j)) out.set(j, t); }
  return out.size ? { answers: Q.flatMap((q, j) => out.has(j) ? [{ id: q.id, text: out.get(j) }] : []), missing: Q.filter((_, j) => !out.has(j)).map(q => q.id) } : null;
}
