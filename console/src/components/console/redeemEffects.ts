/*
 * Browser-only celebration effects for the redeem page.
 * Confetti and fireworks draw on one fixed canvas; the fanfare uses a tiny
 * Web Audio synth. Both fail quietly when a browser blocks them.
 */

export interface ConfettiApi {
  celebrate: () => void;
  burst: (x: number, y: number, count?: number) => void;
  destroy: () => void;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  gravity: number;
  drag: number;
  rotation: number;
  spin: number;
  width: number;
  height: number;
  color: string;
  shape: "ribbon" | "strip" | "dot" | "spark";
  age: number;
  ttl: number;
  phase: number;
  flutter: number;
}

const PARTY_COLORS = ["#fcd704", "#ffe45c", "#4f7cff", "#8eabff", "#34d399", "#ff7eb6", "#f8f6f0"];
const SHAPES: Particle["shape"][] = ["ribbon", "strip", "ribbon", "dot", "ribbon", "strip"];

const rand = (min: number, max: number) => min + Math.random() * (max - min);
const pick = <T,>(items: readonly T[]): T => items[Math.floor(Math.random() * items.length)];

export function createConfetti(
  canvas: HTMLCanvasElement,
  options: { reducedMotion?: boolean } = {},
): ConfettiApi {
  const ctx = canvas.getContext("2d");
  const reduced = Boolean(options.reducedMotion);
  if (!ctx || reduced) {
    return {
      celebrate: () => {},
      burst: () => {},
      destroy: () => {},
    };
  }

  const g: CanvasRenderingContext2D = ctx;

  let width = 0;
  let height = 0;
  let dpr = 1;
  let particles: Particle[] = [];
  let frameId = 0;
  let lastTime = 0;
  let timers: number[] = [];
  let destroyed = false;

  function resize() {
    dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.max(1, Math.floor(width * dpr));
    canvas.height = Math.max(1, Math.floor(height * dpr));
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function add(particle: Particle) {
    if (particles.length >= 880) particles.shift();
    particles.push(particle);
  }

  function confettiPiece(x: number, y: number, vx: number, vy: number, options2: Partial<Particle> = {}) {
    const shape = options2.shape ?? pick(SHAPES);
    const base: Particle = {
      x,
      y,
      vx,
      vy,
      gravity: 0.12,
      drag: 0.988,
      rotation: rand(0, Math.PI * 2),
      spin: rand(-0.24, 0.24),
      width: rand(6, 13),
      height: rand(3.2, 6.5),
      color: pick(PARTY_COLORS),
      shape,
      age: 0,
      ttl: rand(110, 190),
      phase: rand(0, Math.PI * 2),
      flutter: rand(0.1, 0.22),
    };
    if (shape === "strip") {
      base.width = rand(3.5, 5.5);
      base.height = rand(13, 22);
      base.spin = rand(-0.14, 0.14);
    }
    add({ ...base, ...options2 });
  }

  function addSpark(x: number, y: number, vx: number, vy: number, scale = 1) {
    add({
      x,
      y,
      vx,
      vy,
      gravity: 0.055,
      drag: 0.958,
      rotation: 0,
      spin: 0,
      width: rand(2.4, 4.8) * scale,
      height: rand(2.4, 4.8) * scale,
      color: pick(PARTY_COLORS),
      shape: "spark",
      age: 0,
      ttl: rand(40, 88),
      phase: 0,
      flutter: 0,
    });
  }

  function fireworkBurst(x: number, y: number, power = 1) {
    const count = Math.round(34 * power);
    const baseColor = pick(PARTY_COLORS);
    for (let i = 0; i < count; i += 1) {
      const angle = (Math.PI * 2 * i) / count + rand(-0.06, 0.06);
      const speed = rand(3.4, 8.4) * power;
      if (i % 3 === 0) addSpark(x, y, Math.cos(angle) * speed, Math.sin(angle) * speed, power);
      else {
        confettiPiece(x, y, Math.cos(angle) * speed, Math.sin(angle) * speed, {
          gravity: 0.075,
          drag: 0.972,
          ttl: rand(54, 96),
          shape: i % 2 === 0 ? "dot" : "ribbon",
          color: i % 4 === 0 ? baseColor : pick(PARTY_COLORS),
          width: i % 2 === 0 ? rand(3, 5.5) : rand(6, 11),
          height: i % 2 === 0 ? rand(3, 5.5) : rand(4, 7),
          spin: rand(-0.3, 0.3),
        });
      }
    }
  }

  function rain(count: number) {
    for (let i = 0; i < count; i += 1) {
      const shape: Particle["shape"] = i % 5 === 0 ? "strip" : i % 7 === 0 ? "dot" : "ribbon";
      confettiPiece(rand(0, width), rand(-height * 0.45, -20), rand(-1.1, 1.1), rand(2.2, 4.8), {
        shape,
        gravity: 0.03,
        drag: 0.995,
        ttl: rand(230, 380),
        width: shape === "strip" ? rand(3.5, 5) : shape === "dot" ? rand(4, 7) : rand(7, 13),
        height: shape === "strip" ? rand(14, 24) : shape === "dot" ? rand(4, 7) : rand(3.5, 6.5),
        spin: shape === "strip" ? rand(-0.08, 0.08) : rand(-0.2, 0.2),
      });
    }
  }

  function cannon(x: number, y: number, angle: number, power: number) {
    const total = 82;
    for (let i = 0; i < total; i += 1) {
      const spread = rand(-0.24, 0.24) * (power > 22 ? 1.05 : 1);
      const direction = angle + spread;
      const speed = rand(0.55, 1) * power;
      const shape: Particle["shape"] = i % 6 === 0 ? "strip" : i % 5 === 0 ? "dot" : "ribbon";
      if (i % 9 === 0) {
        addSpark(x, y, Math.cos(direction) * speed, Math.sin(direction) * speed, 1.15);
      } else {
        confettiPiece(x, y, Math.cos(direction) * speed, Math.sin(direction) * speed, {
          shape,
          gravity: 0.24,
          drag: 0.991,
          ttl: rand(150, 250),
          color: i % 4 === 0 ? "#fcd704" : pick(PARTY_COLORS),
          width: shape === "strip" ? rand(4, 6) : shape === "dot" ? rand(5, 8) : rand(7, 13),
          height: shape === "strip" ? rand(16, 26) : shape === "dot" ? rand(5, 8) : rand(4, 7),
          spin: rand(-0.26, 0.26),
        });
      }
    }
  }

  function schedule(delay: number, task: () => void) {
    const id = window.setTimeout(() => {
      timers = timers.filter((timer) => timer !== id);
      if (!destroyed) task();
    }, delay);
    timers.push(id);
  }

  function draw(delta: number) {
    g.clearRect(0, 0, width, height);
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const p = particles[i];
      p.age += delta;
      if (p.age >= p.ttl || p.y > height + 90) {
        particles.splice(i, 1);
        continue;
      }
      const drag = Math.pow(p.drag, delta);
      p.vx *= drag;
      p.vy = p.vy * drag + p.gravity * delta;
      p.x += p.vx * delta;
      p.y += p.vy * delta;
      p.rotation += p.spin * delta;
      p.phase += p.flutter * delta;

      const fade = Math.min(1, (p.ttl - p.age) / 46);
      const alpha = Math.max(0, p.y < -20 ? Math.min(1, 1 - Math.abs(p.y) / 160) : fade);
      g.globalAlpha = alpha;
      g.fillStyle = p.color;

      if (p.shape === "spark") {
        g.save();
        g.globalCompositeOperation = "lighter";
        g.shadowBlur = 10;
        g.shadowColor = p.color;
        g.beginPath();
        g.arc(p.x, p.y, p.width * (0.5 + 0.5 * (p.age / p.ttl)), 0, Math.PI * 2);
        g.fill();
        g.restore();
      } else if (p.shape === "dot") {
        g.beginPath();
        g.arc(p.x, p.y, p.width / 2, 0, Math.PI * 2);
        g.fill();
      } else {
        const flip = p.shape === "ribbon" ? Math.cos(p.phase) : 0.55 + 0.45 * Math.cos(p.phase * 0.6);
        g.save();
        g.translate(p.x, p.y);
        g.rotate(p.rotation);
        if (p.shape === "ribbon") g.scale(1, Math.max(0.18, Math.abs(flip)));
        else g.scale(Math.max(0.3, Math.abs(flip)), 1);
        g.fillRect(-p.width / 2, -p.height / 2, p.width, p.height);
        g.restore();
      }
    }
    g.globalAlpha = 1;
  }

  function frame(now: number) {
    if (destroyed) return;
    if (!lastTime) lastTime = now;
    const delta = Math.min(2.6, Math.max(0.2, (now - lastTime) / 16.6667));
    lastTime = now;
    draw(delta);
    if (particles.length > 0) frameId = window.requestAnimationFrame(frame);
    else {
      frameId = 0;
      lastTime = 0;
      g.clearRect(0, 0, width, height);
    }
  }

  function kick() {
    if (destroyed || frameId) return;
    lastTime = 0;
    frameId = window.requestAnimationFrame(frame);
  }

  function celebrate() {
    if (destroyed) return;
    for (const id of timers) window.clearTimeout(id);
    timers = [];
    rain(Math.round(Math.min(64, Math.max(44, width / 20))));
    cannon(width * 0.045, height * 1.03, -Math.PI / 2 + 0.36, 25);
    cannon(width * 0.955, height * 1.03, -Math.PI / 2 - 0.36, 25);
    schedule(300, () => fireworkBurst(width * 0.24, height * 0.28, 1));
    schedule(700, () => fireworkBurst(width * 0.76, height * 0.24, 1));
    kick();
  }

  function burst(x: number, y: number, count = 30) {
    if (destroyed) return;
    fireworkBurst(x, y, Math.max(0.45, Math.min(1.5, count / 28)));
    kick();
  }

  resize();
  window.addEventListener("resize", resize, { passive: true });

  return {
    celebrate,
    burst,
    destroy() {
      destroyed = true;
      if (frameId) window.cancelAnimationFrame(frameId);
      frameId = 0;
      for (const id of timers) window.clearTimeout(id);
      timers = [];
      particles = [];
      window.removeEventListener("resize", resize);
      g.clearRect(0, 0, width, height);
    },
  };
}

/* --------------------------------------------------------------------------
 * Tiny synth fanfare (Web Audio). Short, quiet and created only after a tap.
 * -------------------------------------------------------------------------- */

export interface FanfareApi {
  setEnabled: (enabled: boolean) => void;
  riser: (seconds?: number) => void;
  reveal: () => void;
  copy: () => void;
  close: () => void;
}

type AudioContextCtor = new () => AudioContext;

function audioCtor(): AudioContextCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { AudioContext?: AudioContextCtor; webkitAudioContext?: AudioContextCtor };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

export function createFanfare(): FanfareApi {
  let ctx: AudioContext | null = null;
  let enabled = true;

  function context(): AudioContext | null {
    if (ctx) {
      if (ctx.state === "suspended") void ctx.resume().catch(() => {});
      return ctx;
    }
    const Ctor = audioCtor();
    if (!Ctor) return null;
    try {
      ctx = new Ctor();
      if (ctx.state === "suspended") void ctx.resume().catch(() => {});
      return ctx;
    } catch {
      ctx = null;
      return null;
    }
  }

  function tone(
    audio: AudioContext,
    frequency: number,
    start: number,
    duration: number,
    options: { type?: OscillatorType; gain?: number; endFrequency?: number; detune?: number } = {},
  ) {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    const t0 = audio.currentTime + start;
    const peak = options.gain ?? 0.06;
    osc.type = options.type ?? "triangle";
    if (options.detune) osc.detune.setValueAtTime(options.detune, t0);
    osc.frequency.setValueAtTime(frequency, t0);
    if (options.endFrequency) osc.frequency.exponentialRampToValueAtTime(options.endFrequency, t0 + duration);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(peak, t0 + Math.min(0.028, duration / 4));
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(gain);
    gain.connect(audio.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.06);
  }

  function filterSweep(audio: AudioContext, from: number, to: number, start: number, duration: number) {
    const osc = audio.createOscillator();
    const filter = audio.createBiquadFilter();
    const gain = audio.createGain();
    const t0 = audio.currentTime + start;
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(130, t0);
    osc.frequency.exponentialRampToValueAtTime(720, t0 + duration);
    filter.type = "lowpass";
    filter.Q.setValueAtTime(1.4, t0);
    filter.frequency.setValueAtTime(from, t0);
    filter.frequency.exponentialRampToValueAtTime(to, t0 + duration);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(0.026, t0 + 0.25);
    gain.gain.exponentialRampToValueAtTime(0.04, t0 + duration * 0.78);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(audio.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.06);
  }

  return {
    setEnabled(next) {
      enabled = next;
      const current = ctx;
      if (!current) return;
      try {
        if (!next) void current.suspend().catch(() => {});
        else if (current.state === "suspended") void current.resume().catch(() => {});
      } catch {
        /* Audio is optional. */
      }
    },
    riser(seconds = 1.9) {
      if (!enabled) return;
      const audio = context();
      if (!audio) return;
      try {
        const length = Math.max(0.18, Math.min(4, seconds));
        filterSweep(audio, 260, 3000, 0, length);
        tone(audio, 196, 0, length, { type: "triangle", gain: 0.025, endFrequency: 1175 });
        tone(audio, 293.66, 0, length, { type: "sine", gain: 0.018, endFrequency: 1760 });
      } catch {
        /* Audio is optional. */
      }
    },
    reveal() {
      if (!enabled) return;
      const audio = context();
      if (!audio) return;
      try {
        const master = audio.createGain();
        master.gain.setValueAtTime(0.9, audio.currentTime);
        master.connect(audio.destination);
        /* Bright rising arpeggio: C5, E5, G5, C6, E6, G6. */
        const arp: Array<[number, number, number, number]> = [
          [523.25, 0.0, 0.55, 0.062],
          [659.25, 0.085, 0.6, 0.062],
          [783.99, 0.17, 0.65, 0.064],
          [1046.5, 0.27, 0.95, 0.07],
          [1318.51, 0.43, 0.75, 0.052],
          [1567.98, 0.58, 0.7, 0.036],
        ];
        for (const [freq, start, duration, gain] of arp) {
          tone(audio, freq, start, duration, { type: "triangle", gain });
          tone(audio, freq * 2, start, duration * 0.8, { type: "sine", gain: gain * 0.32 });
          tone(audio, freq, start, duration * 0.9, { type: "triangle", gain: gain * 0.3, detune: 7 });
        }
        /* Warm chord underneath. */
        tone(audio, 261.63, 0, 1.55, { type: "triangle", gain: 0.034 });
        tone(audio, 392.0, 0, 1.55, { type: "triangle", gain: 0.028 });
        tone(audio, 523.25, 0, 1.55, { type: "sine", gain: 0.02 });
        /* Final sparkle. */
        tone(audio, 2093.0, 0.74, 0.45, { type: "sine", gain: 0.022 });
        tone(audio, 2637.02, 0.8, 0.5, { type: "sine", gain: 0.016 });
        window.setTimeout(() => master.disconnect(), 2400);
      } catch {
        /* Audio is optional. */
      }
    },
    copy() {
      if (!enabled) return;
      const audio = context();
      if (!audio) return;
      try {
        tone(audio, 1174.66, 0, 0.16, { type: "sine", gain: 0.036 });
        tone(audio, 1567.98, 0.065, 0.22, { type: "sine", gain: 0.03 });
      } catch {
        /* Audio is optional. */
      }
    },
    close() {
      const current = ctx;
      ctx = null;
      if (current) {
        try {
          void current.close().catch(() => {});
        } catch {
          /* Already closed. */
        }
      }
    },
  };
}
