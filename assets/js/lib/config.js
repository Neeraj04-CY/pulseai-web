// PulseAI public configuration. The founder's own values live in /pulse-config.js (source: src/pulse-config.js), a plain file loaded before the
// modules, so they can be changed without a build. This file holds the defaults. Every value ships to the browser, so only PUBLIC values belong here:
// never a Supabase secret / "service_role" key, an AI key, a Google client secret or a password.
// An empty value means that feature reports "not_configured" instead of pretending to work. Steps: docs/SETUP_BACKEND.md

// Forwarding address only (never a personal inbox in public source).
export const CONTACT_EMAIL = "neeraj@pulseai.page";

// Mutable object the modules read at call time (tests override it; the site never mutates it).
export const config = {
  web3formsKey: "",
  formsubmitTo: CONTACT_EMAIL,   // forms go here through formsubmit.co when there is no Web3Forms key. "" switches it off.
  supabaseUrl: "",
  supabaseAnonKey: "",           // the "publishable" key (sb_publishable_...) or the older "anon" key
  contactEmail: CONTACT_EMAIL,
  emailSignup: false,            // email and password sign-up through our own server function (cloud.signUp), no confirmation email
  calLink: "",                   // public booking link
  payLinks: { managed: "" },     // public payment page for the managed plan
  rateLimitMs: 30000,
  routes: { login: "/login/", account: "/account/", callback: "/auth/callback/", resetPassword: "/account/?mode=reset" },
};
const isSecret = k => { if (/^sb_secret_|^sk-/.test(k)) return true; try { return JSON.parse(atob(k.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).role === "service_role"; } catch { return false; } };
const link = s => /^https:\/\//i.test(s) ? s : "";
/** Copies /pulse-config.js values over the defaults. Forgives stray spaces and a pasted API path; refuses a secret key. */
export function applySettings(w, c = config) {
  if (!w || typeof w !== "object") return c;
  const v = (k, set) => { if (typeof w[k] === "string") set(w[k].trim()); };
  v("supabaseUrl", s => { const u = s.replace(/\/(rest|auth)\/v1.*$/, "").replace(/\/+$/, ""); c.supabaseUrl = !u || /^https?:\/\//.test(u) ? u : "https://" + u; });
  v("supabaseKey", s => { if (isSecret(s)) console.error("pulse-config.js holds a SECRET key. It was not used. Remove it, make a new secret key in Supabase, and paste the publishable key instead."); else c.supabaseAnonKey = s; });
  v("web3formsKey", s => c.web3formsKey = s); v("formsubmitTo", s => c.formsubmitTo = s); v("calLink", s => c.calLink = link(s)); v("payLinkManaged", s => c.payLinks = { ...c.payLinks, managed: link(s) });
  if (w.emailSignup !== undefined) c.emailSignup = w.emailSignup === true || w.emailSignup === "true";
  return c;
}
applySettings(globalThis.PULSE_CONFIG);
// Local testing: a page served from this computer may bring its own values. Never read on the live site.
if (typeof location !== "undefined" && /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && globalThis.__PULSE_LOCAL__) Object.assign(config, globalThis.__PULSE_LOCAL__);

export const supabaseConfigured = () => !!(config.supabaseUrl && config.supabaseAnonKey);
export const web3formsConfigured = () => !!config.web3formsKey;
export const formsubmitConfigured = () => !!config.formsubmitTo;
