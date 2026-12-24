// Lead capture. Mail goes out through Web3Forms when its key is set, else through FormSubmit. The lead is also stored in Supabase if configured,
// and if anything fails the visitor gets a copy-paste / mailto fallback so nobody is ever stuck.
// Everything is returned as data; the UI decides how to show it.
import { config, supabaseConfigured, web3formsConfigured, formsubmitConfigured } from "./config.js";

export const LEAD_TYPES = ["agency_pilot", "brand_audit", "program_pilot", "direct_audit", "decision_grade", "waitlist", "contact", "demo", "free_check", "upgrade"];
const SUBJECTS = {
  agency_pilot: "Free pilot audit (agency)", brand_audit: "Export Audit request", program_pilot: "Program pilot",
  direct_audit: "Direct Audit request", decision_grade: "Decision-grade audit request", waitlist: "Accounts waitlist", contact: "Contact",
  demo: "Demo request", free_check: "Free check request", upgrade: "Upgrade request",
};
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@.]+(\.[^\s@.]+)+$/;
const WEB3FORMS_URL = "https://api.web3forms.com/submit";
const lastSent = {};   // per request type, so a demo request does not block a contact message
const lastKey = type => "pulse_last_lead_" + type;

export function _resetRateLimit() { for (const t of LEAD_TYPES) { delete lastSent[t]; try { sessionStorage.removeItem(lastKey(t)); } catch {} } }

export function validateLead(l = {}) {
  const f = {}, s = v => (typeof v === "string" ? v.trim() : "");
  if (!LEAD_TYPES.includes(l.type)) f.type = "Unknown request type.";
  if (!s(l.name)) f.name = "Please tell us your name."; else if (s(l.name).length > 120) f.name = "Name is too long.";
  const email = s(l.email);
  if (!email) f.email = "Please enter your email."; else if (email.length > 254 || !EMAIL_RE.test(email)) f.email = "That email address does not look right.";
  if (s(l.company).length > 160) f.company = "Company name is too long.";
  const msg = s(l.message);
  if (l.type === "contact" && !msg) f.message = "Please write a short message.";
  if (msg.length > 5000) f.message = "Message is too long (5,000 characters max).";
  if (l.payload != null) {
    let len = 0;
    try { len = JSON.stringify(l.payload).length; } catch { f.payload = "Extra details could not be read."; }
    if (len > 4000) f.payload = "Extra details are too long.";
  }
  return f;
}

export function buildMessageText({ type, name, email, company, message, payload }) {
  const lines = ["Hi Neeraj,", "", `${SUBJECTS[type] || "Request"} from the PulseAI website.`, "",
    `Name: ${name}`, `Email: ${email}`, ...(company ? [`Company: ${company}`] : [])];
  for (const [k, v] of Object.entries(payload || {})) if (v !== "" && v != null) lines.push(`${k}: ${typeof v === "object" ? JSON.stringify(v) : v}`);
  if (message) lines.push("", message);
  return lines.join("\n");
}

// What the UI shows when sending failed or is not set up: text to copy, a mailto link, the plain address.
export function buildFallback(lead) {
  const subject = SUBJECTS[lead.type] || "PulseAI request", text = buildMessageText(lead);
  return { email: config.contactEmail, subject, copyText: text,
    mailto: `mailto:${config.contactEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text.replaceAll("\n", "\r\n"))}` };
}

function readLast(type) {
  let t = lastSent[type] || 0;
  try { t = Math.max(t, +sessionStorage.getItem(lastKey(type)) || 0); } catch {}
  return t;
}

async function sendWeb3Forms(lead, text) {
  const res = await fetch(WEB3FORMS_URL, {
    method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ access_key: config.web3formsKey, subject: `PulseAI: ${SUBJECTS[lead.type]}`, from_name: "PulseAI website",
      name: lead.name, email: lead.email, company: lead.company, message: text, botcheck: false }),
  });
  let j = null; try { j = await res.json(); } catch {}
  return res.ok && j && j.success === true;
}

// No account or key needed. The very first message sends you an "Activate Form" email instead; until you click it FormSubmit answers
// success "false", which counts as not delivered, so the visitor gets the copy/email fallback.
async function sendFormSubmit(lead, text) {
  const res = await fetch("https://formsubmit.co/ajax/" + encodeURIComponent(config.formsubmitTo).replace("%40", "@"), {
    method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ _subject: `PulseAI: ${SUBJECTS[lead.type]}`, _template: "table", _captcha: "false", name: lead.name, email: lead.email, company: lead.company, message: text }),
  });
  let j = null; try { j = await res.json(); } catch {}
  return res.ok && !!j && String(j.success) === "true";
}

async function storeLead(lead) {
  if (!supabaseConfigured()) return false;
  try {
    const res = await fetch(`${config.supabaseUrl.replace(/\/$/, "")}/rest/v1/leads`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: config.supabaseAnonKey, ...(config.supabaseAnonKey.startsWith("sb_") ? {} : { Authorization: `Bearer ${config.supabaseAnonKey}` }), Prefer: "return=minimal" },
      body: JSON.stringify({ type: lead.type, name: lead.name, email: lead.email, company: lead.company || null,
        message: lead.message || null, payload: lead.payload || {}, source_page: (typeof location !== "undefined" ? location.pathname : null) }),
    });
    return res.ok;
  } catch { return false; }
}

// submitLead({type,name,email,company,message,payload,honeypot})
// Returns { ok:true, delivered:"web3forms"|"formsubmit"|"stored", stored:boolean }   "stored" = the email failed, but it is in Supabase, Table Editor, leads
//      or { ok:false, error:"validation", fields:{...} }
//      or { ok:false, error:"rate_limited", retryInSeconds }
//      or { ok:false, error:"not_configured"|"send_failed", message, fallback:{email,subject,copyText,mailto} }
// `honeypot` is the value of the hidden decoy input; bots fill it. Bots get a fake success and nothing is sent.
export async function submitLead(input = {}) {
  if (input.honeypot) return { ok: true, delivered: "honeypot", stored: false };
  const lead = { type: input.type, name: (input.name || "").trim(), email: (input.email || "").trim(),
    company: (input.company || "").trim(), message: (input.message || "").trim(), payload: input.payload || {} };
  const fields = validateLead(lead);
  if (Object.keys(fields).length) return { ok: false, error: "validation", fields };
  const wait = readLast(lead.type) + config.rateLimitMs - Date.now();
  if (wait > 0) return { ok: false, error: "rate_limited", retryInSeconds: Math.ceil(wait / 1000) };

  const fallback = buildFallback(lead);
  const via = web3formsConfigured() ? "web3forms" : formsubmitConfigured() ? "formsubmit" : null;
  let sent = false;
  if (via) try { sent = await (via === "web3forms" ? sendWeb3Forms : sendFormSubmit)(lead, fallback.copyText); } catch { sent = false; }
  const stored = await storeLead(lead);
  if (sent || stored) {   // the pause starts only once we really have the message, so after a failure the next press tries again
    lastSent[lead.type] = Date.now(); try { sessionStorage.setItem(lastKey(lead.type), String(lastSent[lead.type])); } catch {}
    return { ok: true, delivered: sent ? via : "stored", stored };
  }
  return { ok: false, error: via ? "send_failed" : "not_configured", stored, fallback,
    message: (via ? "We could not send that just now." : "Online sending is not switched on yet.") + " Copy the message below and email it to " + config.contactEmail + "." };
}

// Optional helper: wire a <form data-lead-form="agency_pilot"> with inputs named name, email, company, message
// (extra inputs with data-payload="Key" go into payload), a hidden decoy input named "website",
// [data-lead-status] (aria-live text) and [data-lead-fallback] (hidden block holding <textarea data-fallback-text>,
// <a data-fallback-mailto>, <button data-fallback-copy>). Sets data-state="idle|sending|sent|error" on the form.
export function bindLeadForm(form) {
  if (!form || form.dataset.bound) return;
  form.dataset.bound = "1";
  const q = s => form.querySelector(s), status = q("[data-lead-status]"), fb = q("[data-lead-fallback]");
  const say = t => { if (status) status.textContent = t; };
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const val = n => form.elements[n]?.value ?? "";
    const payload = {};
    form.querySelectorAll("[data-payload]").forEach(i => (payload[i.dataset.payload] = i.value));
    form.dataset.state = "sending"; say("Sending…"); if (fb) fb.hidden = true;
    form.querySelectorAll(".field-err").forEach(n => n.remove());
    const r = await submitLead({ type: form.dataset.leadForm, name: val("name"), email: val("email"), company: val("company"),
      message: val("message"), payload, honeypot: val("website") });
    if (r.ok) { form.dataset.state = "sent"; say("Thanks. We will reply from " + config.contactEmail + "."); return; }
    form.dataset.state = "error";
    if (r.error === "validation") { say(Object.values(r.fields)[0]); return; }
    if (r.error === "rate_limited") { say(`Please wait ${r.retryInSeconds}s before sending again.`); return; }
    say(r.message);
    if (fb && r.fallback) {
      fb.hidden = false;
      const ta = fb.querySelector("[data-fallback-text]"), a = fb.querySelector("[data-fallback-mailto]"), c = fb.querySelector("[data-fallback-copy]");
      if (ta) ta.value = r.fallback.copyText;
      if (a) a.href = r.fallback.mailto;
      if (c) c.onclick = async () => { try { await navigator.clipboard.writeText(r.fallback.copyText); c.textContent = "Copied"; } catch { ta?.select(); c.textContent = "Press Ctrl+C"; } };
    }
  });
}
