// PulseAI public configuration. Every value here ships to the browser, so only PUBLIC values belong here.
//  - Web3Forms access key: public by design (it only lets people send mail TO your inbox).
//  - Supabase URL + anon key: public by design (row-level security protects the data).
//  - NEVER paste a Supabase "service_role" key, a Google client SECRET, or any password into this repo.
// Leave a value as "" and that feature reports "not_configured" instead of pretending to work.
// Click-by-click steps: docs/SETUP_BACKEND.md

export const PUBLIC_WEB3FORMS_KEY = "";
export const SUPABASE_URL = "";       // e.g. https://abcdxyz.supabase.co
export const SUPABASE_ANON_KEY = "";  // the "anon" / "publishable" key

// Forwarding address only (never a personal inbox in public source).
export const CONTACT_EMAIL = "neeraj@pulseai.page";

// Mutable object the modules read at call time (tests override it; the site never mutates it).
export const config = {
  web3formsKey: PUBLIC_WEB3FORMS_KEY,
  supabaseUrl: SUPABASE_URL,
  supabaseAnonKey: SUPABASE_ANON_KEY,
  contactEmail: CONTACT_EMAIL,
  rateLimitMs: 30000,
  routes: { login: "/login/", account: "/account/", callback: "/auth/callback/", resetPassword: "/account/?mode=reset" },
};

export const supabaseConfigured = () => !!(config.supabaseUrl && config.supabaseAnonKey);
export const web3formsConfigured = () => !!config.web3formsKey;
