// Projects, checks and answers kept in the PulseAI account (Supabase). Used only when signed in; the app works without it.
// Every call resolves to { data } or { error, message, ... }. Not configured => { error: "not_configured" }. Nothing here ever throws.
// Error codes: not_configured, signed_out, need_code (two-step login: show the code page), exists, weak_password, limit, validation, not_found, quota (+ nextCheckAt), busy, no_answers_key, site_unreadable, suggest_failed, server, network.
import { config, supabaseConfigured } from "./config.js";
import { forget, getClient, mfa as M, notConfigured, signUpEmail } from "./supabase-auth.js";
import { deleteAccountRequest } from "./session.js";
import { buildQuestions, cleanSite } from "./questions.js";
import { namesIn } from "../app2/names.js";
import { factsOf, mergeFound } from "../app2/found.js";
import { submitLead } from "./forms.js";

export const configured = supabaseConfigured;
// The whole project is kept, notes and all, except what lives elsewhere (id, answers), or is only true in one browser (loaded, plan).
const LEAVE = new Set(["id", "cloud", "updated", "answers", "loaded", "plan", "found", "pages", "about", "site", "why", "versus", "audit", "drafts", "live", "__proto__", "constructor", "prototype"]);
const configOf = p => Object.fromEntries(Object.entries(JSON.parse(JSON.stringify(p || {}))).filter(([k]) => !LEAVE.has(k) && /^[a-zA-Z]\w{0,40}$/.test(k)).map(([k, v]) => [k, k === "fixes" && Array.isArray(v) ? v.map(f => { if (!f || typeof f !== "object") return f; const { live, ...rest } = f; return rest; }) : v]));
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SIGNED_OUT = { error: "signed_out", message: "Please sign in." };
const CODE = { error: "need_code", message: "Enter the code from your authenticator app first." };
const GONE = { error: "not_found", message: "We could not find that project in your account." };
const NET = { error: "network", message: "We could not reach your account. Check your connection and try again." };
/** Database errors: our own rules start with "limit:" or "invalid:" and are written for people. Everything else stays general. */
function dbError(e, status) {
  const m = String(e?.message || ""), own = m.match(/^(limit|invalid): (.+)$/s);
  if (own) return { error: own[1] === "limit" ? "limit" : "validation", message: own[2] };
  if (m === "need_2fa") return { error: "need_2fa", message: "Switch on two-step login first. The team area needs it." };
  if (e?.code === "42501" && m === "not found") return { error: "not_found", message: "There is nothing here." };
  if (e?.code === "PGRST301" || e?.code === "PGRST303" || status === 401) return SIGNED_OUT;
  if (!e?.code && /fetch|network|load failed|abort/i.test(m)) return NET;
  return { error: "server", message: "Something went wrong on our side. Please try again." };
}
async function go(fn) {
  if (!supabaseConfigured()) return notConfigured();
  try { const sb = await getClient(), { data } = await sb.auth.getSession(); if (!data?.session) return SIGNED_OUT;
    const a = await sb.auth.mfa.getAuthenticatorAssuranceLevel(); return a.data?.nextLevel === "aal2" && a.data.currentLevel !== "aal2" ? CODE : await fn(sb, data.session.user, data.session); }
  catch { return NET; }
}
const ask = async q => { const { data, error, status } = await q; return error ? dbError(error, status) : { data }; };
async function call(sb, name, body) {
  const { data, error } = await sb.functions.invoke(name, { body });
  if (!error) return { data };
  let j = null; try { j = await error.context?.json?.(); } catch {}
  return j?.error ? j : error.context?.status ? { error: "server", message: "Something went wrong on our side. Please try again." } : NET;
}
/** Without the code from the authenticator app the database shows nothing. "Nothing there" may mean that, so ask. */
const orCode = async (sb, r) => { const a = await ask(sb.rpc("my_account")); return a.data?.needCode ? CODE : r; };
/** A route that needs no sign-in. */
async function open(route, body) {
  if (!supabaseConfigured()) return notConfigured();
  try { const r = await fetch(`${config.supabaseUrl}/functions/v1/api/${route}`, { method: "POST", headers: { "Content-Type": "application/json", apikey: config.supabaseAnonKey }, body: JSON.stringify(body), signal: AbortSignal.timeout(30000) }), j = await r.json();
    return j.error || !r.ok ? { error: j.error || "server", message: j.message || "Something went wrong on our side. Please try again." } : { data: j }; } catch { return NET; }
}
// pages, about, site, why, versus, audit, drafts: null = not done yet, [] = done and nothing there. See the contract above each function below.
const extras = r => ({ found: r.found || [], pages: r.pages ?? null, about: r.about ?? null, site: r.site ?? null, why: r.why ?? null, versus: r.versus ?? null, audit: auditOf(r.audit), drafts: r.drafts ?? {} });
/** An audit whose worker was stopped would say "running" for ever. */
const auditOf = a => a?.state === "running" && Date.now() - new Date(a.at) > 240000 ? { ...a, state: "failed", message: "Reading your pages stopped half way. Please start it again." } : a ?? null;
/** What we last saw on the page of each fix. Written by the server only. */
const withLive = (p, live) => { if (live) for (const f of p.fixes || []) { const l = live[f.id] || live[f.url]; if (l) f.live = l; } return p; };
const PARTS = "found,pages,about,site,why,versus,audit,drafts";
const toProject = r => withLive({ fixes: [], skip: [], ...configOf(r.config), id: r.id, cloud: true, updated: r.updated_at, ...extras(r), answers: [] }, r.live);

// ---- works without an account ----
/** Is "Continue with Google" switched on in Supabase? false on any doubt. Asked once per page. */
let google; export const googleOn = () => google ||= (async () => { if (!supabaseConfigured()) return false;
  try { const r = await fetch(`${config.supabaseUrl}/auth/v1/settings`, { headers: { apikey: config.supabaseAnonKey }, signal: AbortSignal.timeout(4000) }); return r.ok && (await r.json()).external?.google === true; } catch { return false; } })();
export const _resetGoogle = () => { google = null; };
/** What our own checks can do for this visitor right now. Promise only what it says. { data: { engines, freeEngines, free, blocked, region, queue } }
 *  engines: every AI we can ask for this visitor. freeEngines: the ones a free check asks. free: we run on Google's free key now, so checks wait in line. It does NOT mean "a check is possible".
 *  blocked: null = a check is possible, "region" = not in the EEA, the UK or Switzerland on the free key, "no_key" = nothing to ask. Offer pasting for both.
 *  mail: we can send email. openaiShared: OpenAI's small model, without web search, is asked too, as engine "openai_shared". freeEvery: "week".
 *  region: "ok" | "blocked" | "unknown" (startCheck may answer need_country). queue: null or { ahead: checks in line, minutes: until a check started now is finished }. */
export async function status() {
  if (!supabaseConfigured()) return notConfigured();
  try { const r = await fetch(`${config.supabaseUrl}/functions/v1/api/status`, { headers: { apikey: config.supabaseAnonKey }, signal: AbortSignal.timeout(6000) }), j = await r.json(); return j.error || !r.ok ? { error: j.error || "server", message: "We could not ask the server what is on." } : { data: j }; } catch { return NET; }
}
/** Makes an account and signs in. { data: { ok: true } } or exists, weak_password (10 characters at least), busy, validation. */
export const signUp = async ({ name = "", email = "", password = "" } = {}) => { const r = await signUpEmail(email, password, { fullName: name }); return r.error ? r : { data: { ok: true } }; };
/** Checks a home page the way a reader without JavaScript sees it. { data: { site, url, at, ready, total, checks, bots, page, info } }. total leaves out checks we could not do (ok: null). */
export async function siteCheck(site) {
  if (!supabaseConfigured()) return notConfigured();
  try { const r = await fetch(`${config.supabaseUrl}/functions/v1/api/sitecheck`, { method: "POST", headers: { "Content-Type": "application/json", apikey: config.supabaseAnonKey }, body: JSON.stringify({ site: String(site || "").trim() }), signal: AbortSignal.timeout(60000) }), j = await r.json();
    return j.error || !r.ok ? { error: j.error || "server", message: j.message || "Something went wrong on our side. Please try again." } : { data: j }; } catch { return NET; }
}

/** Counts one thing that happened, per day and page. No cookie, no id. Never throws, never waits. event: visit, start, signup, sitecheck, sitecheck_done, check_done */
export function hit(event, page = "/") {
  if (!supabaseConfigured()) return;
  try { fetch(`${config.supabaseUrl}/rest/v1/rpc/hit`, { method: "POST", keepalive: true, headers: { "Content-Type": "application/json", apikey: config.supabaseAnonKey }, body: JSON.stringify({ p_event: event, p_page: String(page).toLowerCase() }) }).catch(() => {}); } catch {}
}
/** Stores a message from one of our forms, then the team is emailed. { data: { stored: true, mailed } }. Errors carry `fields` or `fallback`, see submitLead in forms.js. */
export const sendLead = async form => { const r = await submitLead(form); return r.ok ? { data: { stored: true, mailed: r.delivered === "email" } } : { message: "Please check the form.", ...r }; };

/** { data: null } means signed out. { error: "need_code" }: signed in, but the code from the authenticator app is missing. */
export async function me() {
  const r = await go(async (sb, user) => {
    const a = await ask(sb.rpc("my_account")); if (a.error) return a;
    if (!a.data) return { data: null };
    if (a.data.needCode) return CODE;
    const m = user.user_metadata || {};
    return { data: { id: user.id, email: user.email, name: a.data.name || m.full_name || m.name || user.email, workspace: a.data.workspace, usage: a.data.usage, verified: !!a.data.verified, hasPassword: !!a.data.hasPassword, mfa: !!a.data.mfa, role: a.data.role ?? null } };
  });
  return r.error === "signed_out" ? { data: null } : r;
}
export const listProjects = () => go(async sb => { const r = await ask(sb.from("projects").select("id,config,updated_at,live," + PARTS).order("created_at")); return r.error ? r : r.data.length ? { data: r.data.map(toProject) } : orCode(sb, { data: [] }); });

/** Setting up the same brand again (/start/) sends new questions under old ids. Same wording keeps its id; other wording gets a new one, so old
 *  answers, fixes and hidden questions stay with the question they were about. With this month's check used and answers in hand, the questions stay as they were. */
async function again(sb, id, p, old) {
  const n = i => +String(i).replace(/\D/g, "") || 0, ids = new Map((old.prompts || []).map(q => [same(q.text), q.id]));
  const a = await ask(sb.rpc("my_account")); if (a.error) return a; const next = a.data?.usage.nextCheckAt;
  if (next && new Date(next) > new Date()) { const r = await ask(sb.from("answers").select("id").eq("project_id", id).eq("ok", true).limit(1)); if (r.error) return r; if (r.data.length) return { data: { ...p, prompts: old.prompts, skip: old.skip || [], created: old.created }, kept: true }; }
  let k = Math.max(0, n(old.nextQ), ...(old.prompts || []).map(q => n(q.id)), ...(old.fixes || []).flatMap(f => (f.prompts || []).map(n)), ...(old.skip || []).map(n));
  const prompts = p.prompts.map(q => ({ ...q, id: ids.get(same(q.text)) || "q" + String(++k).padStart(2, "0") }));
  return { data: { ...p, prompts, skip: [], nextQ: k } };
}
/** Creates the project, or updates it when p.cloud and p.id come from listProjects/saveProject. Answers are never sent.
 *  { data: { id, kept } }: kept = true when the brand was set up again but its questions were left alone, see again(). */
export const saveProject = p => go(async sb => {
  let config = configOf(p), kept = false;
  if (p?.cloud && UUID.test(p.id)) {
    const o = await ask(sb.from("projects").select("config").eq("id", p.id).maybeSingle()); if (o.error) return o; if (!o.data) return GONE; const old = o.data.config;
    if (old.created && config.created && old.created !== config.created && Array.isArray(config.prompts)) { const m = await again(sb, p.id, config, old); if (m.error) return m; config = m.data; kept = !!m.kept; }
    const r = await ask(sb.from("projects").update({ config }).eq("id", p.id).select("id")); return r.error ? r : r.data.length ? { data: { id: p.id, ...(kept ? { kept } : {}) } } : GONE; }
  const a = await ask(sb.rpc("my_account")); if (a.error) return a; if (!a.data) return SIGNED_OUT; if (a.data.needCode) return CODE;
  const r = await ask(sb.from("projects").insert({ workspace_id: a.data.workspace.id, config }).select("id").single()); return r.error ? r : { data: { id: r.data.id } };
});
export const deleteProject = id => go(async sb => { if (!UUID.test(id)) return GONE; const r = await ask(sb.from("projects").delete().eq("id", id).select("id")); return r.error ? r : r.data.length ? { data: { id } } : GONE; });

/** Pages through every row: Supabase returns 1,000 at most per request. */
async function rows(make) {
  const out = []; for (let at = 0; ; at += 1000) { const r = await ask(make().range(at, at + 999)); if (r.error) return r; out.push(...r.data); if (r.data.length < 1000) return { data: out }; }
}
const same = t => String(t).trim().replace(/\s+/g, " ").toLowerCase();
const COLS = "id,week,engine,prompt,prompt_text,run,ok,text,named,sources,model,at,origin,others,together,search";
/** { data: answers, found: [{ name, variants, count }], pages, about, site, why, versus, audit, drafts }. together: asked in one message with the others, so keep it apart. search: did it search the web (null = unknown). Each answer has others: the businesses it names (null = not read yet), see app2/found.js.
 *  Answers to the questions as they are worded now. If a question was reworded, answers to the old wording are left out, because they answer something else.
 *  Names are matched again against today's brand list, so a rival added later is counted in old answers too. */
export const getAnswers = id => go(async sb => {
  if (!UUID.test(id)) return GONE;
  const p = await ask(sb.from("projects").select("config," + PARTS).eq("id", id).maybeSingle()); if (p.error) return p; if (!p.data) return orCode(sb, GONE);
  const q = new Map((p.data.config.prompts || []).map(x => [x.id, same(x.text)])), brands = p.data.config.brands || [];
  const r = await rows(() => sb.from("answers").select(COLS).eq("project_id", id).order("id")); if (r.error) return r;
  const rows_ = r.data.filter(a => q.get(a.prompt) === same(a.prompt_text));   // runs the person added are numbered after ours when both have the same date
  const last = {}, step = { server: 0, own_key: 1, pasted: 2, connector: 3 }; for (const a of rows_) { const k = a.week + a.engine, t = last[k] ||= [0, 0, 0, 0]; t[step[a.origin]] = Math.max(t[step[a.origin]], a.run); }
  const shift = a => { const t = last[a.week + a.engine]; return a.origin === "server" ? 0 : t.slice(0, step[a.origin]).reduce((x, y) => x + y, 0); };
  return { ...extras(p.data), data: rows_.map(({ prompt_text, ...a }) => ({ ...a, run: a.run + shift(a), named: a.ok ? namesIn(a.text, brands) : [], others: a.ok ? a.others : [] })) };
});
/** Reads who is named in answers that were never read: older ones, or when the first try failed. { data: { read: 12 } }. Then call getAnswers again. */
export const readNames = id => go(async sb => UUID.test(id) ? call(sb, "api/check", { projectId: id, names: true }) : GONE);
/** Opens the pages AI cited and looks for your brands on them. { data: { pages } }. Errors: limit (10 a day), busy, not_found. */
export const refreshPages = id => go(async sb => UUID.test(id) ? call(sb, "api/check", { projectId: id, pages: true }) : GONE);
/** Checks the brand's own site again, now. { data: { site } }. Errors: limit (10 a day), validation (no site saved), site_unreadable, not_found. */
export const refreshSite = id => go(async sb => UUID.test(id) ? call(sb, "api/check", { projectId: id, site: true }) : GONE);
/** Keeps answers the person collected with their own key, or pasted (origin: "pasted"): [{ week: "YYYY-MM-DD", engine, prompt, run, ok, text, named, others, sources, model, origin, at }].
 *  others and found (second list) come from findNames() in app2/found.js; leave others out if you did not run it, and the server reads them later.
 *  Sending the same rows again changes nothing, so a retry is safe. Rows are stored as origin "own_key" or "pasted" and never replace ours. { data: { saved, skipped } } */
export const saveOwnAnswers = (id, rows, found = []) => go(async sb => {
  if (!UUID.test(id)) return GONE;
  const p = await ask(sb.from("projects").select("config,found").eq("id", id).maybeSingle()); if (p.error) return p; if (!p.data) return GONE;
  const facts = factsOf(p.data.config), f = found.map(x => ({ name: x.name, variants: x.variants?.length ? x.variants : [x.name] })), m = mergeFound([{ names: f, byAnswer: [f.map(x => x.name)] }], facts, p.data.found || []), nameOf = new Map(f.map((x, i) => [x.name, m.byPart[0][0].length === f.length ? m.byPart[0][0][i] : m.names.find(n => n.variants.some(v => x.variants.includes(v)))?.name || x.name])), names = m.names.slice(0, 100).map(n => ({ name: n.name, variants: n.variants.slice(0, 20) }));   // same names as the account already uses
  const list = (Array.isArray(rows) ? rows : []).map(({ week, engine, prompt, run, ok, text, named, others, sources, model, origin, together, at }) => ({ week: String(week || "").slice(0, 10), engine, prompt, run: Number(run), ok: !!ok, text: ok ? text : "", named, ...(Array.isArray(others) ? { others: [...new Set(others.map(o => nameOf.get(o) || o))] } : {}), sources, model, ...(origin === "pasted" ? { origin, ...(together === true ? { together } : {}) } : {}), ...(at ? { at: String(at) } : {}) })), out = { saved: 0, skipped: 0 };
  for (let i = 0; i < list.length; i += 200) { const r = await ask(sb.rpc("save_own_answers", { p_project: id, p_rows: list.slice(i, i + 200), p_found: names })); if (r.error) return { ...r, ...out }; out.saved += r.data.saved; out.skipped += r.data.skipped; }
  return { data: out };
});

/** Takes back one answer the person or their assistant added (own_key, pasted or connector). Pass it as getAnswers returned it. { data: { removed } } */
export const removeOwnAnswer = (id, { week, engine, prompt, origin, at } = {}) => go(async sb => { if (!UUID.test(id)) return GONE; const r = await ask(sb.rpc("remove_own_answer", { p_project: id, p_week: week, p_engine: engine, p_prompt: prompt, p_origin: origin, p_at: at })); return r.error ? r : { data: { removed: r.data } }; });

/** Would the answer name businesses? "What is payroll software?" and "How does it work?" get a lesson, not a recommendation, so they say nothing about who gets named. */
export const picksOne = q => !/^(how|why|when|can|could|do|does|is|are|will)\b/i.test(q.trim()) && !(/^what('s| is| are)\b/i.test(q.trim()) && !/\b(best|good|top|cheapest|easiest|affordable|alternatives?|leading|popular)\b/i.test(q));

/** Reads the site and suggests what to fill in. Questions are topped up to 10 from our own templates when the reading gives fewer. */
export const suggest = ({ site } = {}) => go(async sb => {
  const r = await call(sb, "api/suggest", { site: String(site || "").trim() }); if (r.error) return r;
  const d = { ...r.data, questions: r.data.questions.filter(picksOne) }, seen = new Set(d.questions.map(same)), more = d.sells ? buildQuestions({ ...d, rivals: d.rivals }, 20).filter(q => !seen.has(same(q))) : [];
  return { data: { ...d, site: cleanSite(site), questions: [...d.questions, ...more].slice(0, 10) } };
});
/** { data: { runId, planned } }. Errors: quota (+ nextCheckAt), busy, no_answers_key, region (not allowed there on the free key: offer pasting),
 *  need_country (ask "Are you in the EU, EEA, UK or Switzerland?", and if they say no call startCheck(id, { outsideEurope: true })). */
export const startCheck = (id, { outsideEurope } = {}) => go(sb => call(sb, "api/check", { projectId: id, ...(outsideEurope === true ? { outsideEurope } : {}) }));
/** { data: { state, done, planned, message } }. On the free key also ahead and minutes, and state can be "waiting" (+ resumesAt): the limit for today is used up, it carries on by itself. */
export const checkStatus = runId => go(async sb => { if (!UUID.test(runId)) return GONE; const r = await ask(sb.rpc("check_status", { p_run: runId })); return r.error ? r : r.data ? r : { error: "not_found", message: "We could not find that check." }; });

/** Files the request, then also emails it, because nobody watches a database table. { data: { requested, emailed } } */
export const requestUpgrade = ({ note = "" } = {}) => go(async (sb, user) => {
  const a = await ask(sb.rpc("my_account")); if (a.error) return a;
  const text = String(note).trim().slice(0, 2000), r = await ask(sb.from("upgrade_requests").insert({ user_id: user.id, workspace_id: a.data?.workspace.id ?? null, note: text })); if (r.error) return r;
  const mail = await submitLead({ type: "upgrade", name: (a.data?.name || user.email || "Account holder").slice(0, 120), email: user.email, message: text, payload: { Workspace: a.data?.workspace.name || "" } }).catch(() => ({ ok: false }));
  return { data: { requested: true, emailed: mail.delivered === "email" } };
});
// ---- more output for a project. Each result is also kept on the project: listProjects() has it as why, versus, audit, drafts[gap] and fixes[].live.
const work = (id, body) => go(async sb => UUID.test(id) ? call(sb, "api/work", { projectId: id, ...body }) : GONE);
/** Why AI names others. { data: { why: { at, of, pages, criteria: [{ id, label, answers, of, by: [{ engine, answers, of }], names, answer_ids, quotes: [{ answer_id, brand, text, engine, prompt }], onSite, siteQuote }] } } }
 *  Runs by itself after a check. pages = how many pages of your site were read. More than one engine: show `by`, not the totals. Errors: limit (3 extra AI calls a week, drafts included), busy, validation (no answers), region, no_answers_key */
export const refreshWhy = id => work(id, { do: "why" });
/** Your home page beside up to 3 others: [{ name, site }]. { data: { versus: [{ name, site, at, checks, page } or { name, site, error, message }] } }, you first. Errors: validation, limit (10 a day) */
export const compareSites = (id, sites) => work(id, { do: "versus", sites });
/** Starts reading your pages: 10 on the free plan, 25 on managed. { data: { state: "running" } }. Then ask auditStatus. Errors: validation (no site), busy, limit (5 a day) */
export const auditSite = id => work(id, { do: "audit" });
/** { data: { state: null | "running" | "done" | "failed", at, found, read } }. Cheap. When it is done, listProjects() has the pages. */
export const auditStatus = id => go(async sb => { if (!UUID.test(id)) return GONE; const r = await ask(sb.rpc("audit_status", { p_project: id })); return r.error ? r : r.data ? r : GONE; });
/** First draft of a page for one question. { data: { at, question, title, description, h1, blocks: [{ h2, text }], faq: [{ q, a }], unknown: [string], used: [{ fact, from }], jsonld, pages } }
 *  What is not on the site or in the saved facts stands as [confirm: ...]. jsonld can be null. Errors: limit, busy, validation, site_unreadable, region, no_answers_key */
export const draft = (id, { gap } = {}) => work(id, { do: "draft", gap });
/** Opens a page and looks for each part of a fix. want: { h1, phrases (8 at most), schema }. fix = its id, else it is kept under the address. { data: { at, url, items: [{ what, ok, detail }] } }. ok null = we could not see the page. */
export const checkLive = (id, { url, want = {}, fix } = {}) => work(id, { do: "live", url, want, fix });
/** The private address for the person's own assistant, one for each project. */
export const connector = {
  /** { data: { on, url: null, createdAt, lastUsedAt } }. The address itself is shown only when it is made: we keep a hash of it. */
  get: id => go(async sb => { if (!UUID.test(id)) return GONE; const r = await ask(sb.rpc("connector_info", { p_project: id })); return r.error ? r : { data: { on: !!r.data.createdAt, url: null, ...r.data } }; }),
  /** { data: { url } }, once. The address before it stops working. */
  create: id => work(id, { do: "connector" }),
  remove: id => go(async sb => { if (!UUID.test(id)) return GONE; const r = await ask(sb.rpc("connector_remove", { p_project: id })); return r.error ? r : { data: { removed: r.data === true } }; }),
};

// ---- the account
const account = body => go(sb => call(sb, "api/account", body));
/** Sends the "confirm your email" link again. mail_off while we can't send email. */
export const resendVerify = () => account({ do: "resend" });
/** Always { data: { ok } } for a proper address, whether it has an account or not. mail_off, validation, busy. */
export const resetPassword = email => open("link", { do: "reset", email });
/** From the link in the reset email: /auth/callback/#do=reset&t=TOKEN. Ends every login. Errors: link_used, weak_password, busy. Two-step login stays on. */
export const finishReset = ({ token, password } = {}) => open("link", { do: "finish", token, password });
/** From #do=confirm&t=TOKEN and #do=email&t=TOKEN. { data: { what: "confirm" | "email", email } }. Errors: link_used, exists, busy. */
export const useLink = token => open("link", { do: "use", token });
/** Other devices are logged out, this one stays. Someone without a password (Google) sets a first one by leaving `current` out. Errors: wrong_password, weak_password, busy, sign_in_again, need_code. */
export const changePassword = ({ current, next } = {}) => go(async (sb, user) => {
  const r = await call(sb, "api/account", { do: "password", current, next }); if (r.error) return r;
  if (r.data.again) { const { error } = await sb.auth.signInWithPassword({ email: user.email, password: next }); if (error) return { data: { ok: true, again: true } }; }   // again: log in with the new password
  return { data: { ok: true } };
});
/** Sends a link to the new address. The address changes when it is pressed, and then every login ends. Errors: mail_off, validation, wrong_password, sign_in_again, busy. */
export const changeEmail = (next, { password } = {}) => account({ do: "email", next, password });
/** others: true keeps this device. */
export const signOutEverywhere = ({ others = false } = {}) => go(async sb => { const r = await call(sb, "api/account", { do: "everywhere", others }); if (!r.error && !others) forget(); return r; });
/** Deletes the account and everything in it, at once. Errors: wrong_password, need_code, bad_code, sign_in_again (Google only: log in again first), busy. */
export const deleteAccount = ({ password = "", code } = {}) => go(async sb => { const r = await call(sb, "api/account", { do: "delete", password, code }); if (!r.error) forget(); return r; });
/** [{ at, what, detail, device }], newest first, 100 at most. what: signed_in, new_device, password_changed, email_confirmed, email_changed, mfa_on, mfa_off, recovery_made, recovery_used, connector_made, connector_removed, data_exported, signed_out_all */
export const activity = () => go(async sb => { await call(sb, "api/account", { do: "activity" }); return ask(sb.from("activity").select("at,what,detail,device").order("at", { ascending: false }).limit(100)); });
/** Two-step login with an authenticator app: list, enroll, verify, challenge, remove as in supabase-auth.js, and recovery codes. */
const told = async r => { if (!r.error) await account({ do: "activity" }); return r; };   // so the list and the email about it do not wait for the timer
export const mfa = { ...M, verify: async x => told(await M.verify(x)), remove: async x => told(await M.remove(x)),
  /** { data: { codes: [10] } }, shown once. Making new ones ends the old ones. */
  recovery: () => account({ do: "recovery" }),
  /** For someone who lost their phone, before the code is given. Takes the authenticator app off. Errors: bad_code, busy. */
  useRecovery: async ({ code } = {}) => { if (!supabaseConfigured()) return notConfigured(); try { const sb = await getClient(), r = await call(sb, "api/recover", { code: String(code || "").trim() }); if (!r.error) await sb.auth.refreshSession(); return r; } catch { return NET; } },
};
/** The one email with a switch: results of a check. { data: { results: boolean } }. Security notices always go out. */
export const emails = {
  get: () => go(async (sb, user) => { const r = await ask(sb.from("profiles").select("alert_mode").eq("id", user.id).maybeSingle()); return r.error ? r : { data: { results: r.data?.alert_mode !== "off" } }; }),
  set: ({ results } = {}) => go(async (sb, user) => { const r = await ask(sb.from("profiles").update({ alert_mode: results === false ? "off" : "real_changes" }).eq("id", user.id).select("id")); return r.error ? r : { data: { results: results !== false } }; }),
};

// ---- the team area. Needs the admin role and two-step login; everyone else gets not_found. Every change is written to the log.
const adm = (fn, args = {}) => go(async sb => { const r = await ask(sb.rpc(fn, args)); return r.error ? r : { data: r.data ?? { ok: true } }; });
export const admin = {
  /** { users, checks: { today, week, failed }, queue, left, leads: { new }, visits: [{ day, visits, starts, sitechecks, signups, checks }], engines } */
  overview: async () => { const r = await adm("admin_overview"); if (r.error) return r; const s = await status(); return { data: { ...r.data, engines: s.data?.engines || [], mail: s.data?.mail ?? null } }; },
  leads: ({ state } = {}) => adm("admin_leads", { p_state: state || null }),
  setLead: (id, { state, note } = {}) => adm("admin_set_lead", { p_id: id, p_state: state ?? null, p_note: note ?? null }),
  people: ({ q = "" } = {}) => adm("admin_people", { p_q: q }),
  setPlan: (id, plan) => adm("admin_set_plan", { p_id: id, p_plan: plan }),
  checks: () => adm("admin_checks"),
  log: () => adm("admin_history"),
};

/** Everything we hold about this person, as one object to save as JSON. */
export const exportAll = () => go(async (sb, user) => {
  const parts = { profile: sb.from("profiles").select("*").eq("id", user.id).maybeSingle(), workspaces: sb.from("workspaces").select("*"), projects: sb.from("projects").select("*"), upgradeRequests: sb.from("upgrade_requests").select("*"), activity: sb.from("activity").select("at,what,detail,device") };
  const out = { exported: new Date().toISOString(), email: user.email }; for (const [k, q] of Object.entries(parts)) { const r = await ask(q); if (r.error) return r; out[k] = r.data; }
  const runs = await rows(() => sb.from("runs").select("id,project_id,week,engines,state,planned,done,message,created_at,finished_at").order("created_at").order("id")); if (runs.error) return runs;
  const answers = await rows(() => sb.from("answers").select("project_id," + COLS).order("id")); if (answers.error) return answers;
  await call(sb, "api/account", { do: "exported" }); return { data: { ...out, checks: runs.data, answers: answers.data } };
});
export const requestDeletion = () => deleteAccountRequest();
