// The pulse line in a closing CTA block: <canvas data-cta-line>.
export function ctaLine() {
const cv = document.querySelector("[data-cta-line]");
if (!cv) return;
  {
  const ctx = cv.getContext("2d"), reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let w = 0, h = 0, dpr = Math.min(devicePixelRatio || 1, 2), t = 0, on = false;
  const size = () => { const r = cv.getBoundingClientRect(); w = r.width; h = r.height; cv.width = w * dpr; cv.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); };
  size(); addEventListener("resize", size);
  new IntersectionObserver(([e]) => { on = e.isIntersecting; }).observe(cv);
  const beat = x => 0.95 * Math.exp(-((x / 0.018) ** 2)) - 0.3 * Math.exp(-(((x - 0.04) / 0.025) ** 2)) - 0.16 * Math.exp(-(((x + 0.045) / 0.025) ** 2)) + 0.16 * Math.exp(-(((x - 0.17) / 0.06) ** 2));
  function draw() {
    ctx.clearRect(0, 0, w, h);
    const mid = h * 0.58, amp = h * 0.32;
    // noisy ghost traces
    for (let k = 0; k < 18; k++) {
      ctx.beginPath();
      for (let x = 0; x <= w; x += 6) {
        const u = x / w, y = mid - amp * 0.6 * Math.sin(u * 9 + k * 1.7 + t * 0.6) * Math.sin(u * 3.1 + k) * 0.5 + Math.sin(k * 12.9898 + u * 40) * 6;
        x ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
      ctx.strokeStyle = "rgba(244,240,232,0.05)"; ctx.lineWidth = 1; ctx.stroke();
    }
    // the signal
    ctx.beginPath();
    for (let x = 0; x <= w; x += 2) {
      const u = x / w, p = 0.5, v = ((u + t * 0.05) % p) - p / 2;
      const y = mid - amp * beat(v);
      x ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.strokeStyle = "#e2531f"; ctx.lineWidth = 2.2; ctx.shadowColor = "rgba(226,83,31,.6)"; ctx.shadowBlur = 12; ctx.stroke(); ctx.shadowBlur = 0;
  }
  const loop = () => { requestAnimationFrame(loop); if (!on) return; t += reduce ? 0 : 1 / 60; draw(); };
  draw(); loop();
}
}
