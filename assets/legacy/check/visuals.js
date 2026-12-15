/* Signature visuals: Fig. 02 prompt lottery (simulated), Fig. 03 variance-split slabs and Fig. 04 prompts
   instrument (both computed in this page from the embedded public example with PulseCore / PulseStats). */
(function () {
  "use strict";
  const C = window.PulseCore, S = window.PulseStats;
  const $ = id => document.getElementById(id);
  const NS = "http://www.w3.org/2000/svg";
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const ease = u => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
  const pct = x => (Number.isFinite(x) ? (100 * x).toFixed(0) + "%" : "–");
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const el = (tag, attrs, parent) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); if (parent) parent.appendChild(n); return n; };
  function onVisible(node, cb) {
    if (!("IntersectionObserver" in window)) { cb(true); return; }
    new IntersectionObserver(es => es.forEach(e => cb(e.isIntersecting)), { threshold: 0.01 }).observe(node);
  }

  /* ---------- the public example, analysed once ---------- */
  function example() {
    const t = C.parseCSV(window.PULSE_EXAMPLE_CSV);
    const g = C.suggest(t.header);
    const cols = { prompt: g.prompt, engine: g.engine, run: g.run, mentions: g.mentions, response: g.response };
    const { rows } = C.importRows(t, "answers", cols, C.brandsInList(t, g.mentions), "list", null);
    const res = C.analyse(rows, 0.10);
    const gem = res.reliability.find(r => r.engine === "gemini");
    // the Gemini brand x prompt x run cube, built the way core.analyse builds it, for the G-study components
    const sort = a => [...a].sort((x, y) => (x < y ? -1 : x > y ? 1 : 0));
    const brands = sort(new Set(rows.map(r => r.brand))), prompts = sort(new Set(rows.map(r => r.prompt_id))), runs = sort(new Set(rows.map(r => r.run)));
    const bi = new Map(brands.map((b, i) => [b, i])), pi = new Map(prompts.map((p, i) => [p, i])), ri = new Map(runs.map((r, i) => [r, i]));
    const cube = brands.map(() => prompts.map(() => runs.map(() => NaN)));
    for (const r of rows) if (r.engine === "gemini") cube[bi.get(r.brand)][pi.get(r.prompt_id)][ri.get(r.run)] = r.mentioned;
    const gs = S.gEstimate(cube);
    return { res, gem, g: gs, need: S.promptsNeeded(gs, 0.80, 1), p: res.meta.typical_share, rho: res.meta.typical_icc, prompts: gem.prompts };
  }
  let EX = null;
  try { EX = example(); window.PulseExample = { need: EX.need, gemini: EX.gem, typical_share: EX.p, typical_icc: EX.rho }; }
  catch (e) { /* the figures below show a message instead */ }

  /* ---------- Fig. 02: the prompt lottery (simulated) ---------- */
  (function lottery() {
    const grid = $("lotGrid"), tallyEl = $("lotTally"), again = $("lotAgain");
    if (!grid) return;
    const PHRASES = [
      "best CRM for a small team",
      "which CRM should a 10-person startup use?",
      "top CRM tools for small businesses",
      "affordable CRM with good email integration",
      "CRM recommendations for a growing sales team",
      "easiest CRM to set up quickly",
    ];
    const BRANDS = [["Brand A", "var(--b1)", .30], ["Brand B", "var(--b2)", .26], ["Brand C", "var(--b3)", .20], ["Brand D", "var(--b4)", .14], ["Brand E", "var(--b5)", .10]];
    grid.innerHTML = PHRASES.map((q, i) => `<li class="lcard"><span class="lcard-no"><span>Prompt ${String(i + 1).padStart(2, "0")}</span><span>1 answer</span></span>` +
      `<span class="lcard-q">“${esc(q)}”</span><span class="lflip"><span class="lface front">Asking…</span><span class="lface back"><ol class="lrank"></ol></span></span><span class="sr-only lsr"></span></li>`).join("");
    const cards = [...grid.children];
    let draws = [], timers = [], visible = false, running = false;
    function pick() {
      const pool = BRANDS.map((b, i) => ({ i, w: b[2] }));
      const out = [];
      while (out.length < 3) {
        const tot = pool.reduce((s, x) => s + x.w, 0);
        let r = Math.random() * tot, k = 0;
        while (r > pool[k].w) { r -= pool[k].w; k++; }
        out.push(pool[k].i); pool.splice(k, 1);
      }
      return out;
    }
    function draw() {
      let d, tries = 0;
      do { d = PHRASES.map(pick); tries++; } while (new Set(d.map(x => x[0])).size < 3 && tries < 30);
      draws = d;
      cards.forEach((c, i) => {
        c.querySelector(".lrank").innerHTML = draws[i].map((b, k) => `<li><span class="pos">${k + 1}</span><i style="background:${BRANDS[b][1]}"></i>${BRANDS[b][0]}</li>`).join("");
        c.querySelector(".lsr").textContent = `First named: ${BRANDS[draws[i][0]][0]}, then ${BRANDS[draws[i][1]][0]} and ${BRANDS[draws[i][2]][0]}.`;
      });
    }
    function tally() {
      const n = new Map();
      draws.forEach(d => n.set(d[0], (n.get(d[0]) || 0) + 1));
      const list = [...n.entries()].sort((a, b) => b[1] - a[1]);
      tallyEl.classList.remove("dim");
      tallyEl.innerHTML = `<span class="t-lead">Same intent, six phrasings, ${list.length} different brands named first.</span>` +
        list.map(([b, k]) => `<span class="t-item"><i style="background:${BRANDS[b][1]}" aria-hidden="true"></i>${BRANDS[b][0]} <b>×${k}</b></span>`).join("");
    }
    const clear = () => { timers.forEach(clearTimeout); timers = []; };
    function cycle() {
      clear(); running = true;
      cards.forEach(c => c.classList.remove("done"));
      tallyEl.classList.add("dim");
      timers.push(setTimeout(() => {
        draw();
        cards.forEach((c, i) => timers.push(setTimeout(() => c.classList.add("done"), 250 + i * 480)));
        timers.push(setTimeout(tally, 250 + cards.length * 480 + 300));
        timers.push(setTimeout(() => { if (visible) cycle(); else running = false; }, 250 + cards.length * 480 + 6500));
      }, 450));
    }
    function staticState() { clear(); draw(); cards.forEach(c => c.classList.add("done")); tally(); }
    again.addEventListener("click", () => { if (reduce.matches) staticState(); else cycle(); });
    if (reduce.matches) staticState();
    else { draw(); cards.forEach(c => c.classList.add("done")); tally(); }   // a complete frame before it is first seen
    onVisible(grid, v => { visible = v; if (reduce.matches) return; if (v && !running) cycle(); if (!v) { clear(); running = false; cards.forEach(c => c.classList.add("done")); } });
  })();

  /* ---------- Fig. 03: variance split as a stack of slabs ---------- */
  (function slabs() {
    const stage = $("slabStage"), legend = $("slabLegend"), src = $("slabSource");
    if (!stage) return;
    if (!EX) { src.textContent = "Could not compute the example in this browser."; return; }
    const sh = EX.gem.shares;
    const SL = [   // top to bottom
      { key: "brand", name: "Brand itself", short: "Brand", cls: "var(--split-1)" },
      { key: "brand_x_prompt", name: "Which brands get named depends on the prompt", short: "Brand × prompt", cls: "var(--split-2)" },
      { key: "prompt", name: "Some prompts name more brands", short: "Prompt", cls: "var(--split-3)" },
      { key: "run", name: "Run-to-run", short: "Run", cls: "var(--split-4)" },
    ];
    legend.innerHTML = SL.map(s => `<li data-key="${s.key}" data-share="${sh[s.key]}"><i style="background:${s.cls}" aria-hidden="true"></i><span>${s.name}</span><b>${pct(sh[s.key])}</b></li>`).join("");
    src.textContent = `Source: public SaaS example, Gemini, ${EX.gem.prompts} prompts × ${EX.gem.runs} runs. Computed in this page with the PulseAI engine.`;
    const svg = el("svg", { viewBox: "0 0 600 470", role: "img", "aria-label": "Variance split for Gemini on the public SaaS example: " + SL.map(s => `${s.name} ${pct(sh[s.key])}`).join(", ") }, stage);
    const W = 250, D = 170, T = 210, GAP = 40, PHI = 30 * Math.PI / 180, CX = 270, CY = 396;
    const groups = [];
    for (let i = SL.length - 1; i >= 0; i--) groups[i] = el("g", {}, svg);   // bottom slab painted first
    const labels = SL.map(s => { const g = el("g", { opacity: 0 }, svg); el("line", { stroke: "var(--line-strong)", "stroke-width": 1 }, g); const t = el("text", { "font-size": 12.5, fill: "var(--ink-2)" }, g); t.textContent = `${s.short}  ${pct(sh[s.key])}`; return g; });
    const big = el("text", { "font-size": 26, fill: "var(--ink)", "text-anchor": "middle", "font-family": "var(--mono)" }, svg);
    function proj(x, y, z, th) {
      const xr = x * Math.cos(th) - y * Math.sin(th), yr = x * Math.sin(th) + y * Math.cos(th);
      return [CX + xr, CY + yr * Math.sin(PHI) - z * Math.cos(PHI)];
    }
    const P = pts => pts.map(p => p[0].toFixed(1) + "," + p[1].toFixed(1)).join(" ");
    function render(sep) {
      const th = (32 + 10 * sep) * Math.PI / 180;
      const thick = SL.map(s => Math.max(3, sh[s.key] * T));
      let z = 0;
      const zs = [];
      for (let i = SL.length - 1; i >= 0; i--) { zs[i] = [z, z + thick[i]]; z += thick[i] + GAP * sep; }
      for (let i = SL.length - 1; i >= 0; i--) {
        const g = groups[i];
        g.textContent = "";
        const [z0, z1] = zs[i], x0 = -W / 2, x1 = W / 2, y0 = -D / 2, y1 = D / 2;
        const c = SL[i].cls;
        const faces = [];
        // side faces facing the viewer
        if (Math.sin(th) > 0) faces.push({ pts: [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], o: 0.42 });
        else faces.push({ pts: [[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]], o: 0.42 });
        if (Math.cos(th) > 0) faces.push({ pts: [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], o: 0.72, front: true });
        faces.push({ pts: [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], o: 0.5 });
        for (const f of faces) el("polygon", { points: P(f.pts.map(p => proj(p[0], p[1], p[2], th))), fill: c, "fill-opacity": f.o, stroke: "var(--ink)", "stroke-opacity": 0.28, "stroke-width": 1, "stroke-linejoin": "round" }, g);
        // a light edge along the top front, like the lip of a glass slab
        const a = proj(x0, y1, z1, th), b = proj(x1, y1, z1, th);
        el("line", { x1: a[0], y1: a[1], x2: b[0], y2: b[1], stroke: "#fff", "stroke-opacity": 0.45, "stroke-width": 1 }, g);
        // label with a leader to the right-hand corner
        const r = proj(x1, y1, (z0 + z1) / 2, th);
        const lab = labels[i], line = lab.firstChild, text = lab.lastChild;
        const lx = 450, ly = r[1];
        line.setAttribute("x1", r[0] + 4); line.setAttribute("y1", r[1]); line.setAttribute("x2", lx - 8); line.setAttribute("y2", ly);
        text.setAttribute("x", lx); text.setAttribute("y", ly + 4);
        lab.setAttribute("opacity", clamp((sep - 0.35) / 0.4, 0, 1).toFixed(3));
        if (thick[i] > 60) {
          const m = proj(0, y1, (z0 + z1) / 2, th);
          big.setAttribute("x", m[0]); big.setAttribute("y", m[1] + 9); big.textContent = pct(sh[SL[i].key]);
        }
      }
      svg.appendChild(big);
    }
    let raf = 0, visible = false, last = -1;
    function progress() {
      const r = stage.getBoundingClientRect(), vh = window.innerHeight || 800;
      return clamp((vh * 0.92 - r.top) / (vh * 0.7), 0, 1);
    }
    function tick() { raf = 0; const s = reduce.matches ? 1 : ease(progress()); if (Math.abs(s - last) > 0.002) { last = s; render(s); } }
    const ask = () => { if (!raf && visible) raf = requestAnimationFrame(tick); };
    render(reduce.matches ? 1 : 0);
    onVisible(stage, v => { visible = v; ask(); });
    window.addEventListener("scroll", ask, { passive: true });
    window.addEventListener("resize", ask);
    reduce.addEventListener && reduce.addEventListener("change", () => { last = -1; ask(); });
  })();

  /* ---------- Fig. 04: how many prompts do you need? ---------- */
  (function instrument() {
    const box = $("instrument"), slider = $("promptSlider");
    if (!box || !slider) return;
    if (!EX) { $("insSource").textContent = "Could not compute the example in this browser."; return; }
    const MIN = 10, MAX = 300, need = EX.need, p = clamp(EX.p, 0.05, 0.95);
    box.dataset.need = need === null ? "" : String(need);
    const rel = m => S.gReliability(EX.g, m, 1);
    const hw = m => S.planHalfwidths(p, EX.rho, m, 1).share;
    $("insSource").textContent = `Source: public SaaS example, Gemini, variance components from ${EX.prompts} prompts × ${EX.gem.runs} runs; margin on a typical share of ${pct(EX.p)}. Computed in this page with the PulseAI engine.`;

    /* gauge */
    const gz = $("insGauge"), GC = [130, 132], GR = 100;
    const ang = v => Math.PI * (1 - clamp(v, 0, 1));
    const pt = (v, r) => [GC[0] + r * Math.cos(ang(v)), GC[1] - r * Math.sin(ang(v))];
    const arc = (v0, v1, r) => { const a = pt(v0, r), b = pt(v1, r); return `M${a[0].toFixed(2)},${a[1].toFixed(2)} A${r},${r} 0 0 1 ${b[0].toFixed(2)},${b[1].toFixed(2)}`; };
    el("path", { class: "gz-track", d: arc(0, 1, GR) }, gz);
    const gFill = el("path", { class: "gz-fill", d: arc(0, 0.001, GR) }, gz);
    for (let i = 0; i <= 50; i++) { const v = i / 50, major = i % 5 === 0, a = pt(v, GR - 14), b = pt(v, GR - (major ? 24 : 19)); el("line", { class: "gz-tick" + (major ? " major" : ""), x1: a[0], y1: a[1], x2: b[0], y2: b[1] }, gz); }
    [[0, "0"], [0.5, "0.5"], [1, "1"]].forEach(([v, t]) => { const q = pt(v, GR - 40); const tx = el("text", { x: q[0], y: q[1] + 4, "text-anchor": v === 0 ? "start" : v === 1 ? "end" : "middle" }, gz); tx.textContent = t; });
    const m8a = pt(0.8, GR + 9), m8b = pt(0.8, GR - 9); el("line", { class: "gz-mark", x1: m8a[0], y1: m8a[1], x2: m8b[0], y2: m8b[1] }, gz);
    const m8t = pt(0.8, GR + 20); const t8 = el("text", { x: m8t[0], y: m8t[1], "text-anchor": "start" }, gz); t8.textContent = "0.80";
    const needle = el("line", { class: "gz-needle", x1: GC[0], y1: GC[1] }, gz);
    el("circle", { class: "gz-hub", cx: GC[0], cy: GC[1], r: 5 }, gz);
    const gVal = el("text", { class: "gz-val", x: GC[0], y: GC[1] + 40, "text-anchor": "middle" }, gz);

    /* reliability curve */
    const ch = $("insChart"), X0 = 46, X1 = 500, Y0 = 210, Y1 = 22;
    const cx = m => X0 + (m - MIN) / (MAX - MIN) * (X1 - X0), cy = v => Y0 - clamp(v, 0, 1) * (Y0 - Y1);
    for (const v of [0, 0.2, 0.4, 0.6, 0.8, 1]) { el("line", { class: "ch-grid", x1: X0, x2: X1, y1: cy(v), y2: cy(v) }, ch); const t = el("text", { x: X0 - 8, y: cy(v) + 4, "text-anchor": "end" }, ch); t.textContent = v.toFixed(1); }
    for (const m of [10, 50, 100, 150, 200, 250, 300]) { el("line", { class: "ch-axis", x1: cx(m), x2: cx(m), y1: Y0, y2: Y0 + 5 }, ch); const t = el("text", { x: cx(m), y: Y0 + 19, "text-anchor": "middle" }, ch); t.textContent = m; }
    el("line", { class: "ch-axis", x1: X0, x2: X1, y1: Y0, y2: Y0 }, ch);
    const tx = el("text", { x: X1, y: Y0 + 36, "text-anchor": "end" }, ch); tx.textContent = "prompts, one run each";
    const ty = el("text", { x: X0 - 8, y: Y1 - 8, "text-anchor": "start" }, ch); ty.textContent = "ranking reliability";
    let d = "", area = `M${cx(MIN)},${Y0}`;
    for (let m = MIN; m <= MAX; m += 2) { const s = `${cx(m).toFixed(1)},${cy(rel(m)).toFixed(1)}`; d += (d ? " L" : "M") + s; area += " L" + s; }
    area += ` L${cx(MAX)},${Y0} Z`;
    el("path", { class: "ch-area", d: area }, ch);
    el("line", { class: "ch-thr", x1: X0, x2: X1, y1: cy(0.8), y2: cy(0.8) }, ch);
    const thrT = el("text", { x: X0 + 6, y: cy(0.8) - 6 }, ch); thrT.textContent = "0.80 dependable";
    el("path", { class: "ch-line", d }, ch);
    if (need !== null && need <= MAX) {
      el("line", { class: "ch-need", x1: cx(need), x2: cx(need), y1: cy(0.8), y2: Y0 }, ch);
      el("circle", { cx: cx(need), cy: cy(rel(need)), r: 4, fill: "var(--good)" }, ch);
      const nt = el("text", { class: "ch-need-l", x: cx(need) - 6, y: cy(0.8) - 22, "text-anchor": "end" }, ch); nt.textContent = `0.80 at ${need} prompts`;
    }
    const ex = EX.prompts;
    el("circle", { class: "ch-ex", cx: cx(ex), cy: cy(rel(ex)), r: 3.5 }, ch);
    const et = el("text", { x: cx(ex) + 8, y: cy(rel(ex)) + 16 }, ch); et.textContent = `example: ${ex} prompts`;
    const cur = el("line", { class: "ch-cur", y1: Y1, y2: Y0 }, ch);
    const dot = el("circle", { class: "ch-dot", r: 6 }, ch);

    /* interval on a typical share */
    const iv = $("insInterval"), I0 = 20, I1 = 500, IMAX = 0.5, ix = v => I0 + clamp(v, 0, IMAX) / IMAX * (I1 - I0);
    for (let v = 0; v <= IMAX + 1e-9; v += 0.1) { el("line", { class: "ch-axis", x1: ix(v), x2: ix(v), y1: 46, y2: 51 }, iv); const t = el("text", { x: ix(v), y: 66, "text-anchor": "middle" }, iv); t.textContent = Math.round(v * 100) + "%"; }
    el("line", { class: "ch-axis", x1: I0, x2: I1, y1: 46, y2: 46 }, iv);
    const band = el("line", { class: "iv-band", y1: 28, y2: 28 }, iv);
    const capL = el("line", { class: "iv-cap", y1: 19, y2: 37 }, iv), capR = el("line", { class: "iv-cap", y1: 19, y2: 37 }, iv);
    el("circle", { class: "iv-dot", cx: ix(p), cy: 28, r: 6 }, iv);
    const ivT = el("text", { x: I0, y: 10 }, iv);

    // two decimals, but never show "0.80" for a value just below the bar
    const fmt = r => (r < 0.8 && r.toFixed(2) === "0.80" ? "0.79" : r.toFixed(2));
    function update(m) {
      m = clamp(Math.round(m), MIN, MAX);
      const r = rel(m), h = hw(m);
      $("insCount").textContent = m;
      $("insRel").textContent = fmt(r);
      $("insHw").textContent = `± ${(100 * h).toFixed(1)} pts`;
      slider.style.setProperty("--p", ((m - MIN) / (MAX - MIN) * 100).toFixed(2) + "%");
      slider.setAttribute("aria-valuetext", `${m} prompts: ranking reliability ${fmt(r)}, margin plus or minus ${(100 * h).toFixed(1)} points`);
      const ok = r >= 0.8;
      $("insVerdict").innerHTML = ok
        ? `<b>Dependable.</b> A different set of ${m} prompts would give much the same brand order.`
        : `Below 0.80: a different set of ${m} prompts could reorder the brands.${need !== null ? ` About ${need} prompts reach 0.80.` : ""}`;
      gFill.setAttribute("d", arc(0, Math.max(0.001, r), GR)); gFill.classList.toggle("ok", ok);
      const n = pt(r, GR - 30); needle.setAttribute("x2", n[0].toFixed(2)); needle.setAttribute("y2", n[1].toFixed(2));
      gVal.textContent = fmt(r);
      cur.setAttribute("x1", cx(m)); cur.setAttribute("x2", cx(m));
      dot.setAttribute("cx", cx(m)); dot.setAttribute("cy", cy(r));
      band.setAttribute("x1", ix(p - h)); band.setAttribute("x2", ix(p + h));
      capL.setAttribute("x1", ix(p - h)); capL.setAttribute("x2", ix(p - h)); capR.setAttribute("x1", ix(p + h)); capR.setAttribute("x2", ix(p + h));
      ivT.textContent = `typical share ${pct(EX.p)}: 95% range ${(100 * Math.max(0, p - h)).toFixed(1)}% to ${(100 * (p + h)).toFixed(1)}%`;
    }
    let tween = 0;
    function goTo(target) {
      cancelAnimationFrame(tween);
      const from = Number(slider.value);
      if (reduce.matches || from === target) { slider.value = target; update(target); return; }
      const t0 = performance.now(), dur = 700;
      const step = now => { const u = clamp((now - t0) / dur, 0, 1), v = Math.round(from + (target - from) * ease(u)); slider.value = v; update(v); if (u < 1) tween = requestAnimationFrame(step); };
      tween = requestAnimationFrame(step);
    }
    let touched = false;   // once the visitor uses the instrument, the intro sweep never runs
    slider.addEventListener("input", () => { touched = true; cancelAnimationFrame(tween); update(Number(slider.value)); });
    box.querySelector("[data-prompts]").addEventListener("click", e => { touched = true; goTo(Number(e.currentTarget.dataset.prompts)); });
    const j = $("insJump080");
    if (need === null || need > MAX) j.classList.add("hidden"); else j.addEventListener("click", () => { touched = true; goTo(need); });
    update(Number(slider.value));
    // one introductory sweep the first time the instrument comes into view
    let swept = false;
    onVisible(box, v => {
      if (!v || swept || reduce.matches) return;
      swept = true;
      if (touched || Number(slider.value) !== 50) return;
      slider.value = MIN; update(MIN); setTimeout(() => { if (!touched) goTo(50); else update(Number(slider.value)); }, 200);
    });
  })();
})();
