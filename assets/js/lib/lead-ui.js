// One form footer for every lead form: sends, says what happened, and offers a copy if sending fails.
import { h } from "../wb/ui.js"; import { submitLead } from "./forms.js";
export const field = (l, el, hint) => h("label", {}, h("b", {}, l), hint ? h("small", {}, hint) : null, el);
export const trap = () => h("div.hp", { ariaHidden: "true" }, h("label", {}, "Website", h("input", { name: "website", tabIndex: -1, autocomplete: "off" })));
export function leadForm({ type, body, button, payload, message, onSent, after, check }) {
  const st = h("p.err", { role: "alert" }), fb = h("div"), btn = h("button.btn", { type: "submit" }, button);
  const form = h("form.f", { noValidate: true, onsubmit: async e => {
    e.preventDefault(); st.textContent = ""; fb.replaceChildren(); const v = n => form.elements[n]?.value?.trim() ?? ""; form.querySelectorAll("[aria-invalid]").forEach(i => i.removeAttribute("aria-invalid")); const flag = (n, m) => { st.textContent = m; const i = form.elements[n]; i?.setAttribute?.("aria-invalid", "true"); i?.focus?.(); }, bad = v("name") && v("email") && check?.(v); if (bad) return flag(...bad); btn.disabled = true; btn.textContent = "Sending…";
    const r = await submitLead({ type, name: v("name"), email: v("email"), company: v("company"), message: message ? message(v) : v("message"), payload: payload?.(v) || {}, honeypot: v("website") }); btn.disabled = false; btn.textContent = button;
    if (r.ok) return onSent(v); if (r.error === "validation") return flag(Object.keys(r.fields)[0], Object.values(r.fields)[0]); if (r.error === "rate_limited") { st.textContent = `Sent a moment ago. Try again in ${r.retryInSeconds} seconds.`; return; }
    const ta = h("textarea", { readOnly: true, rows: 6, value: r.fallback.copyText, ariaLabel: "Your message, ready to copy" });
    st.textContent = "That didn’t go through. Send it by email instead and it will reach us."; fb.replaceChildren(h("div.fb", {}, ta, h("div.row", {}, h("a.btn.sm", { href: r.fallback.mailto }, "Open my email app"), h("button.btn.ghost.sm", { type: "button", onclick: async ev => { try { await navigator.clipboard.writeText(r.fallback.copyText); ev.target.textContent = "Copied"; } catch { ta.select(); } } }, "Copy the message")), h("p.fine", {}, "Send it to neeraj@pulseai.page."))); after?.();
  } }, ...body, trap(), h("div", {}, btn, st), fb); return form;
}
/** A row of choices that behaves like radio buttons: arrow keys work and focus stays put. */
export function choices(opts, value, onpick, label) {
  const bs = opts.map(o => h("button", { type: "button", role: "radio", onclick: () => pick(o.id), onkeydown: e => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!d) return; e.preventDefault(); const i = (bs.indexOf(e.currentTarget) + d + bs.length) % bs.length; pick(opts[i].id); bs[i].focus(); } }, o.name));
  const paint = v => bs.forEach((b, i) => { const on = opts[i].id === v; b.classList.toggle("on", on); b.setAttribute("aria-checked", String(on)); b.tabIndex = on || (!v && !i) ? 0 : -1; }), pick = v => { paint(v); onpick(v); };
  paint(value); return h("div.types", { role: "radiogroup", ariaLabel: label }, ...bs);
}
