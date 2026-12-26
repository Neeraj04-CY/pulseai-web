// What each plan includes. fallback: who does the free check while there is no key for the plan's engines; cloud.status() says what is on now.
// One source of truth for the site, the app and (mirrored, checked by a test) the database limits.
export const PLANS = {
  free: { id: "free", name: "Free", price: 0, brands: 1, questions: 5, ownKeyQuestions: 20, engines: ["openai", "anthropic"], fallback: ["gemini"], runs: 3, every: "month", gaps: 3, fixes: 1, prove: false, claims: false, report: false, weekly: false },
  managed: { id: "managed", name: "Managed", price: 249, firstMonth: 99, brands: 1, questions: 40, ownKeyQuestions: 200, engines: ["openai", "anthropic", "perplexity", "gemini"], runs: 3, every: "week", gaps: Infinity, fixes: Infinity, prove: true, claims: true, report: true, weekly: true },
};
export const SEATS = 3; // managed clients one founder can serve properly at a time
export const planOf = id => PLANS[id] || PLANS.free;
