import { useCallback, useEffect, useRef, type PointerEvent as ReactPointerEvent } from "react";

/* Pointer-reactive helpers: tilt and magnet effects that bail on touch and reduced-motion. */

export interface PointerFx<T extends HTMLElement = HTMLElement> {
  ref: (node: T | null) => void;
  onPointerMove: (event: ReactPointerEvent<HTMLElement>) => void;
  onPointerLeave: () => void;
}

function reducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function pointerHandlers<T extends HTMLElement>(apply: (px: number, py: number) => string): PointerFx<T> {
  const nodeRef = useRef<T | null>(null);
  const frame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  const onPointerMove = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      if (event.pointerType === "touch" || reducedMotion()) return;
      const el = nodeRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const px = (event.clientX - rect.left) / rect.width - 0.5;
      const py = (event.clientY - rect.top) / rect.height - 0.5;
      cancelAnimationFrame(frame.current);
      frame.current = requestAnimationFrame(() => {
        /* Entrance keyframes hold transform while filled, so the first tilt ends them. */
        if (!el.style.animation) el.style.animation = "none";
        el.style.transform = apply(px, py);
      });
    },
    [apply],
  );
  const onPointerLeave = useCallback(() => {
    cancelAnimationFrame(frame.current);
    if (nodeRef.current) nodeRef.current.style.transform = "";
  }, []);
  const ref = useCallback((node: T | null) => {
    nodeRef.current = node;
  }, []);
  return { ref, onPointerMove, onPointerLeave };
}

/** Tilt the element toward the pointer, up to maxDegrees on each axis. */
export function useTilt<T extends HTMLElement = HTMLDivElement>(maxDegrees = 2.2): PointerFx<T> {
  const apply = useCallback(
    (px: number, py: number) =>
      "perspective(1000px) rotateX(" + (-py * maxDegrees).toFixed(3) + "deg) rotateY(" + (px * maxDegrees).toFixed(3) + "deg)",
    [maxDegrees],
  );
  return pointerHandlers<T>(apply);
}

/**
 * Dock effect: children matching `selector` get a `--ps` strength (0..1) by pointer
 * proximity, so CSS can scale them like a macOS dock. Attaches through a callback ref,
 * so it works for elements that mount later than the component holding the hook.
 */
export function useProximity<T extends HTMLElement = HTMLDivElement>(selector: string, radius = 90) {
  const cleanupRef = useRef<(() => void) | null>(null);
  useEffect(() => () => {
    if (cleanupRef.current) cleanupRef.current();
  }, []);
  return useCallback(
    (root: T | null) => {
      if (cleanupRef.current) {
        cleanupRef.current();
        cleanupRef.current = null;
      }
      if (!root || reducedMotion()) return;
      let items: { el: HTMLElement; x: number; y: number }[] = [];
      let frame = 0;
      let active = false;
      const measure = () => {
        items = Array.from(root.querySelectorAll<HTMLElement>(selector)).map((el) => {
          const rect = el.getBoundingClientRect();
          return { el, x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
        });
      };
      const clear = () => {
        for (const item of items) item.el.style.setProperty("--ps", "0");
      };
      const onEnter = () => {
        active = true;
        measure();
      };
      const onMove = (event: PointerEvent) => {
        if (!active || event.pointerType === "touch" || frame) return;
        frame = requestAnimationFrame(() => {
          frame = 0;
          for (const item of items) {
            const dist = Math.hypot(event.clientX - item.x, event.clientY - item.y);
            const strength = dist >= radius ? 0 : Math.pow(1 - dist / radius, 1.4);
            item.el.style.setProperty("--ps", strength.toFixed(3));
          }
        });
      };
      const onLeave = () => {
        active = false;
        if (frame) cancelAnimationFrame(frame);
        frame = 0;
        clear();
      };
      const onScroll = () => {
        if (active) measure();
      };
      root.addEventListener("pointerenter", onEnter);
      root.addEventListener("pointermove", onMove);
      root.addEventListener("pointerleave", onLeave);
      window.addEventListener("scroll", onScroll, { passive: true });
      cleanupRef.current = () => {
        root.removeEventListener("pointerenter", onEnter);
        root.removeEventListener("pointermove", onMove);
        root.removeEventListener("pointerleave", onLeave);
        window.removeEventListener("scroll", onScroll);
        if (frame) cancelAnimationFrame(frame);
        clear();
      };
    },
    [selector, radius],
  );
}
