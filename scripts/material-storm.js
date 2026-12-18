/* A precision-etched electrical field: four regular hexagonal cells on a
   common axis, mirrored conductive paths, and synchronized outward charges.
   No assets, libraries, random angles, or high-frequency flashes. */
(() => {
  const hero = document.querySelector(".material-home .lp-hero");
  if (!hero) return;
  const canvas = hero.querySelector(".material-storm");
  const control = hero.querySelector(".material-storm-control");
  const copy = hero.querySelector(".lp-hero-copy");
  const grid = hero.querySelector(".lp-hero-grid");
  const ctx = canvas?.getContext("2d");
  if (!ctx || !copy || !grid || !control) return;

  const desktop = window.matchMedia("(min-width: 1440px)");
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  let frame = 0, lastDraw = 0, elapsed = 0, previous = 0;
  let visible = true, paused = false, model = null;

  // Polyline lengths let a charge travel at a uniform speed around bends.
  function makePath(points) {
    let length = 0;
    const segments = points.slice(1).map((end, i) => {
      const start = points[i], size = Math.hypot(end[0] - start[0], end[1] - start[1]);
      const segment = {start, end, offset: length, size};
      length += size;
      return segment;
    });
    return {points, segments, length};
  }
  function trace(path) {
    ctx.beginPath();
    path.points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.stroke();
  }
  const clamp = (v, low, high) => Math.min(high, Math.max(low, v));

  function resize() {
    if (!desktop.matches) {
      model = null;
      canvas.width = canvas.height = 1;
      return;
    }
    const area = canvas.getBoundingClientRect();
    const text = copy.getBoundingClientRect();
    const masthead = grid.getBoundingClientRect();
    const w = area.width, h = Math.min(area.height, masthead.bottom - area.top);
    if (w < 1 || h < 1) { model = null; return; }
    const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(area.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Keep the complete motif in the available gutter. Do not crop the
    // geometry or push the animation under text at intermediate widths.
    const gutter = Math.min(text.left - area.left - 24, w);
    if (gutter < 64 || h < 250) { model = null; return; }

    // The radius, spacing and coordinates are derived from one regular
    // point-up hexagon. Both axes are mirrored exactly, including branches.
    const r = Math.min(60, (gutter - 28) / 2.4, (h - 96) / 9.4);
    const cx = gutter / 2, cy = h / 2;
    const dx = Math.sqrt(3) * r / 2;
    const gap = r * .35;
    const start = gap / 2;
    const extent = start + 4 * r + gap;
    const point = (x, y) => [cx + x, cy + y];
    const routes = [];
    const cells = [];
    const landmarks = [];
    for (const vertical of [-1, 1]) {
      for (const horizontal of [-1, 1]) {
        const points = [point(0, 0)];
        for (let i = 0; i < 2; i++) {
          const offset = start + i * (2 * r + gap);
          points.push(point(0, vertical * offset),
            point(horizontal * dx, vertical * (offset + .5 * r)),
            point(horizontal * dx, vertical * (offset + 1.5 * r)),
            point(0, vertical * (offset + 2 * r)));
        }
        routes.push(makePath(points));
      }
      for (let i = 0; i < 2; i++) {
        const offset = start + i * (2 * r + gap);
        cells.push({mid: cy + vertical * (offset + r)});
        landmarks.push(point(0, vertical * offset), point(0, vertical * (offset + 2 * r)));
      }
    }
    const css = getComputedStyle(canvas);
    const color = name => css.getPropertyValue("--storm-" + name).trim();
    model = {w, h, areaHeight:area.height, gutter, cx, cy, r, dx, extent, routes, cells, landmarks,
      field:color("field"), core:color("core"),
      charge:color("charge"), halo:color("halo")};
    // Center the optional pause control below the motif rather than at
    // an unrelated corner of the page.
    control.style.left = `${cx - 14}px`;
    control.style.top = `${cy + extent + 10}px`;
  }

  // Draw a tapered moving band along the polyline, rather than flickering
  // random bolts. A wide faint halo and a fine golden center read as charge.
  function pulse(path, progress, width, strength, m) {
    const head = progress * (path.length + 110);
    const tail = head - 110;
    for (const {start, end, offset, size} of path.segments) {
      if (!size || offset > head || offset + size < tail) continue;
      const lo = clamp((tail - offset) / size, 0, 1);
      const hi = clamp((head - offset) / size, 0, 1);
      const at = t => [start[0] + (end[0] - start[0]) * t, start[1] + (end[1] - start[1]) * t];
      const middle = offset + size * (lo + hi) / 2;
      const envelope = Math.sin(Math.PI * clamp((middle - tail) / 110, 0, 1));
      ctx.beginPath();
      ctx.moveTo(...at(lo));
      ctx.lineTo(...at(hi));
      ctx.globalAlpha = envelope * strength;
      ctx.strokeStyle = m.halo;
      ctx.lineWidth = width * 5;
      ctx.stroke();
      ctx.strokeStyle = m.charge;
      ctx.lineWidth = width;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function draw(time, still = false) {
    if (!model) return;
    const m = model;
    ctx.clearRect(0, 0, m.w, m.areaHeight);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, m.gutter, m.h);
    ctx.clip();
    ctx.lineJoin = "miter";
    ctx.lineCap = "round";

    // A thin, symmetrical instrument frame with calibrated horizontal ticks.
    // All elements use the same centerline and hexagonal pitch.
    const rail = m.dx + 12;
    const line = (a, b) => trace(makePath([a, b]));
    ctx.strokeStyle = m.field;
    ctx.globalAlpha = .5;
    ctx.lineWidth = .85;
    for (const sign of [-1, 1]) {
      const x = m.cx + sign * rail;
      line([x, m.cy - m.extent], [x, m.cy + m.extent]);
      for (const {mid} of m.cells) {
        line([x, mid], [x - sign * 6, mid]);
        line([x, mid - m.r / 2], [x - sign * 3, mid - m.r / 2]);
        line([x, mid + m.r / 2], [x - sign * 3, mid + m.r / 2]);
      }
      line([x, m.cy], [x - sign * 10, m.cy]);
    }
    for (const sign of [-1, 1]) {
      const y = m.cy + sign * m.extent;
      line([m.cx - rail, y], [m.cx - rail + 8, y]);
      line([m.cx + rail - 8, y], [m.cx + rail, y]);
    }

    // Four identical 60-degree circuits; charge travels equally in both
    // directions on both sides of the central axis.
    ctx.strokeStyle = m.core;
    ctx.globalAlpha = .86;
    ctx.lineWidth = 1.35;
    m.routes.forEach(trace);
    ctx.fillStyle = m.core;
    ctx.globalAlpha = .85;
    for (const [x, y] of m.landmarks) {
      ctx.beginPath();
      ctx.arc(x, y, 2, 0, Math.PI * 2);
      ctx.fill();
    }
    const center = m.r * .13;
    ctx.beginPath();
    ctx.moveTo(m.cx, m.cy - center);
    ctx.lineTo(m.cx + center, m.cy);
    ctx.lineTo(m.cx, m.cy + center);
    ctx.lineTo(m.cx - center, m.cy);
    ctx.closePath();
    ctx.fill();

    const phase = still ? .42 : (time % 5200) / 5200;
    m.routes.forEach(route => pulse(route, phase, 2.4, .95, m));
    ctx.restore();
  }

  function canAnimate() {
    return desktop.matches && !reduced.matches && visible && !paused && !document.hidden && !!model;
  }
  function tick(now) {
    frame = 0;
    if (!canAnimate()) { previous = 0; return; }
    if (previous) elapsed += Math.min(now - previous, 80);
    previous = now;
    if (now - lastDraw >= 32) { draw(elapsed); lastDraw = now; }
    frame = requestAnimationFrame(tick);
  }
  function sync() {
    control.hidden = !desktop.matches || reduced.matches || !model;
    control.setAttribute("aria-label", paused ? "Resume electrical field animation" : "Pause electrical field animation");
    control.firstElementChild.textContent = paused ? "▶" : "Ⅱ";
    if (canAnimate()) {
      if (!frame) { previous = 0; frame = requestAnimationFrame(tick); }
    } else if (frame) {
      cancelAnimationFrame(frame);
      frame = 0;
      previous = 0;
    }
  }
  function layout() {
    resize();
    draw(elapsed, reduced.matches);
    sync();
  }
  control.addEventListener("click", () => { paused = !paused; sync(); });
  desktop.addEventListener("change", layout);
  reduced.addEventListener("change", layout);
  window.addEventListener("resize", layout, {passive:true});
  document.addEventListener("visibilitychange", sync);
  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver(entries => {
      visible = entries[0].isIntersecting;
      sync();
    });
    observer.observe(grid);
  }
  if ("ResizeObserver" in window) {
    const observer = new ResizeObserver(layout);
    observer.observe(grid);
    observer.observe(copy);
  }
  if ("MutationObserver" in window) {
    new MutationObserver(layout).observe(document.documentElement, {attributes:true, attributeFilter:["data-theme"]});
  }
  layout();
})();
