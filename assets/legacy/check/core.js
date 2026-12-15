/* PulseAI Reliability Check: CSV reading, export import (port of pulseai/importer.py) and the audit
   analysis (port of pulseai/audit.analyse), plus "your brand vs each rival" per engine.
   Runs entirely in the browser; nothing is sent anywhere. Requires stats.js (PulseStats). */
(function (root) {
  "use strict";
  const S = (typeof module !== "undefined" && module.exports) ? require("./stats.js") : root.PulseStats;

  // pandas' default NA strings: kept identical so the browser and Python read files the same way.
  const NA = new Set(["", "#N/A", "#N/A N/A", "#NA", "-1.#IND", "-1.#QNAN", "-NaN", "-nan", "1.#IND",
    "1.#QNAN", "<NA>", "N/A", "NA", "NULL", "NaN", "None", "n/a", "nan", "null"]);
  const TRUE = new Set(["1", "1.0", "true", "yes", "y", "x", "mentioned", "present", "visible"]);
  const FALSE = new Set(["0", "0.0", "false", "no", "n", "not mentioned", "absent", "not visible"]);
  const SPLIT = /\s*[;,|\n]\s*/;
  const GUESS = {
    prompt: ["prompt", "prompt_id", "query", "question", "keyword", "query_uid"],
    engine: ["engine", "model", "platform", "ai_platform", "llm", "ai_engine", "source"],
    brand: ["brand", "competitor", "company", "entity"],
    mentioned: ["mentioned", "is_mentioned", "visible", "visibility", "present", "l1"],
    run: ["run", "iteration", "date", "checked_at", "timestamp", "run_id"],
    category: ["category", "topic", "industry", "tag"],
    mentions: ["brands_mentioned", "mentions", "brands", "mentioned_brands", "competitors_mentioned"],
    response: ["response", "answer", "response_text", "answer_text", "output", "answer_status", "status"],
  };

  class ImportError extends Error {}

  function parseCSV(text) {
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    const rows = [];
    let row = [], f = "", q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; }
        else f += c;
      } else if (c === '"') q = true;
      else if (c === ",") { row.push(f); f = ""; }
      else if (c === "\n" || c === "\r") {
        if (c === "\r" && text[i + 1] === "\n") i++;
        row.push(f); f = "";
        if (!(row.length === 1 && row[0] === "")) rows.push(row);
        row = [];
      } else f += c;
    }
    if (f !== "" || row.length) { row.push(f); if (!(row.length === 1 && row[0] === "")) rows.push(row); }
    if (!rows.length) throw new ImportError("the file is empty");
    const header = rows[0];
    const data = rows.slice(1).map(r => {
      const o = {};
      header.forEach((h, j) => { const v = j < r.length ? r[j] : ""; o[h] = NA.has(v) ? null : v; });
      return o;
    });
    return { header, rows: data };
  }

  function suggest(header) {
    const low = {};
    header.forEach(c => { low[c.trim().toLowerCase().replace(/ /g, "_")] = c; });
    const out = {};
    for (const [k, names] of Object.entries(GUESS)) for (const n of names) if (n in low) { out[k] = low[n]; break; }
    return out;
  }

  const str = v => (v === null ? "nan" : String(v));
  function flag(v) {
    if (v === null) return NaN;
    const t = String(v).trim().toLowerCase();
    if (TRUE.has(t)) return 1;
    if (FALSE.has(t)) return 0;
    if (t === "") return NaN;
    throw new ImportError(`cannot read "${v}" as mentioned / not mentioned`);
  }
  function need(header, cols, required) {
    const miss = [...required].filter(k => !(k in cols)).sort();
    if (miss.length) throw new ImportError(`choose a column for: ${miss.join(", ")}`);
    const absent = Object.values(cols).filter(c => !header.includes(c));
    if (absent.length) throw new ImportError(`columns not in file: ${absent.join(", ")}`);
  }
  function counter() { const m = new Map(); return k => { const n = (m.get(k) || 0) + 1; m.set(k, n); return n; }; }
  const blankCell = v => v === null || String(v).trim() === "";
  function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }

  function brandsInList(table, column) {
    const seen = new Map();
    for (const r of table.rows) {
      const v = r[column];
      if (blankCell(v)) continue;
      for (const t of String(v).split(SPLIT)) {
        const k = t.trim();
        if (k && !seen.has(k.toLowerCase())) seen.set(k.toLowerCase(), k);
      }
    }
    return [...seen.values()].sort((a, b) => a.localeCompare(b));
  }

  function importRows(table, layout, cols, brands, match = "list", blank = null, ownBrand = null) {
    const has = k => k in cols;
    const notes = [];
    const hasOwn = has("own");
    if (hasOwn && layout !== "answers") throw new ImportError("a yes/no column for your own brand needs the one-row-per-answer layout");
    if (hasOwn && !(ownBrand && ownBrand.trim())) throw new ImportError("enter your brand name for the yes/no column");
    let out = [], nAnswers, nMissing;
    if (layout === "long") {
      need(table.header, cols, ["prompt", "engine", "brand", "mentioned"]);
      const num = counter();
      let blankRows = 0;
      const all = table.rows.map(r => {
        const o = { prompt_id: str(r[cols.prompt]).trim(), engine: str(r[cols.engine]).trim(),
          brand: str(r[cols.brand]).trim(), mentioned: flag(r[cols.mentioned]) };
        if (has("category")) o.category = r[cols.category];
        o.run = has("run") ? str(r[cols.run]) : String(num(`${o.prompt_id}\u0000${o.engine}\u0000${o.brand}`));
        return o;
      });
      const ans = new Set(all.map(o => `${o.prompt_id}\u0000${o.engine}\u0000${o.run}`));
      nAnswers = ans.size;
      const miss = new Set();
      for (const o of all) {
        if (Number.isNaN(o.mentioned)) { blankRows++; miss.add(`${o.prompt_id}\u0000${o.engine}\u0000${o.run}`); }
        else out.push(o);
      }
      nMissing = miss.size;
      if (blankRows) notes.push(`${blankRows} blank "mentioned" cells excluded as missing, not counted as "no"`);
      const seen = new Set();
      let dup = 0;
      for (const o of out) { const k = `${o.prompt_id}\u0000${o.run}\u0000${o.engine}\u0000${o.brand}`; if (seen.has(k)) dup++; seen.add(k); }
      if (dup) throw new ImportError(`${dup} rows repeat the same prompt, run, engine and brand; choose a run or date column`);
    } else if (layout === "answers") {
      need(table.header, cols, ["prompt", "engine"]);
      if (hasOwn) {
        ownBrand = ownBrand.trim();
        brands = (brands || []).filter(b => b.trim().toLowerCase() !== ownBrand.toLowerCase()).concat([ownBrand]);
      }
      if (!brands || !brands.length) throw new ImportError("list the brands to look for");
      const source = match === "list" ? "mentions" : "response";
      if (!has(source)) throw new ImportError(match === "list" ? "choose the column that lists the brands named"
        : "choose the column with the answer text");
      const num = counter();
      const a = table.rows.map(r => {
        const o = { prompt_id: str(r[cols.prompt]).trim(), engine: str(r[cols.engine]).trim() };
        if (has("category")) o.category = r[cols.category];
        o.run = has("run") ? str(r[cols.run]) : String(num(`${o.prompt_id}\u0000${o.engine}`));
        return o;
      });
      nAnswers = a.length;
      const text = table.rows.map(r => r[cols[source]]);
      let failed;
      if (match === "text") failed = text.map(blankCell);
      else if (has("response")) failed = table.rows.map(r => blankCell(r[cols.response]));
      else if (blank === "none" || blank === "missing") {
        failed = text.map(v => blank === "missing" && blankCell(v));
        notes.push(`blank brand lists treated as "${blank === "none" ? "named no brand" : "missing"}" (your choice)`);
      } else throw new ImportError("this file cannot tell a failed answer from one that named no brand: " +
        "choose an answer-text column, or say what a blank brand list means");
      nMissing = failed.filter(Boolean).length;
      const seen = new Set();
      let dup = 0, ownBlank = 0;
      const rivals = hasOwn ? brands.filter(b => b !== ownBrand) : brands;
      const ownFlag = hasOwn ? table.rows.map(r => flag(r[cols.own])) : null;
      a.forEach((o, i) => {
        if (failed[i]) return;
        const k = `${o.prompt_id}\u0000${o.engine}\u0000${o.run}`;
        if (seen.has(k)) dup++;
        seen.add(k);
        const t = blankCell(text[i]) ? "" : String(text[i]);
        let hit;
        if (match === "list") {
          const named = new Set(t.split(SPLIT).map(x => x.trim().toLowerCase()).filter(Boolean));
          hit = b => named.has(b.toLowerCase()) ? 1 : 0;
        } else hit = b => new RegExp("(?<![\\p{L}\\p{M}\\p{N}_])" + escapeRe(b) + "(?![\\p{L}\\p{M}\\p{N}_])", "iu").test(t) ? 1 : 0;
        for (const b of rivals) out.push({ ...o, brand: b, mentioned: hit(b) });
        if (hasOwn) {   // your own brand comes from its yes/no column; a blank flag is missing, never "no"
          if (Number.isNaN(ownFlag[i])) ownBlank++;
          else out.push({ ...o, brand: ownBrand, mentioned: ownFlag[i] });
        }
      });
      if (dup) throw new ImportError(`${dup} answers repeat the same prompt, engine and run`);
      if (ownBlank) notes.push(`${ownBlank} answers had a blank "${cols.own}" cell: ${ownBrand} excluded there as missing, not counted as "no"`);
    } else throw new ImportError("choose a layout");

    if (!out.length) throw new ImportError("no usable answers in this file");
    const cells = new Map();
    for (const o of out) {
      const k = `${o.prompt_id}\u0000${o.engine}`;
      if (!cells.has(k)) cells.set(k, new Set());
      cells.get(k).add(o.run);
    }
    const per = [...cells.values()].map(s => s.size);
    const runsMin = Math.min(...per), runsMax = Math.max(...per);
    if (runsMax === 1) notes.push("one answer per prompt and engine: run-to-run noise cannot be separated from " +
      "brand-by-prompt variation, so reliability shown is a lower bound");
    const report = { layout, rows_in: table.rows.length, answers: nAnswers, answers_missing: nMissing, rows_out: out.length,
      engines: [...new Set(out.map(o => o.engine))].sort(), brands: [...new Set(out.map(o => o.brand))].sort(),
      prompts: new Set(out.map(o => o.prompt_id)).size, runs_min: runsMin, runs_max: runsMax, notes };
    return { rows: out, report };
  }

  const VERDICT = { real_change: "real_difference", within_noise: "within_noise", not_enough_data: "not_enough_data" };
  const pySort = a => [...a].sort((x, y) => (x < y ? -1 : x > y ? 1 : 0));

  function analyse(rows, meaningful = 0.10, category = null, yourBrand = null) {
    if (category !== null) rows = rows.filter(r => r.category === category);
    if (!rows.length) throw new ImportError("no rows to analyse");
    const engines = pySort(new Set(rows.map(r => r.engine)));
    const brands = pySort(new Set(rows.map(r => r.brand)));
    const prompts = pySort(new Set(rows.map(r => r.prompt_id)));
    const runs = pySort(new Set(rows.map(r => r.run)));
    const bi = new Map(brands.map((b, i) => [b, i])), pi = new Map(prompts.map((p, i) => [p, i])),
      ri = new Map(runs.map((r, i) => [r, i]));
    const cubes = {};
    for (const e of engines) cubes[e] = brands.map(() => prompts.map(() => runs.map(() => NaN)));
    for (const r of rows) cubes[r.engine][bi.get(r.brand)][pi.get(r.prompt_id)][ri.get(r.run)] = r.mentioned;

    const shares = [];
    for (const e of engines) brands.forEach((b, i) => {
      const s = S.mentionShare(cubes[e][i]);
      shares.push({ engine: e, brand: b, share: s.p_hat, lo: s.lo, hi: s.hi, label: s.label,
        prompts: s.m_prompts, completion: s.completion });
    });
    const gaps = [];
    for (let x = 0; x < engines.length; x++) for (let y = x + 1; y < engines.length; y++) {
      const a = engines[x], b2 = engines[y];
      brands.forEach((b, i) => {
        const v = S.changeVerdict(cubes[a][i], cubes[b2][i], meaningful);
        gaps.push({ brand: b, engine_a: a, engine_b: b2, diff: v.d_hat, lo: v.lo, hi: v.hi,
          verdict: VERDICT[v.verdict], prompts_both: v.m_both });
      });
    }
    const reliability = [];
    for (const e of engines) {
      const g = S.gEstimate(cubes[e]);
      if (!g) { reliability.push({ engine: e, error: "needs at least 2 brands and 2 prompts" }); continue; }
      reliability.push({ engine: e, shares: S.gShares(g), erho2_now_1run: S.gReliability(g, g.n_prompts, 1),
        erho2_now: S.gReliability(g, g.n_prompts, runs.length), prompts: g.n_prompts, runs: runs.length,
        prompts_for_080: S.promptsNeeded(g, 0.80, 1) });
    }
    const pTyp = S.median(shares.map(s => s.share));
    const iccs = [];
    for (const e of engines) brands.forEach((_, i) => iccs.push(S.iccAnova(cubes[e][i])));
    const rhoTyp = S.median(iccs);
    const plan = [20, 30, 50, 100, 200].map(m => ({ prompts: m,
      half_width: S.planHalfwidths(Math.min(Math.max(pTyp, 0.05), 0.95), rhoTyp, m, 1).share }));

    let versus = null;
    if (yourBrand !== null && bi.has(yourBrand)) {
      versus = [];
      const you = bi.get(yourBrand);
      for (const e of engines) brands.forEach((b, i) => {
        if (i === you) return;
        const v = S.changeVerdict(cubes[e][i], cubes[e][you], meaningful);   // you minus rival, paired by prompt
        versus.push({ engine: e, rival: b, diff: v.d_hat, lo: v.lo, hi: v.hi, verdict: VERDICT[v.verdict],
          prompts_both: v.m_both });
      });
    }
    const resp = new Set(rows.map(r => `${r.prompt_id}\u0000${r.run}\u0000${r.engine}`)).size;
    return { meta: { category, engines, brands, prompts: prompts.length, runs: runs.length, responses: resp,
      planned_responses: prompts.length * runs.length * engines.length, meaningful,
      typical_share: pTyp, typical_icc: rhoTyp, your_brand: yourBrand },
      shares, gaps, reliability, plan, versus };
  }

  const api = { parseCSV, suggest, brandsInList, importRows, analyse, ImportError, GUESS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PulseCore = api;
})(typeof window !== "undefined" ? window : globalThis);
