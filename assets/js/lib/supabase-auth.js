// Supabase Auth wrapper. Not configured => every function returns { error: "not_configured" }. Never a fake login.
// Results: { data } on success, { error: "<code>", message } on failure. The service-role key must never be used here.
import { config, supabaseConfigured } from "./config.js";

let client = null;
export const notConfigured = () => ({ error: "not_configured", message: "Accounts open soon. Join the pilot and we will email you when they do." });
export const isConfigured = supabaseConfigured;

/** One client per page. The promise is kept, not the client, so two calls at the same moment share one. */
export async function getClient() {
  if (!supabaseConfigured()) return null;
  return client ||= import("@supabase/supabase-js").then(({ createClient }) => createClient(config.supabaseUrl, config.supabaseAnonKey, { auth: {   // lazy: the bundle only loads when configured
    persistSession: true, autoRefreshToken: true,
    flowType: "pkce",            // Google comes back with a one-time code, never with tokens in the address
    detectSessionInUrl: false,   // only /auth/callback/ reads the address, through finishGoogle() below, so no other page can be handed a login
  } })).catch(e => { client = null; throw e; });
}
export function _resetClient() { client = null; }

const origin = () => (typeof location !== "undefined" ? location.origin : "https://pulseai.page");
const fail = (e, code = "auth_failed") => ({ error: code, message: e?.message || "Something went wrong. Please try again.", status: e?.status, code: e?.code });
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
/** Takes the login out of this browser without asking the server. For when the server has already ended it: account deleted, logged out everywhere. */
export const forget = () => { try { for (const k of Object.keys(localStorage)) if (/^sb-.*-auth-token/.test(k) || k === "pulse_open") localStorage.removeItem(k); } catch {} };
/** Ends this device's session; other devices stay logged in (cloud.signOutEverywhere ends those). Other tabs hear about it by themselves.
 *  Works offline too: the login is removed from this browser even when the server can't be told. */
export const signOut = async () => {
  const r = await run(sb => sb.auth.signOut({ scope: "local" }));
  forget();
  return r.error === "not_configured" ? r : { data: { ok: true } };
};
/** Google's one-time code, as /auth/callback/ finds it in its address. Links in our own emails never log anyone in: see cloud.finishReset and cloud.useLink. */
export const finishGoogle = code => run(sb => sb.auth.exchangeCodeForSession(code));

// ---- two-step login with an authenticator app
const mfaFail = e => e?.status === 429 ? { error: "busy", message: "Too many tries. Wait a minute, then use a new code." }
  : /verification_failed|invalid.*code|validation_failed/i.test(`${e?.code} ${e?.message}`) ? { error: "bad_code", message: "That code didn’t work. Codes change every 30 seconds, so try the newest one." }
  : /fetch|network|load failed/i.test(e?.message || "") ? { error: "network", message: "We couldn’t reach the server. Check your connection and try again." }
  : { error: "server", message: "Something went wrong on our side. Try again in a minute." };
const mfaRun = async fn => { if (!supabaseConfigured()) return notConfigured(); try { return await fn(await getClient()); } catch (e) { return mfaFail(e); } };
const digits = c => String(c ?? "").replace(/\D/g, "");
const prove = async (sb, id, code) => { const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: id, code: digits(code) }); return error ? mfaFail(error) : { data: { ok: true } }; };
/** The QR comes as raw SVG inside a data address; a "#" in it would cut it short, so it is encoded again. */
const image = qr => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(String(qr).replace(/^data:image\/svg\+xml;(charset=)?utf-8,/, ""));
export const mfa = {
  /** { data: { factors: [{ id, name, createdAt }], level: "aal1"|"aal2", needCode } }. Asks the server, so a step added on another device is seen here. */
  list: () => mfaRun(async sb => {
    const f = await sb.auth.mfa.listFactors(); if (f.error) return f.error.status === 401 || f.error.status === 403 || f.error.name === "AuthSessionMissingError" ? { error: "signed_out", message: "Please log in." } : mfaFail(f.error);
    const l = await sb.auth.mfa.getAuthenticatorAssuranceLevel(), level = l.data?.currentLevel || "aal1", factors = f.data.totp.map(x => ({ id: x.id, name: x.friendly_name || "", createdAt: x.created_at }));
    return { data: { factors, level, needCode: factors.length > 0 && level !== "aal2" } };
  }),
  /** Starts a new authenticator. { data: { id, qr, secret, uri } }. Nothing changes for the account until verify() has seen a right code. */
  enroll: () => mfaRun(async sb => {
    const old = await sb.auth.mfa.listFactors(); if (old.error) return mfaFail(old.error);
    for (const f of old.data.all) if (f.status !== "verified") await sb.auth.mfa.unenroll({ factorId: f.id });
    const { data, error } = await sb.auth.mfa.enroll({ factorType: "totp", issuer: "PulseAI", friendlyName: "Authenticator app" });
    return error ? mfaFail(error) : { data: { id: data.id, qr: image(data.totp.qr_code), secret: data.totp.secret, uri: data.totp.uri } };
  }),
  verify: ({ id, code }) => mfaRun(sb => prove(sb, id, code)),
  challenge: ({ code }) => mfaRun(async sb => { const f = await sb.auth.mfa.listFactors(); if (f.error) return mfaFail(f.error); return f.data.totp.length ? prove(sb, f.data.totp[0].id, code) : { data: { ok: true } }; }),
  /** Turns it off. Asks for a fresh code first, so an unlocked laptop is not enough. */
  remove: ({ id, code }) => mfaRun(async sb => { const p = await prove(sb, id, code); if (p.error) return p; const { error } = await sb.auth.mfa.unenroll({ factorId: id }); if (error) return mfaFail(error); await sb.auth.refreshSession(); return { data: { ok: true } }; }),
};
export const sendPasswordReset = email => run(sb => sb.auth.resetPasswordForEmail(email.trim(), { redirectTo: origin() + config.routes.resetPassword }), check(email));
export const updatePassword = newPassword => run(sb => sb.auth.updateUser({ password: newPassword }), check("a@b.co", newPassword));
