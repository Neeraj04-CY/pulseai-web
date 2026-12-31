// Session + profile helpers. Same result convention as supabase-auth.js.
import { config, supabaseConfigured } from "./config.js";
import { getClient, notConfigured } from "./supabase-auth.js";

const wrap = async fn => {
  if (!supabaseConfigured()) return notConfigured();
  try { return await fn(await getClient()); }
  catch (e) { return { error: "network", message: e?.message || "Network problem. Please try again." }; }
};

// { data: session|null } — null means signed out.
export const getSession = () => wrap(async sb => { const { data, error } = await sb.auth.getSession(); return error ? { error: "auth_failed", message: error.message } : { data: data.session }; });

// callback(event, session). Returns { unsubscribe }. Not configured => { error:"not_configured", unsubscribe(){} }.
export function onAuthChange(callback) {
  if (!supabaseConfigured()) return { ...notConfigured(), unsubscribe() {} };
  let sub = null, dead = false;
  getClient().then(sb => { if (dead) return; sub = sb.auth.onAuthStateChange((ev, s) => callback(ev, s)).data.subscription; });
  return { unsubscribe() { dead = true; sub?.unsubscribe(); } };
}

/** Where to go after logging in. Only pages of this site: anything else, and anything that would come straight back here, becomes the fallback.
 *  "/.//evil.example" is refused as well: it cleans up to "//evil.example", which is another site. */
export function safeNext(raw, fallback = "/app/", base = location.origin) {
  const home = new URL(fallback, base).href;
  if (typeof raw !== "string" || !raw.startsWith("/") || raw.length > 500) return home;
  let u; try { u = new URL(raw, base); } catch { return home; }
  return u.origin !== new URL(base).origin || u.pathname.startsWith("//") || /^\/(login|auth)\b/.test(u.pathname) ? home : u.href;
}
/** For every private page: leave as soon as someone logs out, here or in another tab, and don't show it again from the Back button. */
export function leaveOnSignOut(go = () => location.replace(config.routes.login + "?signed_out=1")) {
  onAuthChange(ev => { if (ev === "SIGNED_OUT") go(); });
  addEventListener("storage", e => { if (e.newValue === null && (e.key === null || /^sb-.*-auth-token$/.test(e.key))) go(); });   // a tab that logs out and moves on at once may not get its message out
  addEventListener("pageshow", async e => { if (e.persisted && !(await getSession()).data) go(); });
}
/** GitHub Pages can't send the header that stops other sites from showing our pages in a frame, so private pages check it themselves. */
export const framed = () => { try { return top !== self; } catch { return true; } };

// Call on private pages. Signed out or not configured => redirects to the login route. Resolves { data: session } otherwise.
export async function requireSession(redirect = true) {
  const r = await getSession();
  if (r.data) return r;
  if (redirect && typeof location !== "undefined") location.replace(config.routes.login + "?next=" + encodeURIComponent(location.pathname + location.search + location.hash));
  return r.error ? r : { error: "signed_out", message: "Please sign in." };
}

export const getProfile = () => wrap(async sb => {
  const { data: u } = await sb.auth.getUser();
  if (!u?.user) return { error: "signed_out", message: "Please sign in." };
  const { data, error } = await sb.from("profiles").select("id, full_name, company, role, agency_name, alert_mode, created_at").eq("id", u.user.id).maybeSingle();
  return error ? { error: "db_failed", message: error.message } : { data: { ...data, email: u.user.email, providers: u.user.app_metadata?.providers || [], nudged: !!u.user.user_metadata?.mfa_nudged } };
});

const ALLOWED = ["full_name", "company", "role", "agency_name", "alert_mode"];
export const updateProfile = patch => wrap(async sb => {
  const { data: u } = await sb.auth.getUser();
  if (!u?.user) return { error: "signed_out", message: "Please sign in." };
  const clean = Object.fromEntries(ALLOWED.filter(k => k in patch).map(k => [k, String(patch[k] ?? "").trim().slice(0, 160)]));
  const { data, error } = await sb.from("profiles").update(clean).eq("id", u.user.id).select().maybeSingle();
  return error ? { error: "db_failed", message: error.message } : { data };
});

// Browsers cannot delete auth users. This files a request row and the team deletes the account (see SETUP_BACKEND.md). Used while cloud.deleteAccount is not there.
export const deleteAccountRequest = () => wrap(async sb => {
  const { data: u } = await sb.auth.getUser();
  if (!u?.user) return { error: "signed_out", message: "Please sign in." };
  const { error } = await sb.from("deletion_requests").insert({ user_id: u.user.id, email: u.user.email });
  return error ? { error: "db_failed", message: error.message } : { data: { requested: true } };
});

/** The one-time offer to turn on two-step login was shown. Kept on the account, so it never comes back on another device. */
export const setNudged = () => wrap(async sb => { const { error } = await sb.auth.updateUser({ data: { mfa_nudged: true } }); return error ? { error: "auth_failed", message: error.message } : { data: { ok: true } }; });
