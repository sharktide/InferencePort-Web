/* Homepage demo clip: loads and plays only while visible; never autoplays for
   visitors who prefer reduced motion. Without JS the native controls still work. */
(() => {
  const root = document.querySelector("[data-demo-video]");
  const video = root && root.querySelector("video");
  if (!video) return;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let userPaused = false;
  video.addEventListener("pause", () => { if (!video.ended && document.visibilityState === "visible" && inView) userPaused = true; });
  let inView = false;
  const play = () => { const p = video.play(); if (p && p.catch) p.catch(() => {}); };
  if (!("IntersectionObserver" in window)) return;
  new IntersectionObserver((entries) => {
    for (const entry of entries) {
      inView = entry.isIntersecting && entry.intersectionRatio >= 0.45;
      if (inView) { if (!reduceMotion.matches && !userPaused) play(); }
      else video.pause();
    }
  }, { threshold: [0, 0.45, 0.8] }).observe(video);
})();
