/* Hero visual: "tracker view" bars that jump with every rerun, then settle into
   prompt-clustered ranges with verdicts. Simulated, illustrative data only. */
(function () {
  "use strict";
  const stage = document.getElementById("heroViz");
  if (!stage) return;
  const modeEl = document.getElementById("vizMode");
  const stepEl = document.getElementById("vizStep");
  const pauseBtn = document.getElementById("vizPause");
  const NS = "http://www.w3.org/2000/svg";
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");

  const ROWS = [
    { name: "Your brand", p: 0.41, you: true },
    { name: "Rival A", p: 0.18, v: "good" },
    { name: "Rival B", p: 0.36, v: "warn" },
    { name: "Rival C", p: 0.28, v: "warn" },
    { name: "Rival D", p: 0.09, v: "good" },
  ];
  const HALF = 0.105, MAXV = 0.6, RUNS = 6, RUN_MS = 820, DOTS = 26;
  const T = { settle: RUNS * RUN_MS + 200, interval: 6500, chips: 7600, fade: 13600, end: 14300 };
  const CAPTIONS = [
    [0, "Every rerun moves the number."],
    [T.settle, "Pooling answers across prompts and runs…"],
    [T.interval, "The range each share could be in, and whether your lead is real."],
  ];

  let L, svg, rows = [], data, t0 = 0, raf = 0, paused = false, visible = true, pausedAt = 0, lastCap = -1;

  const el = (tag, attrs, parent) => {
    const n = document.createElementNS(NS, tag);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  };
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const easeOut = u => 1 - Math.pow(1 - clamp(u, 0, 1), 3);
  const easeBack = u => { u = clamp(u, 0, 1); const c = 1.7; return 1 + (c + 1) * Math.pow(u - 1, 3) + c * Math.pow(u - 1, 2); };
  function gauss() { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }

  function layout() {
    const w = stage.clientWidth || 560;
    const compact = w < 470;
    const W = compact ? 360 : 560, H = compact ? 300 : 300;
    return compact
      ? { W, H, compact, x0: 76, x1: 226, valX: 236, chipR: W, top: 30, gap: 48, labelSize: 12.5 }
      : { W, H, compact, x0: 100, x1: 356, valX: 368, chipR: W, top: 30, gap: 48, labelSize: 13 };
  }
  const X = v => L.x0 + (clamp(v, 0, MAXV) / MAXV) * (L.x1 - L.x0);

  function newData() {
    return ROWS.map(r => ({
      runs: Array.from({ length: RUNS }, () => clamp(r.p + gauss() * 0.075, 0.02, 0.58)),
      dots: Array.from({ length: DOTS }, (_, k) => ({
        v: clamp(r.p + gauss() * 0.06, 0.01, 0.59), dy: (Math.random() - 0.5) * 18,
        s: T.settle + k * (1050 / DOTS) + Math.random() * 60,
      })),
    }));
  }

  function build() {
    L = layout();
    stage.textContent = "";
    stage.classList.toggle("compact", L.compact);
    svg = el("svg", { viewBox: `0 0 ${L.W} ${L.H}`, role: "presentation", "aria-hidden": "true", focusable: "false" }, stage);
    const axisY = L.top + L.gap * ROWS.length - 10;
    for (const tv of [0, 0.2, 0.4, 0.6]) {
      el("line", { class: "hv-axis", x1: X(tv), x2: X(tv), y1: L.top - 18, y2: axisY }, svg);
      const tx = el("text", { class: "hv-tick", x: X(tv), y: axisY + 18, "text-anchor": tv === 0 ? "start" : tv === 0.6 ? "end" : "middle" }, svg);
      tx.textContent = Math.round(tv * 100) + "%";
    }
    const plot = el("g", {}, svg);
    rows = ROWS.map((r, i) => {
      const y = L.top + i * L.gap;
      const g = el("g", {}, plot);
      const lab = el("text", { class: "hv-label" + (r.you ? " you" : ""), x: 0, y: y + 4.5, "font-size": L.labelSize }, g);
      lab.textContent = L.compact && !r.you ? r.name.replace("Rival ", "Rival ") : r.name;
      const ticks = el("g", {}, g);
      const tickEls = Array.from({ length: RUNS }, () => el("rect", { class: "hv-sample" + (r.you ? " you" : ""), width: 2, height: 18, y: y - 9, rx: 1, opacity: 0 }, ticks));
      const bar = el("rect", { class: "hv-bar" + (r.you ? " you" : ""), x: L.x0, y: y - 7, height: 14, rx: 4, width: 0 }, g);
      const dotsG = el("g", {}, g);
      const dotEls = Array.from({ length: DOTS }, () => el("circle", { class: "hv-sample" + (r.you ? " you" : ""), r: 0, cy: y, opacity: 0 }, dotsG));
      const iv = el("line", { class: "hv-int" + (r.you ? " you" : ""), y1: y, y2: y, opacity: 0 }, g);
      const capL = el("line", { class: "hv-cap", y1: y - 7, y2: y + 7, opacity: 0 }, g);
      const capR = el("line", { class: "hv-cap", y1: y - 7, y2: y + 7, opacity: 0 }, g);
      const mean = el("circle", { class: "hv-mean" + (r.you ? " you" : ""), cy: y, r: 0 }, g);
      const val = el("text", { class: "hv-val", x: L.valX, y: y + 4.5, "font-size": L.compact ? 12 : 13 }, g);
      const chip = el("g", { class: "hv-chip " + (r.you ? "you" : r.v), opacity: 0 }, g);
      const label = r.you ? (L.compact ? "You" : "Your brand") : r.v === "good" ? (L.compact ? "Ahead" : "You’re ahead") : (L.compact ? "Can’t tell" : "Can’t tell yet");
      const cw = Math.round(label.length * (L.compact ? 6.6 : 6.9) + 20);
      el("rect", { x: L.chipR - cw, y: y - 11, width: cw, height: 22, rx: 11 }, chip);
      const ct = el("text", { x: L.chipR - cw / 2, y: y + 4, "text-anchor": "middle" }, chip);
      ct.textContent = label;
      return { r, y, tickEls, bar, dotEls, iv, capL, capR, mean, val, chip, plot };
    });
    rows.plot = plot;
  }

  function frame(t) {
    t = Math.max(0, t);
    const run = Math.min(Math.floor(t / RUN_MS), RUNS - 1);
    const fade = t > T.fade ? 1 - clamp((t - T.fade) / (T.end - T.fade), 0, 1) : 1;
    rows.plot.setAttribute("opacity", fade.toFixed(3));
    const settleU = clamp((t - T.settle) / 700, 0, 1);
    const ivU = easeOut((t - T.interval) / 900);
    rows.forEach((R, i) => {
      const d = data[i];
      // Phase A: bar moving with each rerun
      let cur;
      if (t < RUNS * RUN_MS) {
        const prev = run === 0 ? 0 : d.runs[run - 1];
        cur = prev + (d.runs[run] - prev) * easeOut((t - run * RUN_MS) / 460);
      } else cur = d.runs[RUNS - 1];
      const barW = Math.max(0, X(cur) - L.x0);
      R.bar.setAttribute("width", barW.toFixed(1));
      R.bar.setAttribute("opacity", (1 - settleU).toFixed(3));
      R.bar.setAttribute("height", (14 * (1 - 0.7 * settleU)).toFixed(1));
      R.bar.setAttribute("y", (R.y - 7 * (1 - 0.7 * settleU)).toFixed(1));
      R.tickEls.forEach((tk, j) => {
        const shown = j < run || (t >= RUNS * RUN_MS && j < RUNS - 1);
        tk.setAttribute("x", (X(d.runs[j]) - 1).toFixed(1));
        tk.setAttribute("opacity", shown ? (0.45 * (1 - settleU)).toFixed(3) : 0);
      });
      // Phase B: answers pool into a cloud
      R.dotEls.forEach((c, k) => {
        const dot = d.dots[k], u = clamp((t - dot.s) / 260, 0, 1);
        c.setAttribute("cx", X(dot.v).toFixed(1));
        c.setAttribute("cy", (R.y + dot.dy * easeOut(u)).toFixed(1));
        c.setAttribute("r", (2.6 * easeBack(u)).toFixed(2));
        c.setAttribute("opacity", (u * (0.55 - 0.25 * ivU)).toFixed(3));
      });
      // Phase C: interval and estimate
      const lo = clamp(R.r.p - HALF, 0, MAXV), hi = clamp(R.r.p + HALF, 0, MAXV);
      const m = X(R.r.p), a = m + (X(lo) - m) * ivU, b = m + (X(hi) - m) * ivU;
      R.iv.setAttribute("x1", a.toFixed(1)); R.iv.setAttribute("x2", b.toFixed(1));
      R.iv.setAttribute("opacity", ivU > 0 ? 1 : 0);
      R.capL.setAttribute("x1", a.toFixed(1)); R.capL.setAttribute("x2", a.toFixed(1));
      R.capR.setAttribute("x1", b.toFixed(1)); R.capR.setAttribute("x2", b.toFixed(1));
      const capO = clamp((ivU - 0.6) / 0.4, 0, 1).toFixed(3);
      R.capL.setAttribute("opacity", capO); R.capR.setAttribute("opacity", capO);
      R.mean.setAttribute("cx", m.toFixed(1));
      R.mean.setAttribute("r", (5.5 * easeBack((t - T.interval) / 420)).toFixed(2));
      // value readout: one number in phase A, a range in phase C
      const chipU = easeOut((t - T.chips - i * 140) / 320);
      let txt, op;
      if (t < T.interval - 250) { txt = Math.round(cur * 100) + "%"; op = 1 - settleU * 0.6; }
      else if (t < T.interval) { txt = Math.round(cur * 100) + "%"; op = 0.4 * (1 - (t - (T.interval - 250)) / 250); }
      else { txt = Math.round(lo * 100) + "–" + Math.round(hi * 100) + "%"; op = clamp((t - T.interval) / 300, 0, 1) * (L.compact ? 1 - chipU : 1); }
      if (R.val.textContent !== txt) R.val.textContent = txt;
      R.val.setAttribute("opacity", op.toFixed(3));
      R.val.setAttribute("fill-opacity", t >= T.interval ? 0.75 : 1);
      // Phase D: verdict chips
      R.chip.setAttribute("opacity", chipU.toFixed(3));
      R.chip.setAttribute("transform", `translate(${(8 * (1 - chipU)).toFixed(1)} 0)`);
    });
    if (modeEl) modeEl.setAttribute("data-mode", t < T.interval - 200 ? "a" : "b");
    let ci = 0;
    for (let k = 0; k < CAPTIONS.length; k++) if (t >= CAPTIONS[k][0]) ci = k;
    if (ci !== lastCap && stepEl) { stepEl.textContent = CAPTIONS[ci][1]; lastCap = ci; }
  }

  function tick(now) {
    raf = 0;
    if (paused || !visible) return;
    let t = Math.max(0, now - t0);
    if (t >= T.end) { t0 = now; t = 0; data = newData(); }
    frame(t);
    raf = requestAnimationFrame(tick);
  }
  function start() { if (!raf && !paused && visible && !document.hidden && !reduce.matches) raf = requestAnimationFrame(tick); }
  function stop() { if (raf) cancelAnimationFrame(raf); raf = 0; }

  function staticFrame() { stop(); frame(T.chips + 2000); }

  function init() {
    build();
    data = newData();
    if (reduce.matches) { pauseBtn && pauseBtn.classList.add("hidden"); staticFrame(); return; }
    pauseBtn && pauseBtn.classList.remove("hidden");
    held = false; paused = false;
    pauseBtn && (pauseBtn.textContent = "Pause", pauseBtn.setAttribute("aria-pressed", "false"));
    t0 = performance.now();
    frame(0);
    start();
  }

  // One clock: time spent paused, off-screen or in a hidden tab is skipped.
  let held = false;
  const canRun = () => !paused && visible && !document.hidden && !reduce.matches;
  function hold() { if (raf) { pausedAt = performance.now(); stop(); held = true; } }
  function resume() { if (held && canRun()) { t0 += performance.now() - pausedAt; held = false; start(); } }
  if (pauseBtn) pauseBtn.addEventListener("click", () => {
    paused = !paused;
    pauseBtn.setAttribute("aria-pressed", String(paused));
    pauseBtn.textContent = paused ? "Play" : "Pause";
    if (paused) hold(); else resume();
  });
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(es => { for (const e of es) { visible = e.isIntersecting; if (visible) resume(); else hold(); } }).observe(stage);
  }
  document.addEventListener("visibilitychange", () => { if (document.hidden) hold(); else resume(); });
  let rz = 0, lastCompact = null;
  window.addEventListener("resize", () => {
    clearTimeout(rz);
    rz = setTimeout(() => { const c = (stage.clientWidth || 560) < 470; if (c !== lastCompact) { lastCompact = c; stop(); init(); } }, 150);
  });
  reduce.addEventListener && reduce.addEventListener("change", () => { stop(); init(); });
  lastCompact = (stage.clientWidth || 560) < 470;
  init();
})();
