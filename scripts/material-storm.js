/* A restrained, procedural electrical leader: field contours, branching
   discharges and a moving charge along the path. No assets, libraries, or
   high-frequency flashes. The canvas never paints over the hero copy. */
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

    // The main leader stays completely in the left gutter. Tributaries can
    // emerge into the space above and below the copy, never across its text.
    const gutter = clamp(text.left - area.left - 20, 12, w * .72);
    const top = clamp(text.top - area.top - 25, 0, h);
    const bottom = clamp(text.bottom - area.top + 26, 0, h);
    const x = f => gutter * f;
    const y = f => h * f;
    const stemPoints = [
      [x(.32), -12], [x(.48), y(.09)], [x(.31), y(.17)],
      [x(.69), y(.26)], [x(.55), y(.33)], [x(.75), y(.43)],
      [x(.39), y(.51)], [x(.60), y(.63)], [x(.29), y(.71)],
      [x(.49), y(.79)], [x(.23), y(.91)], [x(.40), h + 15]
    ];
    const stem = makePath(stemPoints);
    const branches = [
      makePath([stemPoints[3], [x(.43), y(.23)], [x(.24), y(.30)], [x(.15), y(.28)], [-10, y(.36)]]),
      makePath([stemPoints[5], [x(.88), y(.38)], [x(.96), y(.31)], [x(.98), y(.19)]]),
      makePath([stemPoints[6], [x(.14), y(.56)], [x(.17), y(.63)], [-8, y(.68)]]),
      makePath([stemPoints[9], [x(.79), y(.82)], [x(.85), y(.90)], [x(1), y(.93)]]),
      makePath([stemPoints[2], [x(.76), y(.12)], [x(.93), y(.075)], [Math.min(w * .61, gutter + 100), Math.min(top * .45, y(.055))]]),
      makePath([stemPoints[10], [x(.61), y(.94)], [x(.82), y(.90)], [Math.min(w * .58, gutter + 94), Math.max(bottom + 6, y(.94))]])
    ];
    const css = getComputedStyle(canvas);
    const color = name => css.getPropertyValue("--storm-" + name).trim();
    model = {w, h, areaHeight: area.height, gutter, top, bottom, stem, branches,
      field:color("field"), branch:color("branch"), core:color("core"),
      charge:color("charge"), halo:color("halo")};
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
    // Negative space around the copy and the metric row is hard-clipped.
    ctx.beginPath();
    ctx.rect(0, 0, m.gutter, m.h);
    if (m.top > 0) ctx.rect(0, 0, m.w * .67, m.top);
    if (m.bottom < m.h) ctx.rect(0, m.bottom, m.w * .61, m.h - m.bottom);
    ctx.clip();
    ctx.lineJoin = "round";
    ctx.lineCap = "round";

    // Pressure-map-like field contours follow the electrical leader.
    ctx.strokeStyle = m.field;
    ctx.lineWidth = .85;
    for (let n = 0; n < 8; n++) {
      const offset = (n - 3.5) * 24;
      ctx.globalAlpha = .22 + (3.5 - Math.abs(n - 3.5)) * .065;
      ctx.beginPath();
      for (let py = -15; py <= m.h + 15; py += 8) {
        const t = py / m.h;
        const px = m.gutter * (.50 + .15 * Math.sin(t * Math.PI * 2.3)) + offset
          + 12 * Math.sin(t * Math.PI * 5 + n * .13);
        if (py === -15) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }

    ctx.strokeStyle = m.branch;
    ctx.globalAlpha = .68;
    ctx.lineWidth = 1.2;
    m.branches.forEach(trace);
    ctx.globalAlpha = .9;
    ctx.strokeStyle = m.core;
    ctx.lineWidth = 1.55;
    trace(m.stem);
    // Subtle nodes evoke an instrument plot, even with motion disabled.
    ctx.fillStyle = m.core;
    ctx.globalAlpha = .72;
    for (const i of [2, 3, 5, 6, 9, 10]) {
      ctx.beginPath();
      ctx.arc(...m.stem.points[i], 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    const phase = still ? .39 : (time % 6800) / 6800;
    pulse(m.stem, phase, 2.6, .95, m);
    m.branches.forEach((branch, i) => {
      const local = (phase - [.17, .34, .43, .67, .13, .82][i]) * 3.6;
      if (local > 0 && local < 1) pulse(branch, local, 1.7, .68, m);
    });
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
