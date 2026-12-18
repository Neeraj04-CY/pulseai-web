import{d as n}from"./chunk-RUTKZI52.js";var o={agency_pilot:["Book a free pilot audit","Your first Export Audit is free, in return for a 20-minute feedback call."],program_pilot:["Book a Program pilot","One brand, weekly runs, from $249 for the month. We reply within one working day."],brand_audit:["Order an Export Audit","$149 per client brand. We reply with where to send the export."],direct_audit:["Order a Direct Audit","$399. Tell us the brand and its rivals; we plan the prompt panel."],decision_grade:["Ask for a Decision-grade quote","From $899. A bigger panel sized by our planner, two periods, a review call."],contact:["Write to us","We reply from neeraj@pulseai.page."]},d=a=>String(a).replace(/[&<>"]/g,t=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"})[t]);function r(a){let[t,i]=o[a]||o.contact,e=document.createElement("dialog");return e.className="lead-dlg",e.setAttribute("aria-labelledby","ld-title"),e.innerHTML=`<div class="ld-in">
  <div class="ld-h"><div><h2 id="ld-title">${d(t)}</h2><p class="small muted" style="margin-top:8px">${d(i)}</p></div>
  <button class="ld-x" type="button" aria-label="Close" data-ld-close>\xD7</button></div>
  <form data-lead-form="${d(a)}" novalidate>
    <div class="ld-grid">
      <div class="field"><label for="ld-name">Name</label><input id="ld-name" name="name" type="text" autocomplete="name" required></div>
      <div class="field"><label for="ld-email">Work email</label><input id="ld-email" name="email" type="email" autocomplete="email" required></div>
      <div class="field wide"><label for="ld-co">Agency or brand</label><input id="ld-co" name="company" type="text" autocomplete="organization"></div>
      <div class="field wide"><label for="ld-msg">Anything we should know <span class="muted">(optional)</span></label><textarea id="ld-msg" name="message" placeholder="Brand, rivals, the tracker you use\u2026"></textarea></div>
    </div>
    <input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
    <div class="actions" style="margin-top:18px;align-items:center"><button class="btn btn-ink" type="submit">Send request</button>
      <p data-lead-status role="status" aria-live="polite"></p></div>
    <div data-lead-fallback hidden>
      <textarea data-fallback-text readonly aria-label="Message to copy"></textarea>
      <div class="actions"><button class="btn btn-line sm" type="button" data-fallback-copy>Copy message</button><a class="btn btn-line sm" data-fallback-mailto href="mailto:neeraj@pulseai.page">Open email draft</a></div>
    </div>
  </form></div>`,document.body.append(e),n(e.querySelector("form")),e.querySelector("[data-ld-close]").addEventListener("click",()=>e.close()),e.addEventListener("click",l=>{l.target===e&&e.close()}),e}function c(){let a={};document.querySelectorAll("[data-lead-open]").forEach(t=>t.addEventListener("click",i=>{if(typeof HTMLDialogElement>"u")return;i.preventDefault();let e=t.dataset.leadOpen,l=a[e]||(a[e]=r(e));l.showModal(),l.querySelector("input[name=name]").focus()}))}export{c as initLeadModals};
