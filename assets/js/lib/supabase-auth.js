// Supabase Auth wrapper. Not configured => every function returns { error: "not_configured" }. Never a fake login.
// Results: { data } on success, { error: "<code>", message } on failure. The service-role key must never be used here.
import { config, supabaseConfigured } from "./config.js";

let client = null;
export const notConfigured = () => ({ error: "not_configured", message: "Accounts open soon. Join the pilot and we will email you when they do." });
export const isConfigured = supabaseConfigured;

export async function getClient() {
  if (!supabaseConfigured()) return null;
  if (!client) {
    const { createClient } = await import("@supabase/supabase-js"); // lazy: bundle only loads when configured
    client = createClient(config.supabaseUrl, config.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
  }
  return client;
}
export function _resetClient() { client = null; }

const origin = () => (typeof location !== "undefined" ? location.origin : "https://pulseai.page");
const fail = (e, code = "auth_failed") => ({ error: code, message: e?.message || "Something went wrong. Please try again.", status: e?.status });
const EMAIL_RE = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;
export const MIN_PASSWORD = 10;   // the same number as in supabase/functions/_shared/signup.ts
const check = (email, password, min = MIN_PASSWORD) => {
  if (!EMAIL_RE.test((email || "").trim())) return { error: "validation", message: "That email address does not look right." };
  if (password !== undefined && (typeof password !== "string" || password.length < min)) return { error: "validation", message: min > 1 ? `Use at least ${min} characters for the password.` : "Type your password." };
  return null;
};

async function run(fn, validation) {
  if (!supabaseConfigured()) return notConfigured();
  if (validation) return validation;
  try {
    const sb = await getClient();
    const { data, error } = await fn(sb);
    return error ? fail(error) : { data };
  } catch (e) { return fail(e, "network"); }
}

/** Makes the account on our server, then signs in. No confirmation email. { data: { user, session } }
 *  errors: exists, weak_password, busy, validation, server, network. Every message can be shown as it is. */
export const signUpEmail = async (email, password, { fullName = "" } = {}) => {
  if (!supabaseConfigured()) return notConfigured();
  const bad = check(email, password); if (bad) return password?.length < MIN_PASSWORD && !check(email) ? { ...bad, error: "weak_password" } : bad;
  let j; try { const r = await fetch(`${config.supabaseUrl}/functions/v1/api/signup`, { method: "POST", headers: { "Content-Type": "application/json", apikey: config.supabaseAnonKey }, body: JSON.stringify({ name: fullName, email: email.trim(), password }) }); j = await r.json(); }
  catch { return { error: "network", message: "We could not reach the server. Check your connection and try again." }; }
  if (!j.ok && j.error !== "exists") return { error: j.error || "server", message: j.message || "Something went wrong on our side. Please try again." };
  const s = await signInEmail(email, password); if (s.data) return s;   // "exists" with the right password simply signs in
  return j.ok ? { error: "network", message: "Your account is ready. Log in with your email and password." } : { error: "exists", message: j.message };
};
export const signInEmail = (email, password) => run(sb => sb.auth.signInWithPassword({ email: email.trim(), password }), check(email, password, 1));
export const signInGoogle = () => run(sb => sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: origin() + config.routes.callback } }));
export const signOut = () => run(sb => sb.auth.signOut());
export const sendPasswordReset = email => run(sb => sb.auth.resetPasswordForEmail(email.trim(), { redirectTo: origin() + config.routes.resetPassword }), check(email));
export const updatePassword = newPassword => run(sb => sb.auth.updateUser({ password: newPassword }), check("a@b.co", newPassword));
