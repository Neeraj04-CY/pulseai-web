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
const check = (email, password) => {
  if (!EMAIL_RE.test((email || "").trim())) return { error: "validation", message: "That email address does not look right." };
  if (password !== undefined && (typeof password !== "string" || password.length < 8)) return { error: "validation", message: "Use at least 8 characters for the password." };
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

// fullName/company are stored in user metadata; the database trigger copies them into `profiles`.
export const signUpEmail = (email, password, { fullName = "", company = "", role = "" } = {}) =>
  run(sb => sb.auth.signUp({ email: email.trim(), password,
    options: { data: { full_name: fullName, company, role: String(role).slice(0, 80) }, emailRedirectTo: origin() + config.routes.callback } }), check(email, password));
export const signInEmail = (email, password) => run(sb => sb.auth.signInWithPassword({ email: email.trim(), password }), check(email, password));
export const signInGoogle = () => run(sb => sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: origin() + config.routes.callback } }));
export const signOut = () => run(sb => sb.auth.signOut());
export const sendPasswordReset = email => run(sb => sb.auth.resetPasswordForEmail(email.trim(), { redirectTo: origin() + config.routes.resetPassword }), check(email));
export const updatePassword = newPassword => run(sb => sb.auth.updateUser({ password: newPassword }), check("a@b.co", newPassword));
