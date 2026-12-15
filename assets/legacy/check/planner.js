/* "Run it for me": drafts a done-for-you audit plan in the browser. Nothing is sent and nothing is run:
   the visitor can copy the plan, download the prompts, or open an email to us (CONTACT_EMAIL). */
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const CFG = window.PULSE_CONFIG || {};
  const EMAIL = typeof CFG.CONTACT_EMAIL === "string" && /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(CFG.CONTACT_EMAIL.trim()) ? CFG.CONTACT_EMAIL.trim() : "";
  const MAX_RIVALS = 9, TARGET = 50, RUNS = 3, MAX_BRAND = 8, MAX_RIVAL = 14;
  const rivals = [];
  let plan = null;

  /* ---- rival chips ---- */
  function drawRivals() {
    $("rivalList").innerHTML = rivals.map((r, i) => `<li class="rchip">${esc(r)}<button type="button" data-i="${i}" aria-label="Remove ${esc(r)}">×</button></li>`).join("");
    $("pRivalInput").disabled = rivals.length >= MAX_RIVALS;
    $("pRivalInput").placeholder = rivals.length >= MAX_RIVALS ? "Nine rivals added" : rivals.length ? "" : "e.g. Rival One";
  }
  function addRival(raw) {
    for (const part of String(raw).split(",")) {
      const r = part.trim().replace(/\s+/g, " ").slice(0, 60);
      if (!r || rivals.length >= MAX_RIVALS || rivals.some(x => x.toLowerCase() === r.toLowerCase())) continue;
      rivals.push(r);
    }
    drawRivals();
  }
  $("pRivalInput").addEventListener("keydown", e => {
    const v = e.target.value;
    if ((e.key === "Enter" || e.key === ",") && v.trim()) { e.preventDefault(); addRival(v); e.target.value = ""; }
    else if (e.key === "Enter") e.preventDefault();
    else if (e.key === "Backspace" && !v && rivals.length) { rivals.pop(); drawRivals(); }
  });
  $("pRivalInput").addEventListener("blur", e => { if (e.target.value.trim()) { addRival(e.target.value); e.target.value = ""; } });
  $("pRivalInput").addEventListener("paste", e => {
    const t = (e.clipboardData || window.clipboardData)?.getData("text");
    if (t && /[,\n]/.test(t)) { e.preventDefault(); addRival(t.replace(/\n/g, ",")); }
  });
  $("rivalList").addEventListener("click", e => { const b = e.target.closest("button[data-i]"); if (b) { rivals.splice(Number(b.dataset.i), 1); drawRivals(); $("pRivalInput").focus(); } });
  $("rivalBox").addEventListener("click", e => { if (e.target === $("rivalBox")) $("pRivalInput").focus(); });
  drawRivals();

  /* ---- prompt templates (buyer intent) ---- */
  const CAT = [
    "best {category}", "best {category} for {use}", "top {category} tools", "which {category} should I choose?",
    "what is the best {category} for a small team?", "{category} for startups", "best {category} for enterprises",
    "which {category} is best for {use}?", "most reliable {category}", "affordable {category}", "easiest {category} to set up",
    "{category} with the best integrations", "{category} recommendations", "compare the leading {category} options",
    "what {category} do experts recommend?", "best {category} for {use} on a budget", "{category} for agencies",
    "{category} for beginners", "best free {category}", "{category} with good customer support", "most popular {category} right now",
    "{category} that scales with a growing team", "secure {category} for regulated industries", "best {category} for remote teams",
    "{category} with the best reporting", "what should I look for in {category}?", "best {category} for small businesses",
    "top-rated {category}", "{category} for {use}: what are my options?", "best {category} for a mid-size company",
    "{category} with a good mobile app", "{category} that is easy for non-technical teams", "best value {category}",
    "which {category} has the best automation?", "{category} for international teams", "best {category} to replace spreadsheets",
    "lightweight {category} for a small budget", "enterprise-grade {category} options", "{category} with strong data privacy",
    "best {category} for fast onboarding", "{category} I can try for free", "what {category} do growing companies use?",
  ];
  const RIVAL = ["{rival} alternatives", "is {rival} worth it?", "competitors to {rival}", "what is {rival} best for?"];
  const BRAND = ["is {brand} good for {use}?", "{brand} alternatives", "{brand} reviews", "what is {brand} best for?", "is {brand} worth it?"];
  const fill = (t, v) => t.replace(/\{(\w+)\}/g, (_, k) => v[k]);

  function generate(v) {
    const seen = new Set(), out = { category: [], rival: [], brand: [] };
    const add = (type, text) => { const k = text.toLowerCase(); if (!seen.has(k)) { seen.add(k); out[type].push({ text, type }); } };
    for (const t of CAT) if (v.use || !t.includes("{use}")) add("category", fill(t, v));
    for (const r of rivals) for (const t of RIVAL) add("rival", fill(t, { ...v, rival: r }));
    for (let i = 0; i < rivals.length; i++) for (let j = i + 1; j < rivals.length; j++) add("rival", `${rivals[i]} vs ${rivals[j]}`);
    for (const r of rivals.slice(0, 4)) add("brand", `${v.brand} vs ${r}`);
    for (const t of BRAND) if (v.use || !t.includes("{use}")) add("brand", fill(t, v));
    // mostly neutral buyer questions; prompts that name the brand are kept to a minority because they inflate visibility
    const brand = out.brand.slice(0, MAX_BRAND);
    const rivalsP = interleave(out.rival, rivals.length).slice(0, MAX_RIVAL);
    const cat = out.category.slice(0, Math.max(0, TARGET - brand.length - rivalsP.length));
    let list = cat.concat(rivalsP, brand);
    if (list.length < TARGET) list = list.concat(out.rival.filter(p => !rivalsP.includes(p)).slice(0, TARGET - list.length));
    return list.slice(0, TARGET);
  }
  function interleave(list, n) {
    if (!n) return list;
    const per = rivals.map(r => list.filter(p => p.text.startsWith(r) || p.text.includes(" " + r)));
    const res = [], used = new Set();
    for (let k = 0; res.length < list.length && k < 40; k++) for (const g of per) { const p = g[k]; if (p && !used.has(p)) { used.add(p); res.push(p); } }
    return res.concat(list.filter(p => !used.has(p)));
  }

  /* ---- plan output ---- */
  const TYPE = { category: "Buyer question", rival: "Names a rival", brand: "Names you" };
  function planText() {
    const p = plan, n = p.prompts.length;
    return [
      "PulseAI done-for-you audit: draft plan (nothing has been run yet)", "",
      `Brand: ${p.brand}`, p.site ? `Website: ${p.site}` : null, `Category: ${p.category}`, p.use ? `Main use case: ${p.use}` : null,
      `Rivals: ${p.rivals.length ? p.rivals.join(", ") : "none listed"}`, `Engines: ${p.engines.join(", ")}`,
      `Plan: ${n} prompts × ${RUNS} runs × ${p.engines.length} engine${p.engines.length > 1 ? "s" : ""} = ${(n * RUNS * p.engines.length).toLocaleString()} answers`, "",
      "Starter prompts (edit before running):", ...p.prompts.map((x, i) => `${i + 1}. ${x.text}`),
    ].filter(x => x !== null).join("\n");
  }
  function csvCell(s) { s = String(s); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; }
  function planCsv() { return "prompt,type\r\n" + plan.prompts.map(p => csvCell(p.text) + "," + csvCell(TYPE[p.type])).join("\r\n") + "\r\n"; }

  function stats() {
    const n = plan.prompts.length, e = plan.engines.length;
    $("pnCount").textContent = n; $("pnAnswers").textContent = (n * RUNS * e).toLocaleString();
    const mail = $("planMail");
    if (mail) mail.href = `mailto:${EMAIL}?subject=${encodeURIComponent("Audit request: " + plan.brand)}&body=${encodeURIComponent(planText())}`;
  }
  function drawPrompts() {
    $("promptList").innerHTML = plan.prompts.map((p, i) =>
      `<li><input type="text" value="${esc(p.text)}" data-i="${i}" aria-label="Prompt ${i + 1}"><span class="ptype">${TYPE[p.type]}</span><button type="button" class="rm" data-rm="${i}" aria-label="Remove prompt ${i + 1}">×</button></li>`).join("");
    stats();
  }
  function renderPlan() {
    const ex = window.PulseExample && window.PulseExample.need;
    const e = plan.engines.length;
    $("planOut").innerHTML =
      `<div class="panel-head"><div><p class="mono-label">Draft plan. Nothing has been run yet.</p><h3>Audit plan for ${esc(plan.brand)}</h3></div></div>` +
      `<dl class="plan-stats"><div><dt>Prompts</dt><dd id="pnCount">${plan.prompts.length}</dd></div><div><dt>Runs per prompt</dt><dd>${RUNS}</dd></div>` +
      `<div><dt>Engines</dt><dd>${e}</dd></div><div><dt>Answers to collect</dt><dd id="pnAnswers"></dd></div></dl>` +
      `<p class="plan-note">50 prompts × 3 runs per engine is the starting point. Some categories need more${ex ? `: on the public SaaS example, Gemini needed about ${ex} prompts for a dependable ranking` : ""}. We size the final panel with you after a first pass.</p>` +
      `<div class="plan-label"><h4>Starter prompts</h4><span class="plan-tag">Starter prompts, edit before running</span></div>` +
      `<ol class="prompt-list" id="promptList"></ol>` +
      `<div class="run-row" style="margin-top:12px"><button class="btn btn-ghost btn-sm" type="button" id="addPrompt">Add a prompt</button></div>` +
      `<div class="plan-actions">` +
      (EMAIL ? `<a class="btn btn-primary" id="planMail" href="#">Request this audit</a>` : "") +
      `<button class="btn btn-secondary" type="button" id="planCopy">Copy plan</button>` +
      `<button class="btn btn-secondary" type="button" id="planCsv">Download prompts (.csv)</button><span class="hint" id="planStatus" role="status" aria-live="polite"></span></div>` +
      `<p class="plan-foot">You can also paste these prompts into your own tracker. ${EMAIL ? "“Request this audit” opens your email app with this plan; nothing is sent until you press send there." : ""}</p>`;
    $("planOut").classList.remove("hidden");
    drawPrompts();
  }
  function status(t) { $("planStatus").textContent = t; clearTimeout(status.t); status.t = setTimeout(() => { $("planStatus").textContent = ""; }, 3500); }

  $("planOut").addEventListener("input", e => { const i = e.target.dataset && e.target.dataset.i; if (i !== undefined && plan) { plan.prompts[Number(i)].text = e.target.value; stats(); } });
  $("planOut").addEventListener("click", e => {
    const t = e.target;
    if (!plan) return;
    if (t.dataset.rm !== undefined) { plan.prompts.splice(Number(t.dataset.rm), 1); drawPrompts(); return; }
    if (t.id === "addPrompt") { plan.prompts.push({ text: "", type: "category" }); drawPrompts(); const ins = $("promptList").querySelectorAll("input"); ins[ins.length - 1].focus(); return; }
    if (t.id === "planCopy") {
      plan.prompts = plan.prompts.filter(p => p.text.trim());
      const text = planText();
      const fallback = () => { const ta = document.createElement("textarea"); ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0"; document.body.appendChild(ta); ta.select(); let ok = false; try { ok = document.execCommand("copy"); } catch (x) { ok = false; } ta.remove(); status(ok ? "Plan copied." : "Copy is blocked here; select the prompts and copy them by hand."); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(() => status("Plan copied."), fallback); else fallback();
      return;
    }
    if (t.id === "planCsv") {
      plan.prompts = plan.prompts.filter(p => p.text.trim()); drawPrompts();
      const blob = new Blob([planCsv()], { type: "text/csv;charset=utf-8" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "pulseai-starter-prompts-" + plan.brand.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + ".csv";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      status("Prompts downloaded.");
    }
  });

  $("planForm").addEventListener("submit", e => {
    e.preventDefault();
    if ($("pRivalInput").value.trim()) { addRival($("pRivalInput").value); $("pRivalInput").value = ""; }
    const v = { brand: $("pBrand").value.trim(), site: $("pSite").value.trim(), category: $("pCat").value.trim(), use: $("pUse").value.trim() };
    const engines = [...document.querySelectorAll("input[name=pEngine]:checked")].map(x => x.value);
    const missing = [!v.brand && "your brand", !v.category && "a category", !engines.length && "at least one engine"].filter(Boolean);
    ["pBrand", "pCat"].forEach(id => $(id).closest(".field").classList.toggle("attention", !$(id).value.trim()));
    if (missing.length) {
      $("planMsg").innerHTML = `<div class="msg err"><span>Add ${esc(missing.join(", ").replace(/, ([^,]*)$/, " and $1"))} to draft the plan.</span></div>`;
      return;
    }
    $("planMsg").innerHTML = "";
    plan = { ...v, rivals: rivals.slice(), engines, prompts: generate(v) };
    renderPlan();
    // v2 site: scroll through Lenis (main.js) when it runs, so the two never fight.
    if (window.__lenis) { window.__lenis.resize(); window.__lenis.scrollTo($("planOut"), { offset: -90 }); }
    else $("planOut").scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    $("planOut").focus({ preventScroll: true });
  });
  ["pBrand", "pCat"].forEach(id => $(id).addEventListener("input", () => $(id).closest(".field").classList.remove("attention")));
  window.PulsePlanner = { csv: () => plan && planCsv(), text: () => plan && planText() };
})();
