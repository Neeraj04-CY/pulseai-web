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

// Call on private pages. Signed out or not configured => redirects to the login route. Resolves { data: session } otherwise.
export async function requireSession(redirect = true) {
  const r = await getSession();
  if (r.data) return r;
  if (redirect && typeof location !== "undefined") location.replace(config.routes.login + "?next=" + encodeURIComponent(location.pathname));
  return r.error ? r : { error: "signed_out", message: "Please sign in." };
}

export const getProfile = () => wrap(async sb => {
  const { data: u } = await sb.auth.getUser();
  if (!u?.user) return { error: "signed_out", message: "Please sign in." };
  const { data, error } = await sb.from("profiles").select("id, full_name, company, role, agency_name, created_at").eq("id", u.user.id).maybeSingle();
  return error ? { error: "db_failed", message: error.message } : { data: { ...data, email: u.user.email } };
});

const ALLOWED = ["full_name", "company", "role", "agency_name"];
export const updateProfile = patch => wrap(async sb => {
  const { data: u } = await sb.auth.getUser();
  if (!u?.user) return { error: "signed_out", message: "Please sign in." };
  const clean = Object.fromEntries(ALLOWED.filter(k => k in patch).map(k => [k, String(patch[k] ?? "").trim().slice(0, 160)]));
  const { data, error } = await sb.from("profiles").update(clean).eq("id", u.user.id).select().maybeSingle();
  return error ? { error: "db_failed", message: error.message } : { data };
});

// Browsers cannot delete auth users. This files a request row; the founder deletes the account (see SETUP_BACKEND.md).
export const deleteAccountRequest = () => wrap(async sb => {
  const { data: u } = await sb.auth.getUser();
  if (!u?.user) return { error: "signed_out", message: "Please sign in." };
  const { error } = await sb.from("deletion_requests").insert({ user_id: u.user.id, email: u.user.email });
  return error ? { error: "db_failed", message: error.message } : { data: { requested: true } };
});
