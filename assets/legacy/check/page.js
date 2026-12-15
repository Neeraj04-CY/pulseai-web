/* /check/ page glue for the v2 site: "Run it on public data" buttons open the example path and run it.
   Everything else is in app.js / planner.js, unchanged in logic. No network calls. */
(function () {
  "use strict";
  document.querySelectorAll("[data-example-run]").forEach(b => b.addEventListener("click", () => {
    if (window.PulseApp) window.PulseApp.showExample();
  }));
})();
