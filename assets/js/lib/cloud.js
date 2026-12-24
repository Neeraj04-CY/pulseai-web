// Projects, checks and answers kept in the PulseAI account (Supabase). Used only when signed in; the app works without it.
// Every call resolves to { data } or { error, message, ... }. Not configured => { error: "not_configured" }. Nothing here ever throws.
// Error codes: not_configured, signed_out, limit, validation, not_found, quota (+ nextCheckAt), busy, no_answers_key, site_unreadable, suggest_failed, server, network.
import { supabaseConfigured } from "./config.js";
import { getClient, notConfigured } from "./supabase-auth.js";
import { deleteAccountRequest } from "./session.js";
import { buildQuestions, cleanSite } from "./questions.js";
import { namesIn } from "../app2/names.js";
import { factsOf, mergeFound } from "../app2/found.js";
import { submitLead } from "./forms.js";

export const configured = supabaseConfigured;
// The whole project is kept, notes and all, except what lives elsewhere (id, answers), or is only true in one browser (loaded, plan).
const LEAVE = new Set(["id", "cloud", "updated", "answers", "loaded", "plan", "found", "__proto__", "constructor", "prototype"]);
const configOf = p => Object.fromEntries(Object.entries(JSON.parse(JSON.stringify(p || {}))).filter(([k]) => !LEAVE.has(k) && /^[a-zA-Z]\w{0,40}$/.test(k)));
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SIGNED_OUT = { error: "signed_out", message: "Please sign in." };
const GONE = { error: "not_found", message: "We could not find that project in your account." };
const NET = { error: "network", message: "We could not reach your account. Check your connection and try again." };
/** Database errors: our own rules start with "limit:" or "invalid:" and are written for people. Everything else stays general. */
function dbError(e, status) {
  const m = String(e?.message || ""), own = m.match(/^(limit|invalid): (.+)$/s);
  if (own) return { error: own[1] === "limit" ? "limit" : "validation", message: own[2] };
  if (e?.code === "PGRST301" || e?.code === "PGRST303" || status === 401) return SIGNED_OUT;
  if (!e?.code && /fetch|network|load failed|abort/i.test(m)) return NET;
  return { error: "server", message: "Something went wrong on our side. Please try again." };
}
async function go(fn) {
  if (!supabaseConfigured()) return notConfigured();
  try { const sb = await getClient(), { data } = await sb.auth.getSession(); return data?.session ? await fn(sb, data.session.user) : SIGNED_OUT; }
  catch { return NET; }
}
const ask = async q => { const { data, error, status } = await q; return error ? dbError(error, status) : { data }; };
async function call(sb, name, body) {
  const { data, error } = await sb.functions.invoke(name, { body });
  if (!error) return { data };
  let j = null; try { j = await error.context?.json?.(); } catch {}
  return j?.error ? j : error.context?.status ? { error: "server", message: "Something went wrong on our side. Please try again." } : NET;
}
const toProject = r => ({ fixes: [], skip: [], ...configOf(r.config), id: r.id, cloud: true, updated: r.updated_at, found: r.found || [], answers: [] });

/** { data: null } means signed out. */
export async function me() {
  const r = await go(async (sb, user) => {
    const a = await ask(sb.rpc("my_account")); if (a.error) return a;
    if (!a.data) return { data: null };
    const m = user.user_metadata || {};
    return { data: { id: user.id, email: user.email, name: a.data.name || m.full_name || m.name || user.email, workspace: a.data.workspace, usage: a.data.usage } };
  });
  return r.error === "signed_out" ? { data: null } : r;
}
export const listProjects = () => go(async sb => { const r = await ask(sb.from("projects").select("id,config,updated_at,found").order("created_at")); return r.error ? r : { data: r.data.map(toProject) }; });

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
  const a = await ask(sb.rpc("my_account")); if (a.error) return a; if (!a.data) return SIGNED_OUT;
  const r = await ask(sb.from("projects").insert({ workspace_id: a.data.workspace.id, config }).select("id").single()); return r.error ? r : { data: { id: r.data.id } };
});
export const deleteProject = id => go(async sb => { if (!UUID.test(id)) return GONE; const r = await ask(sb.from("projects").delete().eq("id", id).select("id")); return r.error ? r : r.data.length ? { data: { id } } : GONE; });

/** Pages through every row: Supabase returns 1,000 at most per request. */
async function rows(make) {
  const out = []; for (let at = 0; ; at += 1000) { const r = await ask(make().range(at, at + 999)); if (r.error) return r; out.push(...r.data); if (r.data.length < 1000) return { data: out }; }
}
const same = t => String(t).trim().replace(/\s+/g, " ").toLowerCase();
const COLS = "week,engine,prompt,prompt_text,run,ok,text,named,sources,model,at,origin,others";
/** { data: answers, found: [{ name, variants, count }] }. Each answer has others: the businesses it names (null = not read yet), see app2/found.js.
 *  Answers to the questions as they are worded now. If a question was reworded, answers to the old wording are left out, because they answer something else.
 *  Names are matched again against today's brand list, so a rival added later is counted in old answers too. */
export const getAnswers = id => go(async sb => {
  if (!UUID.test(id)) return GONE;
  const p = await ask(sb.from("projects").select("config,found").eq("id", id).maybeSingle()); if (p.error) return p; if (!p.data) return GONE;
  const q = new Map((p.data.config.prompts || []).map(x => [x.id, same(x.text)])), brands = p.data.config.brands || [];
  const r = await rows(() => sb.from("answers").select(COLS).eq("project_id", id).order("id")); if (r.error) return r;
  const rows_ = r.data.filter(a => q.get(a.prompt) === same(a.prompt_text)), top = {};   // own-key runs are numbered after ours when both have the same date
  for (const a of rows_) if (a.origin === "server") { const k = a.week + a.engine; top[k] = Math.max(top[k] || 0, a.run); }
  return { found: p.data.found || [], data: rows_.map(({ prompt_text, ...a }) => ({ ...a, run: a.origin === "own_key" ? a.run + (top[a.week + a.engine] || 0) : a.run, named: a.ok ? namesIn(a.text, brands) : [], others: a.ok ? a.others : [] })) };
});
/** Reads who is named in answers that were never read: older ones, or when the first try failed. { data: { read: 12 } }. Then call getAnswers again. */
export const readNames = id => go(async sb => UUID.test(id) ? call(sb, "check", { projectId: id, names: true }) : GONE);
/** Keeps answers the person collected with their own key: [{ week: "YYYY-MM-DD", engine, prompt, run, ok, text, named, others, sources, model }].
 *  others and found (second list) come from findNames() in app2/found.js; leave others out if you did not run it, and the server reads them later.
 *  Sending the same rows again changes nothing, so a retry is safe. Rows are stored as origin "own_key" and never replace ours. { data: { saved, skipped } } */
export const saveOwnAnswers = (id, rows, found = []) => go(async sb => {
  if (!UUID.test(id)) return GONE;
  const p = await ask(sb.from("projects").select("config,found").eq("id", id).maybeSingle()); if (p.error) return p; if (!p.data) return GONE;
  const facts = factsOf(p.data.config), f = found.map(x => ({ name: x.name, variants: x.variants?.length ? x.variants : [x.name] })), m = mergeFound([{ names: f, byAnswer: [f.map(x => x.name)] }], facts, p.data.found || []), nameOf = new Map(f.map((x, i) => [x.name, m.byPart[0][0].length === f.length ? m.byPart[0][0][i] : m.names.find(n => n.variants.some(v => x.variants.includes(v)))?.name || x.name])), names = m.names.slice(0, 100).map(n => ({ name: n.name, variants: n.variants.slice(0, 20) }));   // same names as the account already uses
  const list = (Array.isArray(rows) ? rows : []).map(({ week, engine, prompt, run, ok, text, named, others, sources, model }) => ({ week: String(week || "").slice(0, 10), engine, prompt, run: Number(run), ok: !!ok, text: ok ? text : "", named, ...(Array.isArray(others) ? { others: [...new Set(others.map(o => nameOf.get(o) || o))] } : {}), sources, model })), out = { saved: 0, skipped: 0 };
  for (let i = 0; i < list.length; i += 200) { const r = await ask(sb.rpc("save_own_answers", { p_project: id, p_rows: list.slice(i, i + 200), p_found: names })); if (r.error) return { ...r, ...out }; out.saved += r.data.saved; out.skipped += r.data.skipped; }
  return { data: out };
});

/** Reads the site and suggests what to fill in. Questions are topped up to 10 from our own templates when the reading gives fewer. */
export const suggest = ({ site } = {}) => go(async sb => {
  const r = await call(sb, "suggest", { site: String(site || "").trim() }); if (r.error) return r;
  const d = r.data, seen = new Set(d.questions.map(same)), more = d.sells ? buildQuestions({ ...d, rivals: d.rivals }, 20).filter(q => !seen.has(same(q))) : [];
  return { data: { ...d, site: cleanSite(site), questions: [...d.questions, ...more].slice(0, 10) } };
});
export const startCheck = id => go(sb => call(sb, "check", { projectId: id }));
export const checkStatus = runId => go(async sb => { if (!UUID.test(runId)) return GONE; const r = await ask(sb.rpc("check_status", { p_run: runId })); return r.error ? r : r.data ? r : { error: "not_found", message: "We could not find that check." }; });

/** Files the request, then also emails it, because nobody watches a database table. { data: { requested, emailed } } */
export const requestUpgrade = ({ note = "" } = {}) => go(async (sb, user) => {
  const a = await ask(sb.rpc("my_account")); if (a.error) return a;
  const text = String(note).trim().slice(0, 2000), r = await ask(sb.from("upgrade_requests").insert({ user_id: user.id, workspace_id: a.data?.workspace.id ?? null, note: text })); if (r.error) return r;
  const mail = await submitLead({ type: "upgrade", name: (a.data?.name || user.email || "Account holder").slice(0, 120), email: user.email, message: text, payload: { Workspace: a.data?.workspace.name || "" } }).catch(() => ({ ok: false }));
  return { data: { requested: true, emailed: !!mail.ok && mail.delivered !== "stored" } };
});
/** Everything we hold about this person, as one object to save as JSON. */
export const exportAll = () => go(async (sb, user) => {
  const parts = { profile: sb.from("profiles").select("*").eq("id", user.id).maybeSingle(), workspaces: sb.from("workspaces").select("*"), projects: sb.from("projects").select("*"), upgradeRequests: sb.from("upgrade_requests").select("*"), deletionRequests: sb.from("deletion_requests").select("*") };
  const out = { exported: new Date().toISOString(), email: user.email }; for (const [k, q] of Object.entries(parts)) { const r = await ask(q); if (r.error) return r; out[k] = r.data; }
  const runs = await rows(() => sb.from("runs").select("id,project_id,week,engines,state,planned,done,message,created_at,finished_at").order("created_at").order("id")); if (runs.error) return runs;
  const answers = await rows(() => sb.from("answers").select("project_id," + COLS).order("id")); if (answers.error) return answers;
  return { data: { ...out, checks: runs.data, answers: answers.data } };
});
export const requestDeletion = () => deleteAccountRequest();
