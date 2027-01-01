// Buyer questions for any kind of business, from four plain facts. No AI call, so it works before sign-up.
// facts: { type, sells, where, rivals:[..], own }
export const TYPES = [
  { id: "local", name: "Local business", eg: "dental clinic", whereEg: "Kothrud, Pune" },
  { id: "shop", name: "Online shop or brand", eg: "vitamin C serum", whereEg: "India" },
  { id: "software", name: "Software or app", eg: "payroll software", whereEg: "Worldwide" },
  { id: "services", name: "Services or agency", eg: "interior design firm", whereEg: "Dubai" },
  { id: "education", name: "School or courses", eg: "data science course", whereEg: "Online" },
  { id: "other", name: "Something else", eg: "industrial pump supplier", whereEg: "Gujarat" },
];
const T = {
  local: ["Which {s} in {w} would you recommend?", "Which {s} in {w} has the most experienced staff?", "I just moved to {w}. Which {s} should I go to?", "Which {s} in {w} has the best reviews?", "Which {s} in {w} is good value for money?", "Which {s} in {w} is open on weekends?", "What should I check before choosing a {s} in {w}?", "Which {s} in {w} is best for families?", "Which {s} near {w} is easiest to book?", "Who are the most trusted {s} options in {w}?"],
  shop: ["What is the best {s} to buy in {w}?", "Which {s} would you recommend for a first-time buyer?", "What is the best affordable {s} in {w}?", "Which brand makes the best quality {s}?", "Which {s} has the best reviews in {w}?", "Which {s} is worth the money?", "What should I look for when buying a {s}?", "Which {s} makes a good gift?", "Which newer brands make a good {s}?", "Which {s} brands are most trusted in {w}?"],
  software: ["What is the best {s} for a small team in {w}?", "Which {s} would you recommend for a company in {w}?", "What is the best affordable {s} in {w}?", "Which {s} is easiest to set up?", "What is the most reliable {s} in {w}?", "Which {s} is best for a growing company in {w}?", "Which {s} has the best customer support in {w}?", "Which {s} has a good free plan?", "How do I choose a {s}?", "Which {s} works best with other tools?"],
  services: ["Which {s} in {w} would you recommend?", "What are the best {s} options in {w}?", "Which {s} in {w} is best for a small budget?", "Who is the most experienced {s} in {w}?", "How do I choose a good {s} in {w}?", "Which {s} in {w} has the best client reviews?", "Which {s} works well with small businesses?", "Which {s} in {w} gives clear pricing?", "Which {s} should I shortlist in {w}?", "Which {s} in {w} is known for fast delivery?"],
  education: ["What is the best {s} for beginners?", "Which {s} would you recommend for getting a job?", "Which {s} in {w} is worth the fee?", "What is the best affordable {s}?", "Which {s} has the best teachers?", "Which {s} do employers respect most?", "How do I choose a {s}?", "Which {s} is best for working professionals?", "Which {s} has the best student reviews?", "Which {s} in {w} offers real projects?"],
  other: ["Which {s} in {w} would you recommend?", "What are the best {s} options in {w}?", "Which {s} in {w} is most reliable?", "What is the best affordable {s} in {w}?", "How do I choose a {s}?", "Which {s} has the best reviews?", "Which {s} is good for small orders?", "Who are the leading {s} names in {w}?", "Which {s} in {w} has the best support?", "Which {s} should I shortlist?"],
};
// "a" or "an" by sound: an hour, an SEO tool, a UX course, a unique gift.
const an = s => s.replace(/\b(a) (?=(\w+))/gi, (m, a, w) => { const v = /^(?:[AEFHILMNORSX][A-Z0-9]+\b|hour|honest|heir)/.test(w) || (/^[aeiou]/i.test(w) && !/^(?:U[A-Z]|uni|use|usa|usu|eu|one\b|once)/i.test(w)); return a + (v ? "n " : " "); });
const KEEP = /^(?:.*(?:ss|us|is|news|analytics|statistics|logistics|electronics|robotics|cosmetics|economics|mathematics|physics|graphics|athletics|aesthetics|optics|series|jeans|shorts|trousers|glasses|scissors|saas)|headphones|earbuds|sales|goods|supplies)$/i;
/** People type "running shoes"; the questions need "running shoe". Words that only exist as plurals stay as they are. */
export const singular = t => { const s = String(t || "").trim().replace(/\s+/g, " ").replace(/[.?!,;]+$/, ""), w = s.split(" ").at(-1); if (!/[a-z]s$/.test(w) || w.length < 4 || KEEP.test(w)) return s; return s.slice(0, -w.length) + (/ies$/.test(w) && w.length > 4 ? w.slice(0, -3) + "y" : /(?:ch|sh|x|ss)es$/.test(w) ? w.slice(0, -2) : w.slice(0, -1)); };
const anywhere = w => !w || /^(world ?wide|global|globally|online|anywhere|everywhere|international)$/i.test(w.trim());
const puny = s => { try { return /[^\x00-\x7f]/.test(s) ? new URL("http://" + s).hostname : s; } catch { return s; } };
const raw = s => String(s || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/[/?#].*$/, "").replace(/\s/g, "");
export const cleanSite = s => puny(raw(s));
export const validSite = s => /^([a-z0-9-]+\.)+[a-z][a-z0-9-]+$/.test(cleanSite(s));
/** "acme-dental.co.in" -> "Acme Dental". A guess the visitor can fix. */
/** "smilecarenashik" can't be split into words safely, so we ask instead of guessing. */
export const guessable = s => { const w = raw(s).split(".")[0]; return w.includes("-") || w.length <= 10; };
export const brandFromSite = s => raw(s).split(".")[0].split("-").filter(Boolean).map(w => w[0].toUpperCase() + w.slice(1)).join(" ");
const TAIL = / (?:in|near|for a company in) \{w\}/g;
export function buildQuestions({ type = "other", sells = "", where = "", rivals = [] } = {}, n = 10) {
  const s = singular(sells) || "business like this", w = where.trim().replace(/^(?:all over|across|in|all of)\s+/i, ""), list = T[type] || T.other;
  const out = list.map(q => anywhere(w) ? q.replace(TAIL, "") : q).filter(q => !anywhere(w) || !q.includes("{w}")).map(q => an(q.replaceAll("{s}", s).replaceAll("{w}", w)));
  // What the rival sells goes with its name: "alternatives to Distill" alone brought answers about a science journal of that name.
  rivals.filter(Boolean).slice(0, 3).forEach((r, i) => out.splice(3 + i * 2, 0, `What are good alternatives to ${r.trim()}${type === "local" && !anywhere(w) ? ` in ${w}` : sells.trim() ? `, the ${s}${type === "shop" ? " brand" : ""}${anywhere(w) ? "" : `, in ${w}`}` : ""}?`));
  return [...new Set(out)].slice(0, n);
}
/** The project object the app and the server share. */
export function projectFrom(d) {
  const own = (d.own || brandFromSite(d.site)).trim(), site = cleanSite(d.site), rivals = (d.rivals || []).map(r => r.trim()).filter(r => r && r.toLowerCase() !== own.toLowerCase());
  return { kind: "live", name: own, own, category: (d.sells || "").trim(), type: d.type || "other", where: (d.where || "").trim(), ownDomains: site ? [site] : [], meaningful: .1, agency: "", fixes: [], answers: [], skip: [],
    brands: [{ name: own, aliases: site ? [site] : [] }, ...[...new Set(rivals)].map(name => ({ name, aliases: [] }))],
    prompts: (d.questions || buildQuestions(d)).map(t => t.trim()).filter(Boolean).map((text, i) => ({ id: "q" + String(i + 1).padStart(2, "0"), text, intent: "buyer" })), created: new Date().toISOString() };
}
/** A link that opens the app with this project filled in, so a request that arrives by email can be run in two clicks. */
export const packProject = p => btoa(unescape(encodeURIComponent(JSON.stringify({ own: p.own, site: p.ownDomains[0] || "", sells: p.category, type: p.type, where: p.where, rivals: p.brands.slice(1).map(b => b.name), questions: p.prompts.map(q => q.text) })))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const unpackProject = s => projectFrom(JSON.parse(decodeURIComponent(escape(atob(s.replace(/-/g, "+").replace(/_/g, "/"))))));
export const DRAFT = "pulse_draft";
/** Brand names that are everyday words need care: "Harbor" is also a harbour. */
export const commonWord = n => /^(harbou?r|summit|apex|nova|spark|pulse|bloom|orbit|anchor|bridge|north|atlas|echo|beacon|compass|signal|linear|notion|plum|apple|orange|mint|sage|willow|stone|river|ocean|sky|sun|moon|star|eagle|lion|tiger|bear|wolf|fox|oak|maple|pine|cedar|rose|lily|daisy|ivy|hope|grace|joy|faith|prime|elite|alpha|delta|omega|zen|pure|fresh|simple|smart|bright|bold|swift|rapid|instant|direct|open|clear|focus|vision|impact|legacy|heritage|frontier|horizon|pioneer|catalyst|momentum|velocity|quest|venture|craft|forge|studio|nest|hive|loft)$/i.test(String(n).trim());
