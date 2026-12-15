/* PulseAI Reliability Check: the "Start an audit" tool. Everything runs locally; there are no network calls.
   Statistics: engine/stats.js (window.PulseStats) and engine/core.js (window.PulseCore), loaded unchanged. */
(function () {
  "use strict";
  const C = window.PulseCore;
  const CFG = window.PULSE_CONFIG || {};
  const TRACKERS = window.PULSE_TRACKERS || [];
  const ENGINE = { openai: "OpenAI", chatgpt: "ChatGPT", gemini: "Gemini", perplexity: "Perplexity", anthropic: "Claude", claude: "Claude", copilot: "Copilot" };
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const eng = e => ENGINE[String(e).toLowerCase()] || e;
  const pct = (x, d = 0) => (Number.isFinite(x) ? (100 * x).toFixed(d) + "%" : "–");
  const pts = (x, d = 1) => (Number.isFinite(x) ? (x > 0 ? "+" : x < 0 ? "−" : "") + Math.abs(100 * x).toFixed(d) : "–");
  const SELECTS = ["prompt", "engine", "run", "category", "brand", "mentioned", "mentions", "response", "own"];
  const OPTIONAL = new Set(["run", "category", "response", "own"]);
  const LABEL = { prompt: "Prompt", engine: "Engine", run: "Run", category: "Category", brand: "Brand", mentioned: "Mentioned", mentions: "Brands", response: "Answer", own: "Your brand" };
  const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const safeUrl = u => (typeof u === "string" && /^(https?:|mailto:)/i.test(u.trim()) ? u.trim() : "");
  const listJoin = a => a.length <= 1 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1];
  let table = null, fromExample = false, sourceLabel = "", lastRun = null;

  const ICON = {
    err: '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7.5"/><path d="M10 6v4.5M10 13.6v.1"/></svg>',
    ok: '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7.5"/><path d="m6.8 10.2 2.2 2.2 4.2-4.6"/></svg>',
    up: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M6 9.5v-7M3 5.2 6 2.2l3 3"/></svg>',
    down: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M6 2.5v7M3 6.8l3 3 3-3"/></svg>',
    eq: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 4.5h7M2.5 7.5h7"/></svg>',
    q: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M4.3 4.4a1.8 1.8 0 1 1 2.5 1.7c-.5.2-.8.6-.8 1.1v.4M6 9.6v.1"/></svg>',
    real: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="m2.6 6.3 2.2 2.2 4.6-5"/></svg>',
  };

  function msg(el, text, cls) {
    el.innerHTML = text ? `<div class="msg ${cls}">${cls === "err" ? ICON.err : ICON.ok}<span>${esc(text)}</span></div>` : "";
  }
  const layout = () => document.querySelector("input[name=layout]:checked")?.value;
  const match = () => document.querySelector("input[name=match]:checked")?.value || "list";
  const ownMode = () => layout() === "answers" && match() === "list" && !!$("c_own").value;
  // v2 site: main.js runs Lenis smooth scrolling (window.__lenis); scroll through it so the two never fight.
  const scrollTo = (el, block = "start") => window.__lenis ? (window.__lenis.resize(), window.__lenis.scrollTo(el.closest(".ck-step") || el, { offset: -90 })) : el.scrollIntoView({ behavior: reduceMotion() ? "auto" : "smooth", block });

  /* ---------- paths (tabs) ---------- */
  const TABS = ["tabTracker", "tabPlan", "tabDemo"];
  function openPath(name, opts = {}) {
    const map = { tracker: "tabTracker", plan: "tabPlan", demo: "tabDemo" };
    TABS.forEach(id => $(id).setAttribute("aria-selected", String(id === map[name])));
    $("pathTracker").classList.toggle("hidden", name === "plan");
    $("pathPlan").classList.toggle("hidden", name !== "plan");
    $("results").classList.toggle("hidden", name === "plan" || !$("results").innerHTML);
    if (name === "demo") showExample(opts);
    if (name === "plan" && opts.focus) setTimeout(() => $("pBrand").focus({ preventScroll: true }), 50);
  }
  TABS.forEach((id, i) => {
    const t = $(id);
    t.addEventListener("click", () => openPath(t.dataset.path));
    t.addEventListener("keydown", e => {
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft" && e.key !== "Home" && e.key !== "End") return;
      e.preventDefault();
      const n = e.key === "Home" ? 0 : e.key === "End" ? TABS.length - 1 : (i + (e.key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length;
      $(TABS[n]).focus();
    });
  });

  /* ---------- tracker picker ---------- */
  function renderTrackers() {
    $("trackerList").innerHTML = TRACKERS.map((t, i) =>
      `<label><input type="radio" name="tracker" value="${esc(t.id)}"${i === 0 ? " checked" : ""}><span class="fit ${esc(t.fit)}" aria-hidden="true"></span>${esc(t.name)}</label>`).join("");
    $("trackerList").addEventListener("change", showGuide);
    showGuide();
  }
  const tracker = () => TRACKERS.find(t => t.id === document.querySelector("input[name=tracker]:checked")?.value) || TRACKERS[TRACKERS.length - 1];
  function showGuide() {
    const t = tracker();
    if (!t) return;
    $("trackerGuide").innerHTML = `<div class="tg-head"><h4>How to export from ${esc(t.name)}</h4><span class="tg-fit ${esc(t.fit)}">${esc(t.fitLabel)}</span></div>` +
      `<ol class="tg-steps">${t.steps.map(s => `<li>${esc(s)}</li>`).join("")}</ol><p class="tg-note">${esc(t.note)}</p>`;
  }
  function selectTracker(id) {
    const r = document.querySelector(`input[name=tracker][value="${id}"]`);
    if (r) { r.checked = true; showGuide(); }
  }

  /* ---------- loading ---------- */
  function looksLikeAthena(header) {
    const low = new Set(header.map(h => h.trim().toLowerCase()));
    return ["prompt", "model", "mentioned", "competitors mentioned"].every(h => low.has(h));
  }
  const findCol = (header, name) => header.find(h => h.trim().toLowerCase() === name) || "";

  function load(tbl, example, label, opts = {}) {
    msg($("loadmsg"), ""); msg($("mapmsg"), "");
    $("results").classList.add("hidden");
    $("results").innerHTML = "";
    lastRun = null;
    table = tbl;
    if (!table.rows.length) { msg($("loadmsg"), "The file has a header row but no data.", "err"); return false; }
    fromExample = example;
    sourceLabel = label;
    const g = C.suggest(table.header);
    const athena = looksLikeAthena(table.header);
    if (athena) { g.own = findCol(table.header, "mentioned"); g.mentions = findCol(table.header, "competitors mentioned"); g.run = g.run || findCol(table.header, "date"); }
    for (const k of SELECTS) {
      const s = $("c_" + k);
      s.innerHTML = `<option value="">${OPTIONAL.has(k) ? "none" : "choose…"}</option>` + table.header.map(h => `<option>${esc(h)}</option>`).join("");
      s.value = g[k] || "";
    }
    const lay = athena ? "answers" : (g.brand && g.mentioned && !g.mentions ? "long" : "answers");
    document.querySelector(`input[name=layout][value=${lay}]`).checked = true;
    if (lay === "answers") document.querySelector(`input[name=match][value=${!g.mentions && g.response ? "text" : "list"}]`).checked = true;
    if (athena && !opts.keepTracker) selectTracker("athena");
    $("blank").value = "";
    $("brands").value = "";
    fillBrands();
    refresh();
    const need = attentionNeeded();
    $("mapping").open = need.length > 0;
    msg($("loadmsg"), `Loaded ${table.rows.length.toLocaleString()} rows and ${table.header.length} columns${label ? " from " + label : ""}.` +
      (athena ? " This looks like an AthenaHQ export: enter your brand name below." : need.length ? " One thing to check below." : " Columns matched automatically."), "ok");
    $("step2").classList.remove("hidden");
    if (!opts.quiet) { scrollTo($("step2")); (athena ? $("ownBrand") : $("step2")).focus({ preventScroll: true }); }
    return true;
  }

  function attentionNeeded() {
    if (!table) return [];
    const need = [];
    const L = layout(), M = match();
    if (!$("c_prompt").value) need.push("prompt");
    if (!$("c_engine").value) need.push("engine");
    if (L === "long") { if (!$("c_brand").value) need.push("brand"); if (!$("c_mentioned").value) need.push("mentioned"); }
    else if (M === "list") {
      if (!$("c_mentions").value) need.push("mentions");
      if (!$("c_response").value && !$("blank").value) need.push("blank");
    } else if (!$("c_response").value) need.push("response");
    return need;
  }

  function fillBrands() {
    if (layout() === "answers" && match() === "list" && $("c_mentions").value && !$("brands").value.trim())
      $("brands").value = C.brandsInList(table, $("c_mentions").value).join("\n");
  }
  function brandList() {
    if (layout() === "long") {
      const c = $("c_brand").value;
      return c ? [...new Set(table.rows.map(r => (r[c] === null ? "" : String(r[c]).trim())).filter(Boolean))].sort((a, b) => a.localeCompare(b)) : [];
    }
    const seen = new Set();
    return $("brands").value.split("\n").map(s => s.trim()).filter(s => s && !seen.has(s.toLowerCase()) && seen.add(s.toLowerCase()));
  }
  function refresh() {
    if (!table) return;
    const L = layout(), M = match(), own = ownMode();
    $("longCols").classList.toggle("hidden", L !== "long");
    $("answerCols").classList.toggle("hidden", L !== "answers");
    $("mentionsWrap").classList.toggle("hidden", M !== "list");
    $("ownColWrap").classList.toggle("hidden", M !== "list");
    $("responseLabel").textContent = M === "text" ? "Answer text" : "Answer text or status (tells a failed answer apart)";
    $("blankWrap").classList.toggle("hidden", !(L === "answers" && M === "list" && !$("c_response").value));
    $("ownWrap").classList.toggle("hidden", !own);
    $("youWrap").classList.toggle("hidden", own);
    $("brandsLabel").firstChild.textContent = own ? "Rival brands to look for " : "Brands to look for ";
    const you = $("you"), keep = you.value, list = brandList();
    you.innerHTML = `<option value="">none</option>` + list.map(b => `<option>${esc(b)}</option>`).join("");
    you.value = list.includes(keep) ? keep : "";
    const cc = $("c_category").value;
    $("catWrap").classList.toggle("hidden", !cc);
    if (cc) {
      const cats = [...new Set(table.rows.map(r => r[cc]).filter(v => v !== null))].sort();
      const k = $("cat").value;
      $("cat").innerHTML = cats.map(c => `<option>${esc(c)}</option>`).join("");
      if (cats.includes(k)) $("cat").value = k;
    }
    // compact summary of the matches
    const shown = ["prompt", "engine", "run"].concat(L === "long" ? ["brand", "mentioned"] : M === "list" ? ["mentions", "own", "response"] : ["response"], ["category"]);
    const chips = shown.filter(k => $("c_" + k).value).map(k => `<span class="m-chip"><span>${LABEL[k]}</span><b>${esc($("c_" + k).value)}</b></span>`).join("");
    $("matched").innerHTML = `<span class="m-lead">Matched columns:</span>${chips}`;
    const need = attentionNeeded();
    $("mapState").textContent = need.length ? `${need.length} to check` : "All matched";
    $("mapState").classList.toggle("need", need.length > 0);
    if (need.length) $("mapping").open = true;
  }

  function run(opts = {}) {
    msg($("mapmsg"), "");
    if (!table) return;
    const cols = {};
    const L = layout(), own = ownMode();
    const use = ["prompt", "engine", "run", "category"].concat(L === "long" ? ["brand", "mentioned"]
      : (match() === "list" ? ["mentions", "response"].concat(own ? ["own"] : []) : ["response"]));
    for (const k of use) if ($("c_" + k).value) cols[k] = $("c_" + k).value;
    const meaningful = Number($("meaningful").value) / 100;
    if (!(meaningful > 0 && meaningful < 1)) { msg($("mapmsg"), "Set the smallest gap worth acting on between 1 and 50 points.", "err"); return; }
    const ownBrand = own ? $("ownBrand").value.trim() : null;
    if (own && !ownBrand) { $("ownWrap").classList.add("attention"); }
    try {
      const { rows, report } = C.importRows(table, L, cols, L === "answers" ? brandList() : null, match(), $("blank").value || null, ownBrand);
      $("ownWrap").classList.remove("attention");
      const cat = cols.category ? $("cat").value : null;
      const you = own ? ownBrand : ($("you").value || null);
      const res = C.analyse(rows, meaningful, cat, you);
      lastRun = { res, report };
      render(res, report, opts);
    } catch (e) {
      $("results").classList.add("hidden");
      if (own && !ownBrand) $("ownBrand").focus();
      else if (attentionNeeded().length) $("mapping").open = true;
      msg($("mapmsg"), e instanceof C.ImportError ? e.message : "Something went wrong: " + e.message, "err");
    }
  }

  /* ---------- rendering helpers ---------- */
  function chip(v, diff, versus) {
    if (v === "real_difference") {
      if (versus) return diff > 0 ? `<span class="chip v-ahead">${ICON.up}You’re ahead</span>` : `<span class="chip v-behind">${ICON.down}You’re behind</span>`;
      return `<span class="chip v-real">${ICON.real}Real gap</span>`;
    }
    if (v === "within_noise") return `<span class="chip v-noise">${ICON.eq}No meaningful gap</span>`;
    return `<span class="chip v-unsure">${ICON.q}Can’t tell yet</span>`;
  }
  const tone = (v, diff, versus) => v === "real_difference" ? (versus && diff < 0 ? "bad" : "good") : v === "within_noise" ? "noise" : "warn";
  function domainOf(list, meaningful) {
    let m = meaningful;
    for (const x of list) for (const k of ["lo", "hi", "diff"]) if (Number.isFinite(x[k])) m = Math.max(m, Math.abs(x[k]));
    return Math.min(1, Math.ceil(m * 1.08 * 20) / 20);
  }
  function mini(x, dom, meaningful, t) {
    const W = 200, H = 26, P = 6, cy = 13;
    const X = v => P + ((Math.max(-dom, Math.min(dom, v)) + dom) / (2 * dom)) * (W - 2 * P);
    const ns = 'vector-effect="non-scaling-stroke"';
    let s = `<svg class="mini ${t}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">` +
      `<rect class="zone" ${ns} x="${X(-meaningful).toFixed(1)}" y="3" width="${(X(meaningful) - X(-meaningful)).toFixed(1)}" height="${H - 6}"/>` +
      `<line class="z" ${ns} x1="${X(0).toFixed(1)}" x2="${X(0).toFixed(1)}" y1="1" y2="${H - 1}"/>`;
    if (Number.isFinite(x.lo) && Number.isFinite(x.hi)) s += `<line class="iv" ${ns} x1="${X(x.lo).toFixed(1)}" x2="${X(x.hi).toFixed(1)}" y1="${cy}" y2="${cy}"/>`;
    if (Number.isFinite(x.diff)) { const px = X(x.diff).toFixed(2); s += `<line class="pt" ${ns} x1="${px}" x2="${px}" y1="${cy}" y2="${cy}"/>`; }
    return s + `</svg>`;
  }
  const axisMobile = dom => `<p class="axis-mobile" aria-hidden="true">Gap charts run from −${Math.round(dom * 100)} to +${Math.round(dom * 100)} points, with a line at 0.</p>`;
  const axisHead = (label, dom) => `${label}<span class="axis-note" aria-hidden="true"><span>−${Math.round(dom * 100)}</span><span>0</span><span>+${Math.round(dom * 100)}</span></span>`;

  function tally(list, versus) {
    const c = { up: 0, down: 0, real: 0, noise: 0, unsure: 0 };
    for (const x of list) {
      if (x.verdict === "real_difference") { if (versus) (x.diff > 0 ? c.up++ : c.down++); else c.real++; }
      else if (x.verdict === "within_noise") c.noise++; else c.unsure++;
    }
    const n = list.length || 1, seg = (v, cl) => v ? `<span class="${cl}" style="width:${(100 * v / n).toFixed(2)}%"></span>` : "";
    const chips = (versus
      ? `<span class="chip v-ahead">${ICON.up}Ahead <b>${c.up}</b></span><span class="chip v-behind">${ICON.down}Behind <b>${c.down}</b></span>`
      : `<span class="chip v-real">${ICON.real}Real gap <b>${c.real}</b></span>`) +
      `<span class="chip v-noise">${ICON.eq}No meaningful gap <b>${c.noise}</b></span><span class="chip v-unsure">${ICON.q}Can’t tell yet <b>${c.unsure}</b></span>`;
    const bar = versus ? seg(c.up, "sb-good") + seg(c.down, "sb-bad") + seg(c.noise, "sb-noise") + seg(c.unsure, "sb-warn")
      : seg(c.real, "sb-good") + seg(c.noise, "sb-noise") + seg(c.unsure, "sb-warn");
    return `<div class="tally">${chips}</div><div class="stackbar" aria-hidden="true">${bar}</div>`;
  }

  function shareChart(rows, you) {
    rows = [...rows].sort((a, b) => b.share - a.share);
    const maxHi = Math.max(0.2, ...rows.map(r => (Number.isFinite(r.hi) ? r.hi : r.share || 0)));
    const top = Math.min(1, Math.ceil(maxHi * 10) / 10), step = top > 0.5 ? 0.2 : 0.1;
    const w = 360, left = 118, right = 14, rh = 27, t0 = 8, h = t0 + rh * rows.length + 24;
    const X = v => left + Math.max(0, Math.min(1, v / top)) * (w - left - right);
    let s = `<svg class="share-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="Share of answers naming each brand, with 95% intervals">`;
    for (let t = 0; t <= top + 1e-9; t += step) {
      const x = X(t).toFixed(1);
      s += `<line class="grid" x1="${x}" x2="${x}" y1="${t0 - 2}" y2="${h - 20}"/><text class="t" x="${x}" y="${h - 5}" text-anchor="middle">${Math.round(t * 100)}%</text>`;
    }
    rows.forEach((r, i) => {
      const y = t0 + i * rh + rh / 2, me = you !== null && r.brand === you;
      const name = r.brand.length <= 17 ? r.brand : r.brand.slice(0, 16) + "…";
      const tip = `${r.brand}: ${pct(r.share, 1)} (95% interval ${pct(r.lo, 1)} to ${pct(r.hi, 1)})`;
      s += `<g class="row"><title>${esc(tip)}</title><rect class="hit" x="0" y="${(y - rh / 2).toFixed(1)}" width="${w}" height="${rh}"/>` +
        `<text class="${me ? "you-l" : ""}" x="${left - 10}" y="${(y + 4).toFixed(1)}" text-anchor="end">${esc(name)}</text>`;
      if (Number.isFinite(r.lo) && Number.isFinite(r.hi)) s += `<line class="band${me ? " you" : ""}" x1="${X(r.lo).toFixed(1)}" x2="${X(r.hi).toFixed(1)}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}"/>`;
      if (Number.isFinite(r.share)) s += `<circle class="pt${me ? " you" : ""}" cx="${X(r.share).toFixed(1)}" cy="${y.toFixed(1)}" r="${me ? 5.5 : 4.5}"/>`;
      s += `</g>`;
    });
    s += "</svg>";
    // the same numbers as text, so nothing depends on hover
    s += `<details class="tview"><summary>Table view</summary><div class="scroll"><table class="vt"><thead><tr><th scope="col">Brand</th><th scope="col" class="num">Share</th><th scope="col" class="num">95% interval</th></tr></thead><tbody>` +
      rows.map(r => `<tr><td>${esc(r.brand)}</td><td class="num">${pct(r.share, 1)}</td><td class="num">${pct(r.lo, 1)} to ${pct(r.hi, 1)}</td></tr>`).join("") + `</tbody></table></div></details>`;
    return s;
  }
  function relWord(r) { return r >= 0.8 ? "dependable" : r >= 0.6 ? "shaky" : "not dependable"; }
  const relTone = r => (r >= 0.8 ? "rw-good" : r >= 0.6 ? "rw-warn" : "rw-bad");

  /* ---------- executive summary (generated from the results only) ---------- */
  function execSummary(res, rep) {
    const m = res.meta, M = Math.round(m.meaningful * 100);
    const good = [], warn = [], change = [];
    if (res.versus) {
      for (const e of m.engines) {
        const v = res.versus.filter(x => x.engine === e);
        const ahead = v.filter(x => x.verdict === "real_difference" && x.diff > 0).map(x => esc(x.rival));
        const behind = v.filter(x => x.verdict === "real_difference" && x.diff < 0).map(x => esc(x.rival));
        if (ahead.length) good.push(`On ${esc(eng(e))}, <b>${esc(m.your_brand)}</b> is ahead of ${listJoin(ahead)}.`);
        if (behind.length) good.push(`On ${esc(eng(e))}, <b>${esc(m.your_brand)}</b> is behind ${listJoin(behind)}.`);
        const unsure = v.filter(x => x.verdict === "not_enough_data").map(x => esc(x.rival));
        if (unsure.length) warn.push(`${esc(m.your_brand)} vs ${listJoin(unsure)} on ${esc(eng(e))}: can’t tell yet.`);
      }
      const level = res.versus.filter(x => x.verdict === "within_noise").length;
      if (level) warn.push(`${level} rival comparison${level > 1 ? "s are" : " is"} within ±${M} points: fine to call level, not to name a winner.`);
    }
    const realGaps = res.gaps.filter(g => g.verdict === "real_difference");
    for (const g of realGaps) {
      const more = g.diff > 0 ? g.engine_b : g.engine_a, less = g.diff > 0 ? g.engine_a : g.engine_b;
      good.push(`${esc(g.brand)} is named more on ${esc(eng(more))} than on ${esc(eng(less))} (${Math.abs(100 * g.diff).toFixed(1)} points).`);
    }
    if (m.engines.length > 1) {
      const n = res.gaps.filter(g => g.verdict === "not_enough_data").length, z = res.gaps.filter(g => g.verdict === "within_noise").length;
      if (n || z) warn.push(`Of ${res.gaps.length} brand gaps between engines, ${n} need more prompts to tell and ${z} are smaller than ${M} points: don’t report them as differences.`);
    }
    const dirn = res.shares.filter(s => s.label === "directional").length;
    if (dirn) warn.push(dirn > 1 ? `${dirn} brand shares are below 10% or above 90%, or rest on fewer than 20 prompts: treat them as directional.` : `1 brand share is below 10% or above 90%, or rests on fewer than 20 prompts: treat it as directional.`);
    for (const r of res.reliability) {
      if (r.error) { change.push(`${esc(eng(r.engine))}: not enough data for a ranking reliability (${esc(r.error)}).`); continue; }
      const v = r.erho2_now_1run.toFixed(2);
      if (r.erho2_now_1run >= 0.8) change.push(`${esc(eng(r.engine))}: the brand ranking is dependable with ${r.prompts} prompts (${v}).`);
      else if (r.prompts_for_080 === null) change.push(`${esc(eng(r.engine))}: ranking reliability is ${v}, and 0.80 is not reachable by adding prompts with these brands.`);
      else change.push(`${esc(eng(r.engine))}: grow the prompt set from ${r.prompts} to about <b>${r.prompts_for_080.toLocaleString()}</b> for a dependable ranking (now ${v}).`);
    }
    if (rep.answers_missing) change.push(`${rep.answers_missing.toLocaleString()} answers failed or were missing and were left out; check the tracker’s failed runs.`);
    if (!res.versus) change.push(`Choose your brand and run again to get a verdict against each rival.`);
    const col = (cls, title, items, none) => `<div class="exec-col ${cls}"><h4><i aria-hidden="true"></i>${title}</h4>` +
      (items.length ? `<ul>${items.map(x => `<li>${x}</li>`).join("")}</ul>` : `<p class="none">${none}</p>`) + `</div>`;
    return `<section class="exec anim-in" aria-labelledby="execTitle"><div class="exec-head"><div><p class="mono-label">Executive summary</p><h3 id="execTitle">What this data supports${m.category ? ": " + esc(m.category) : ""}</h3></div>` +
      `<div class="exec-actions no-report"><button class="btn btn-secondary btn-sm" type="button" data-act="report">Download report</button><button class="btn btn-ghost btn-sm" type="button" data-act="print">Print / Save as PDF</button></div></div>` +
      `<div class="exec-grid">${col("c-good", "You can report", good, "No gap in this data is clear enough to report yet.")}` +
      col("c-warn", "Don’t report yet", warn, "Nothing flagged.") + col("c-sig", "What to change", change, "Nothing to change.") + `</div></section>`;
  }

  function render(res, rep, opts = {}) {
    const m = res.meta, gaps = res.gaps, M = Math.round(m.meaningful * 100);
    const count = v => gaps.filter(g => g.verdict === v).length;
    const real = count("real_difference"), noise = count("within_noise"), unsure = count("not_enough_data");
    const rels = res.reliability.filter(r => !r.error);
    const weakest = rels.length ? rels.reduce((a, b) => (b.erho2_now_1run < a.erho2_now_1run ? b : a)) : null;
    const today = new Date().toISOString().slice(0, 10);

    let leads = "";
    if (m.engines.length > 1)
      leads += `<p><b>${real} of ${gaps.length}</b> brand gaps between engines are real; ${noise} are smaller than ${M} points; ${unsure} need more prompts to tell.</p>`;
    if (res.versus) {
      const v = res.versus, ahead = v.filter(x => x.verdict === "real_difference" && x.diff > 0).length,
        behind = v.filter(x => x.verdict === "real_difference" && x.diff < 0).length;
      leads += `<p><b>${esc(m.your_brand)}</b> vs ${v.length} rival-engine pairs: ahead in <b>${ahead}</b>, behind in <b>${behind}</b>, no meaningful gap in ${v.filter(x => x.verdict === "within_noise").length}, can’t tell yet in ${v.filter(x => x.verdict === "not_enough_data").length}.</p>`;
    }
    if (!leads) leads = `<p>${m.brands.length} brands on ${esc(eng(m.engines[0]))}: shares with honest ranges, ranking reliability and a prompt plan.</p>`;

    let h = `<div class="print-head"><p class="mono-label">PulseAI Reliability report</p><p>${esc(today)}${sourceLabel ? ", " + esc(sourceLabel) : ""}. Smallest gap worth acting on: ${M} points.</p></div>`;
    h += execSummary(res, rep);
    h += `<div class="res-hero anim-in"><div class="res-hero-top"><span class="res-tag"><i aria-hidden="true"></i>Analysed in your browser${fromExample ? ", public SaaS example" : ""}</span>` +
      `<h3 id="resTitle">Results${m.category ? ": " + esc(m.category) : ""}</h3><div class="res-leads">${leads}</div></div>`;
    h += `<div class="kpis"><div class="kpi"><b>${m.responses.toLocaleString()}</b><span>answers analysed (of ${m.planned_responses.toLocaleString()} prompt × run × engine slots)</span></div>` +
      `<div class="kpi"><b>${m.brands.length} × ${m.engines.length}</b><span>brands × engines, never blended</span></div>` +
      `<div class="kpi"><b>${m.prompts} × ${m.runs}</b><span>prompts × runs</span></div>` +
      (weakest ? `<div class="kpi"><b>${weakest.erho2_now_1run.toFixed(2)}</b><span>weakest ranking reliability (${esc(eng(weakest.engine))}, 1 run; 0.80 = dependable)</span></div>` : "") + `</div>`;
    h += `<div class="res-notes"><p>${rep.answers_missing.toLocaleString()} answers excluded as failed or missing (never counted as “not mentioned”).</p>` +
      rep.notes.map(n => `<p class="note-warn">Note: ${esc(n)}</p>`).join("") + `</div></div>`;

    if (res.versus) {
      const v = [...res.versus].sort((a, b) => (a.engine < b.engine ? -1 : a.engine > b.engine ? 1 : b.diff - a.diff));
      const dom = domainOf(v, m.meaningful);
      const byEngine = [...new Set(v.map(x => x.engine))];
      h += `<section class="card anim-in" aria-labelledby="vsTitle"><div class="card-head"><div><h3 id="vsTitle">${esc(m.your_brand)} vs each rival</h3>` +
        `<p>Gap = your share minus the rival’s, paired by prompt on the same engine. Shaded zone = ±${M} points, your smallest gap worth acting on.</p></div>` +
        `<div class="legend-row"><span><i class="lg-dot"></i>Gap</span><span><i class="lg-band"></i>95% interval</span><span><i class="lg-zone"></i>±${M} points</span></div></div>` +
        tally(v, true) + axisMobile(dom) +
        `<div class="scroll"><table class="vt"><thead><tr><th scope="col">Rival</th><th scope="col">${axisHead("Gap chart", dom)}</th><th scope="col" class="num">Gap (points)</th><th scope="col">Verdict</th><th scope="col" class="num">95% interval</th></tr></thead>` +
        byEngine.map(e => `<tbody><tr><th scope="rowgroup" colspan="5" class="eng-row">${esc(eng(e))}</th></tr>` + v.filter(x => x.engine === e).map(x =>
          `<tr><td class="c-name"><span class="rival">${esc(x.rival)}</span><span class="sr-only"> on ${esc(eng(x.engine))}</span></td><td class="plot">${mini(x, dom, m.meaningful, tone(x.verdict, x.diff, true))}</td>` +
          `<td class="num c-gap">${pts(x.diff)}</td><td class="c-verdict">${chip(x.verdict, x.diff, true)}</td><td class="num iv c-iv">${pts(x.lo)} to ${pts(x.hi)}</td></tr>`).join("") + `</tbody>`).join("") +
        `</table></div></section>`;
    }

    if (m.engines.length > 1) {
      const order = { real_difference: 0, not_enough_data: 1, within_noise: 2 };
      const g = [...gaps].sort((a, b) => order[a.verdict] - order[b.verdict] || Math.abs(b.diff) - Math.abs(a.diff));
      const dom = domainOf(g, m.meaningful);
      h += `<section class="card anim-in" aria-labelledby="egTitle"><div class="card-head"><div><h3 id="egTitle">Gaps between engines</h3>` +
        `<p>Is the same brand named more often on one engine than another? Each gap is paired by prompt.</p></div></div>` + tally(g, false) +
        `<details class="more"><summary>Show all ${g.length} brand gaps</summary>${axisMobile(dom)}<div class="scroll"><table class="vt"><thead><tr><th scope="col">Brand</th><th scope="col">Engines</th><th scope="col">${axisHead("Gap chart", dom)}</th><th scope="col" class="num">Gap (points)</th><th scope="col">Verdict</th><th scope="col" class="num">95% interval</th></tr></thead><tbody>` +
        g.map(x => `<tr><td class="rival c-name">${esc(x.brand)}</td><td class="c-eng">${esc(eng(x.engine_b))} vs ${esc(eng(x.engine_a))}</td><td class="plot">${mini(x, dom, m.meaningful, tone(x.verdict, x.diff, false))}</td><td class="num c-gap">${pts(x.diff)}</td><td class="c-verdict">${chip(x.verdict, x.diff, false)}</td><td class="num iv c-iv">${pts(x.lo)} to ${pts(x.hi)}</td></tr>`).join("") +
        `</tbody></table></div></details></section>`;
    }

    h += `<section class="card anim-in" aria-labelledby="shTitle"><div class="card-head"><div><h3 id="shTitle">Share of answers naming each brand</h3>` +
      `<p>Dot = share; bar = 95% interval that accounts for which prompts were asked. Overlapping bars mean the order of those brands is not settled.</p></div>` +
      `<div class="legend-row"><span><i class="lg-dot"></i>Share</span><span><i class="lg-band"></i>95% interval</span>${m.your_brand ? `<span><i class="lg-dot" style="background:var(--signal)"></i>${esc(m.your_brand)}</span>` : ""}</div></div><div class="grid-cards">`;
    for (const e of m.engines) {
      const rows = res.shares.filter(s => s.engine === e);
      const dirn = rows.filter(r => r.label === "directional").length;
      h += `<div class="sub-card"><h4>${esc(eng(e))}<span>${rows.length} brands</span></h4>${shareChart(rows, m.your_brand)}` +
        (dirn ? `<p class="dir">${dirn} brand${dirn > 1 ? "s" : ""} below 10% or above 90%, or under 20 prompts: treat as directional.</p>` : "") + `</div>`;
    }
    h += `</div></section>`;

    h += `<section class="card anim-in" aria-labelledby="relTitle"><div class="card-head"><div><h3 id="relTitle">How reliable is the brand ranking?</h3>` +
      `<p>Reliability 0.80 or more means rerunning with different prompts would give much the same order.</p></div></div><div class="grid-cards">`;
    for (const r of res.reliability) {
      if (r.error) { h += `<div class="sub-card"><h4>${esc(eng(r.engine))}</h4><p class="hint">Not enough data: ${esc(r.error)}.</p></div>`; continue; }
      const s = r.shares, v = r.erho2_now_1run;
      const need = r.prompts_for_080 === null ? "not reachable with these brands" : `${r.prompts_for_080.toLocaleString()} prompts`;
      const seg = (x, c, label) => `<span style="width:${(100 * x).toFixed(2)}%;background:${c}" title="${label} ${pct(x)}"></span>`;
      h += `<div class="sub-card rel-card"><h4>${esc(eng(r.engine))}<span>${r.prompts} prompts, 1 run</span></h4>` +
        `<div class="rel-top"><span class="rel-num">${v.toFixed(2)}</span><span class="rel-word ${relTone(v)}">${relWord(v)}</span></div>` +
        `<div class="gauge" role="img" aria-label="Reliability ${v.toFixed(2)} on a scale from 0 to 1; 0.80 is dependable"><i data-w="${(100 * Math.max(0, Math.min(1, v))).toFixed(1)}%"></i><em style="left:80%"></em></div>` +
        `<div class="gauge-axis" aria-hidden="true"><span style="left:0">0</span><span style="left:80%">0.80</span><span style="left:100%">1</span></div>` +
        `<p class="rel-need">With ${r.prompts} prompts, one run each. For 0.80: <b>${need}</b>.</p>` +
        `<div class="split-bar" aria-hidden="true">${seg(s.brand, "var(--split-1)", "Brand itself")}${seg(s.brand_x_prompt, "var(--split-2)", "Depends on the prompt")}${seg(s.prompt, "var(--split-3)", "Some prompts name more brands")}${seg(s.run, "var(--split-4)", "Run-to-run")}</div>` +
        `<div class="split-legend"><span><i style="background:var(--split-1)"></i>Brand itself<b>${pct(s.brand)}</b></span>` +
        `<span><i style="background:var(--split-2)"></i>Which brands get named depends on the prompt<b>${pct(s.brand_x_prompt)}</b></span>` +
        `<span><i style="background:var(--split-3)"></i>Some prompts name more brands<b>${pct(s.prompt)}</b></span>` +
        `<span><i style="background:var(--split-4)"></i>Run-to-run<b>${pct(s.run)}</b></span></div></div>`;
    }
    h += `</div></section>`;

    const maxHW = Math.max(...res.plan.map(p => p.half_width).filter(Number.isFinite), 0.01);
    h += `<section class="card anim-in" aria-labelledby="planTitle"><div class="card-head"><div><h3 id="planTitle">How many prompts for a tighter number?</h3>` +
      `<p>Expected 95% margin on a typical brand’s share (${pct(m.typical_share)}), one run per prompt.</p></div></div>` +
      `<table class="sr-only"><caption>Prompt planner</caption><thead><tr><th scope="col">Prompts</th><th scope="col">Margin</th></tr></thead><tbody>` +
      res.plan.map(p => `<tr><td>${p.prompts}</td><td>± ${(100 * p.half_width).toFixed(1)} points</td></tr>`).join("") + `</tbody></table>` +
      `<div class="plan" aria-hidden="true"><div class="plan-row plan-head"><span>Prompts</span><span>Margin</span><span class="m">± points</span></div>` +
      res.plan.map(p => `<div class="plan-row"><span class="p">${p.prompts}</span><span class="plan-track"><i data-w="${(100 * p.half_width / maxHW).toFixed(1)}%"></i></span><span class="m">± ${(100 * p.half_width).toFixed(1)} points</span></div>`).join("") +
      `</div></section>`;

    const contact = safeUrl(CFG.CONTACT_URL);
    if (contact) h += `<div class="cta-box anim-in no-report"><p><b>Want this for a client?</b> The Export Audit turns the same export into a white-label decision report within 48 hours: what to tell the client, what not to claim, how to fix the prompt set. $149 per client brand.</p><a class="btn btn-primary" href="${esc(contact)}" rel="noopener">Request an Export Audit</a></div>`;
    if (fromExample) h += `<p class="hint report-attrib">Example data: Category Ownership Map v2.0, wave 1, SaaS slice (D. Żatuchin, Zenodo, doi:10.5281/zenodo.22693819, CC BY 4.0), reshaped as a tracker export.</p>`;

    const el = $("results");
    el.innerHTML = h;
    el.classList.remove("hidden");
    requestAnimationFrame(() => requestAnimationFrame(() => el.querySelectorAll("[data-w]").forEach(i => { i.style.width = i.dataset.w; })));
    if (!opts.quiet) { scrollTo(el); el.focus({ preventScroll: true }); }
  }

  /* ---------- report download and print ---------- */
  function reportHtml() {
    const el = $("results").cloneNode(true);
    el.querySelectorAll(".no-report").forEach(n => n.remove());
    el.querySelectorAll("details").forEach(d => d.setAttribute("open", ""));
    el.querySelectorAll("[data-w]").forEach(i => { i.style.width = i.dataset.w; });
    el.classList.remove("hidden");
    el.removeAttribute("tabindex"); el.removeAttribute("aria-live");
    // v2 site: styles are linked files, so collect the page's own (same-origin) rules; nothing is fetched.
    const css = ($("siteCss") || {}).textContent || [...document.styleSheets].map(sh => { try { return [...sh.cssRules].map(r => r.cssText).join("\n"); } catch (x) { return ""; } }).join("\n");
    const theme = document.documentElement.getAttribute("data-theme");
    const method = document.querySelector(".foot-notes p");
    return `<!DOCTYPE html><html lang="en"${theme ? ` data-theme="${theme}"` : ""}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">` +
      `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:">` +
      `<title>PulseAI Reliability report</title><style>${css}\n.report-main{padding:40px 0 64px}.report-main .print-head{display:block;margin-bottom:18px}.report-main .print-head p:last-child{color:var(--muted);font-size:14px}.report-foot{margin-top:24px;font-size:13px;color:var(--muted);max-width:92ch}</style></head>` +
      `<body><main class="wrap report-main ck">${el.outerHTML}<div class="report-foot">${method ? method.outerHTML : ""}<p>Generated by the PulseAI Reliability Check in the browser. Nothing was uploaded.</p></div></main></body></html>`;
  }
  function downloadReport() {
    const blob = new Blob([reportHtml()], { type: "text/html" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `pulseai-reliability-report-${new Date().toISOString().slice(0, 10)}.html`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  let printOpened = [];
  window.addEventListener("beforeprint", () => { printOpened = [...$("results").querySelectorAll("details:not([open])")]; printOpened.forEach(d => { d.open = true; }); });
  window.addEventListener("afterprint", () => { printOpened.forEach(d => { d.open = false; }); printOpened = []; });
  $("results").addEventListener("click", e => {
    const b = e.target.closest("[data-act]");
    if (!b) return;
    if (b.dataset.act === "report") downloadReport();
    if (b.dataset.act === "print") window.print();
  });

  /* ---------- file input ---------- */
  function readFiles(files) {
    files = [...files].filter(Boolean);
    if (!files.length) return;
    const total = files.reduce((s, f) => s + f.size, 0);
    if (total > 50 * 1024 * 1024) { msg($("loadmsg"), "That is over 50 MB; please export a smaller date range.", "err"); return; }
    $("dropHint").textContent = files.length === 1 ? files[0].name : `${files.length} files: ${files.map(f => f.name).join(", ")}`;
    Promise.all(files.map(f => new Promise((ok, bad) => { const rd = new FileReader(); rd.onload = () => ok(String(rd.result)); rd.onerror = () => bad(new Error("Could not read " + f.name)); rd.readAsText(f); })))
      .then(texts => {
        let tables;
        try { tables = texts.map(t => C.parseCSV(t)); } catch (e) { msg($("loadmsg"), e.message, "err"); return; }
        let merged = tables[0];
        if (tables.length > 1) {
          const key = h => [...h].map(x => x.trim()).sort().join("\u0000");
          const odd = tables.findIndex(t => key(t.header) !== key(tables[0].header));
          if (odd > 0) { msg($("loadmsg"), `${files[odd].name} has different columns from ${files[0].name}; drop files with the same columns together.`, "err"); return; }
          merged = { header: tables[0].header, rows: tables.flatMap(t => t.rows) };
        }
        load(merged, false, files.length === 1 ? files[0].name : `${files.length} files combined`, { keepTracker: tracker().id !== "other" && tracker().id !== "athena" });
      })
      .catch(e => msg($("loadmsg"), e.message, "err"));
  }
  $("file").addEventListener("change", e => { readFiles(e.target.files); e.target.value = ""; });
  const drop = $("drop");
  ["dragenter", "dragover"].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add("over"); }));
  ["dragleave", "drop"].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.remove("over"); }));
  drop.addEventListener("drop", e => { if (e.dataTransfer) readFiles(e.dataTransfer.files); });
  window.addEventListener("dragover", e => e.preventDefault());
  window.addEventListener("drop", e => e.preventDefault());

  function loadExample(quiet) {
    $("dropHint").textContent = "One file, or several with the same columns. Up to 50 MB. Read in this tab only.";
    let tbl;
    try { tbl = C.parseCSV(window.PULSE_EXAMPLE_CSV); } catch (e) { msg($("loadmsg"), e.message, "err"); return false; }
    const ok = load(tbl, true, "the public SaaS example", { quiet });
    $("you").value = "";
    return ok;
  }
  function showExample(opts = {}) {
    TABS.forEach(id => $(id).setAttribute("aria-selected", String(id === "tabDemo")));
    $("pathTracker").classList.remove("hidden"); $("pathPlan").classList.add("hidden");
    selectTracker("other");
    if (!loadExample(true)) return;
    if ([...$("you").options].some(o => o.value === "HubSpot")) $("you").value = "HubSpot";
    run(opts);
  }
  $("example").addEventListener("click", () => loadExample(false));
  document.querySelectorAll("input[name=layout],input[name=match]").forEach(i => i.addEventListener("change", () => { fillBrands(); refresh(); }));
  $("c_mentions").addEventListener("change", () => { $("brands").value = ""; fillBrands(); refresh(); });
  ["c_response", "c_brand", "c_category", "c_own", "c_prompt", "c_engine", "c_mentioned", "blank", "brands"].forEach(id => $(id).addEventListener("change", refresh));
  $("brands").addEventListener("input", refresh);
  $("ownBrand").addEventListener("input", () => $("ownWrap").classList.remove("attention"));
  $("run").addEventListener("click", () => {
    const b = $("run");
    b.disabled = true; b.textContent = "Running…";
    setTimeout(() => { try { run(); } finally { b.disabled = false; b.textContent = "Run the check"; } }, 30);
  });

  renderTrackers();
  window.PulseApp = { showExample, openPath, reportHtml };
})();
