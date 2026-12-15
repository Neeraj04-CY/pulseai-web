/* Tracker export guides. Facts come only from /home/claude/work/exports/TRACKER_EXPORTS.md
   (vendors' public help pages, checked December 2026). Where a vendor does not publish its column names,
   the guide says so and the tool matches columns automatically. No logos: names only, as text.
   fit: "csv" = answer-level CSV download; "api" = answer-level data via the vendor API; "partial"; "any". */
window.PULSE_TRACKERS = [
  {
    id: "athena", name: "AthenaHQ", fit: "csv", fitLabel: "CSV download",
    steps: [
      "Open the Responses page.",
      "Click “Export as CSV” and choose “Export all”.",
      "Drop the file below and enter your brand name when asked.",
    ],
    note: "CSV export is available on paid AthenaHQ plans. The file has one row per response with Date, Model, Mentioned, Competitors Mentioned, Prompt and Response; we read your brand from the Mentioned column and rivals from Competitors Mentioned.",
    preset: "athena",
  },
  {
    id: "peec", name: "Peec AI", fit: "csv", fitLabel: "CSV download",
    steps: [
      "Open the Project tab.",
      "Export all chats as CSV.",
      "Drop the file below.",
    ],
    note: "Peec AI does not publish the column names of the chat export, so we match the columns automatically and ask only if something is unclear. On Pro plans and up, the API also returns each chat with its date and the brands mentioned.",
  },
  {
    id: "otterly", name: "Otterly.AI", fit: "csv", fitLabel: "CSV download",
    steps: [
      "Open a prompt, then its Responses.",
      "Click Export (above the Run Date column) and choose CSV.",
      "Repeat for each prompt, then drop all the files below together.",
    ],
    note: "Raw-response exports are available on all plans, one file per prompt; you can drop several files at once if they share the same columns. The columns are not published, so we match them automatically. Don’t use the Citations report: rebuilding answers from citations drops every answer that cited nothing.",
  },
  {
    id: "semrush", name: "Semrush AI Visibility Toolkit", fit: "partial", fitLabel: "Partial",
    steps: [
      "Prompt Tracking exports one row per prompt, with one column group per day and one AI platform per campaign.",
      "That layout has your own brand’s position only, no competitor flags and no answer text.",
    ],
    note: "The check needs one row per answer, so this export has to be reshaped before it can be read, and rival comparisons are not possible from it. The done-for-you audit is the faster route for now.",
  },
  {
    id: "profound", name: "Profound", fit: "api", fitLabel: "API route",
    steps: [
      "Answer-level rows come from the REST API (Enterprise plan): prompt answers with prompt, model, date, response and the brands mentioned.",
      "Save those rows as a CSV, one row per answer, and drop it below.",
    ],
    note: "The in-app export covers prompt and topic totals only, which is not enough for the check.",
  },
  {
    id: "scrunch", name: "Scrunch", fit: "api", fitLabel: "API route",
    steps: [
      "The Responses API (Enterprise, and some agency tiers) returns each answer with prompt, platform, date, whether your brand is present, competitors and the response text.",
      "Save those rows as a CSV, one row per answer, and drop it below.",
    ],
    note: "The layout of Scrunch’s in-app CSV export is not published; if yours has one row per answer, drop it in and we match the columns automatically.",
  },
  {
    id: "ahrefs", name: "Ahrefs Brand Radar", fit: "api", fitLabel: "API route",
    steps: [
      "API v3 AI responses (Lite plans and up) returns question, engine, response and the brands found, for one date per call. Pulls for custom prompts use no API units.",
      "Combine the dates into one CSV, one row per answer, and drop it below.",
    ],
    note: "A CSV export of AI responses is not documented in the app.",
  },
  {
    id: "other", name: "Another tracker or my own file", fit: "any", fitLabel: "Any answer-level CSV",
    steps: [
      "Export answers, not totals: one row per answer, or one row per answer and brand.",
      "Each row needs the prompt and the AI engine; a run or date column helps.",
      "Drop the file below.",
    ],
    note: "We match the columns automatically and ask only if something is unclear.",
  },
];
