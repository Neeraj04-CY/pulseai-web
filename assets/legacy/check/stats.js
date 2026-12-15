/* PulseAI statistics core for the browser: a line-by-line port of pulseai/stats.py (spec v0.2)
   and pulseai/gstudy.py. Parity with the Python is checked by web/reliability-check/parity_test.js.
   Arrays: y is m x r (prompts x runs) of 0/1 with NaN for failed runs; cubes are B x P x R. */
(function (root) {
  "use strict";
  const Z975 = 1.959963984540054;
  const Z80 = 0.8416212335729143;
  const MIN_PROMPTS = 20, MIN_COMPLETION = 0.80, LOW_RATE = 0.10;

  // ---- numerics -------------------------------------------------------------
  const LANCZOS = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  function lgamma(x) {
    if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgamma(1 - x);
    x -= 1;
    let a = LANCZOS[0];
    const t = x + 7.5;
    for (let i = 1; i < 9; i++) a += LANCZOS[i] / (x + i);
    return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
  }
  function betacf(a, b, x) {
    const FPMIN = 1e-300, EPS = 1e-16;
    const qab = a + b, qap = a + 1, qam = a - 1;
    let c = 1, d = 1 - qab * x / qap;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    d = 1 / d;
    let h = d;
    for (let m = 1; m <= 1000; m++) {
      const m2 = 2 * m;
      let aa = m * (b - m) * x / ((qam + m2) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
      c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
      d = 1 / d; h *= d * c;
      aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
      d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
      c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
      d = 1 / d;
      const del = d * c;
      h *= del;
      if (Math.abs(del - 1) < EPS) break;
    }
    return h;
  }
  function ibeta(a, b, x) {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    const bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
    return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b;
  }
  function tcdf(t, df) {
    const x = df / (df + t * t);
    const tail = 0.5 * ibeta(df / 2, 0.5, x);
    return t >= 0 ? 1 - tail : tail;
  }
  function tppf(p, df) {           // p in (0.5, 1): bisection to machine precision
    let lo = 0, hi = 1;
    while (tcdf(hi, df) < p) hi *= 2;
    for (let i = 0; i < 200; i++) {
      const mid = (lo + hi) / 2;
      if (tcdf(mid, df) < p) lo = mid; else hi = mid;
      if (hi - lo < 1e-14 * Math.max(1, hi)) break;
    }
    return (lo + hi) / 2;
  }
  const isNum = v => !Number.isNaN(v);
  const sum = a => a.reduce((s, v) => s + v, 0);
  const mean = a => sum(a) / a.length;
  function varDdof1(a) {
    const m = mean(a);
    return sum(a.map(v => (v - m) * (v - m))) / (a.length - 1);
  }
  function median(a) {
    const s = [...a].sort((x, y) => x - y), n = s.length;
    return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
  }
  const clip = (v, lo, hi) => Math.min(Math.max(v, lo), hi);

  // ---- stats.py -------------------------------------------------------------
  function promptMeans(y) {
    const out = [];
    for (const row of y) {
      const done = row.filter(isNum);
      if (done.length) out.push(sum(done) / done.length);
    }
    return out;
  }
  function completionRate(y) {
    let n = 0, ok = 0;
    for (const row of y) for (const v of row) { n++; if (isNum(v)) ok++; }
    return n ? ok / n : NaN;
  }
  function iccAnova(y) {
    const rows = y.filter(r => r.every(isNum));
    const m = rows.length, r = m ? rows[0].length : 0;
    if (m < 2 || r < 2) return 0;
    const grand = mean(rows.flat());
    const rowm = rows.map(mean);
    const msb = r * sum(rowm.map(v => (v - grand) ** 2)) / (m - 1);
    let ssw = 0;
    rows.forEach((row, i) => row.forEach(v => { ssw += (v - rowm[i]) ** 2; }));
    const msw = ssw / (m * (r - 1));
    const denom = msb + (r - 1) * msw;
    if (denom <= 0) return 0;
    return clip((msb - msw) / denom, 0, 1);
  }
  function wilson(p, n, z = Z975) {
    if (!(n > 0)) return [0, 1];
    const denom = 1 + z * z / n;
    const centre = (p + z * z / (2 * n)) / denom;
    const half = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / denom;
    return [Math.max(0, centre - half), Math.min(1, centre + half)];
  }
  function wilsonClusterRobust(y, z = Z975) {
    const ybar = promptMeans(y);
    const m = ybar.length, r = y.length ? y[0].length : 0;
    const p = m ? mean(ybar) : NaN;
    const v = m > 1 ? varDdof1(ybar) / m : 0;
    let nEff = (v > 0 && p > 0 && p < 1) ? p * (1 - p) / v : m;
    nEff = clip(nEff, m, m * r);
    const [lo, hi] = wilson(p, nEff, z);
    return [lo, hi, nEff];
  }
  function tInterval(d) {
    const m = d.length;
    if (m < 2) return [NaN, NaN];
    const se = Math.sqrt(varDdof1(d)) / Math.sqrt(m);
    const t = tppf(0.975, m - 1);
    const mu = mean(d);
    return [mu - t * se, mu + t * se];
  }
  function mentionShare(y) {
    const ybar = promptMeans(y);
    const m = ybar.length;
    const p = m ? mean(ybar) : NaN;
    const [lo, hi, nEff] = wilsonClusterRobust(y);
    const label = (m < MIN_PROMPTS || p < LOW_RATE || p > 1 - LOW_RATE) ? "directional" : "reliable";
    return { p_hat: p, lo, hi, n_eff: nEff, label, m_prompts: m, completion: completionRate(y), icc: iccAnova(y) };
  }
  function pairedDifferences(a, b) {
    const d = [];
    for (let i = 0; i < a.length; i++) {
      const x = a[i].filter(isNum), w = b[i].filter(isNum);
      if (x.length && w.length) d.push(sum(w) / w.length - sum(x) / x.length);
    }
    return d;
  }
  function changeVerdict(prev, curr, meaningful) {
    const d = pairedDifferences(prev, curr);
    const m = d.length;
    const comp = Math.min(completionRate(prev), completionRate(curr));
    if (m < 2) return { d_hat: NaN, lo: NaN, hi: NaN, m_both: m, verdict: "not_enough_data", rules_out_beyond: NaN };
    const [lo, hi] = tInterval(d);
    const dHat = mean(d);
    const bound = Math.max(Math.abs(lo), Math.abs(hi));
    let v;
    if (m < MIN_PROMPTS || comp < MIN_COMPLETION) v = "not_enough_data";
    else if (lo > 0 || hi < 0) v = "real_change";
    else if (bound <= meaningful) v = "within_noise";
    else v = "not_enough_data";
    return { d_hat: dHat, lo, hi, m_both: m, verdict: v, rules_out_beyond: bound };
  }
  function planHalfwidths(p, rho, m, r) {
    const deff = 1 + (r - 1) * rho;
    return {
      share: Z975 * Math.sqrt(p * (1 - p) * deff / (m * r)),
      change: tppf(0.975, m - 1) * Math.sqrt(2 * p * (1 - p) * (1 - rho) / r) / Math.sqrt(m),
    };
  }

  // ---- gstudy.py ------------------------------------------------------------
  function gEstimate(cube) {
    const B0 = cube.length, P0 = cube[0].length;
    const n = cube.map(b => b.map(cell => cell.filter(isNum).length));
    const keep = [];
    for (let p = 0; p < P0; p++) if (n.every(row => row[p] > 0)) keep.push(p);
    const B = B0, P = keep.length;
    if (B < 2 || P < 2) return null;
    const cell = [], nk = [];
    for (let b = 0; b < B; b++) {
      cell.push(keep.map(p => { const v = cube[b][p].filter(isNum); return sum(v) / v.length; }));
      nk.push(keep.map(p => n[b][p]));
    }
    const grand = mean(cell.flat());
    const row = cell.map(mean);
    const col = keep.map((_, j) => mean(cell.map(r => r[j])));
    const msB = P * sum(row.map(v => (v - grand) ** 2)) / (B - 1);
    const msP = B * sum(col.map(v => (v - grand) ** 2)) / (P - 1);
    let ssr = 0;
    for (let b = 0; b < B; b++) for (let j = 0; j < P; j++) ssr += (cell[b][j] - row[b] - col[j] + grand) ** 2;
    const msRes = ssr / ((B - 1) * (P - 1));
    let sse = 0, dfE = 0;
    for (let b = 0; b < B; b++) keep.forEach((p, j) => {
      for (const v of cube[b][p]) if (isNum(v)) sse += (v - cell[b][j]) ** 2;
      dfE += nk[b][j] - 1;
    });
    const s2e = dfE > 0 ? sse / dfE : 0;
    const nBar = mean(nk.flat());
    const s2bp = Math.max(msRes - s2e / nBar, 0);
    const s2b = Math.max((msB - msRes) / P, 0);
    const s2p = Math.max((msP - msRes) / B, 0);
    return { s2_brand: s2b, s2_prompt: s2p, s2_brand_prompt: s2bp, s2_run: s2e, n_brands: B, n_prompts: P, n_bar_runs: nBar };
  }
  function gShares(g) {
    const t = g.s2_brand + g.s2_prompt + g.s2_brand_prompt + g.s2_run;
    if (t <= 0) return { brand: 0, prompt: 0, brand_x_prompt: 0, run: 0 };
    return { brand: g.s2_brand / t, prompt: g.s2_prompt / t, brand_x_prompt: g.s2_brand_prompt / t, run: g.s2_run / t };
  }
  function gReliability(g, nPrompts, nRuns = 1) {
    if (g.s2_brand <= 0) return 0;
    return g.s2_brand / (g.s2_brand + g.s2_brand_prompt / nPrompts + g.s2_run / (nPrompts * nRuns));
  }
  function promptsNeeded(g, target = 0.80, nRuns = 1) {
    if (!(target > 0 && target < 1) || g.s2_brand <= 0) return null;
    const k = target / (1 - target);
    const x = k * (g.s2_brand_prompt + g.s2_run / nRuns) / g.s2_brand;
    return Math.max(1, Math.ceil(x - 1e-9));
  }

  const api = { Z975, Z80, MIN_PROMPTS, MIN_COMPLETION, LOW_RATE, tcdf, tppf, median,
    promptMeans, completionRate, iccAnova, wilson, wilsonClusterRobust, tInterval, mentionShare,
    pairedDifferences, changeVerdict, planHalfwidths, gEstimate, gShares, gReliability, promptsNeeded };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PulseStats = api;
})(typeof window !== "undefined" ? window : globalThis);
