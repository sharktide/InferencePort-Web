"use client";

import { useEffect } from "react";
import { tierDescription, tierTone } from "@/lib/serviceTiers";

type ToneColors = [ink: string, background: string, border: string];

// Keep in sync with scripts/marketplace-providers.js.
const TONES: Record<string, { light: ToneColors; dark: ToneColors }> = {
  standard: {
    light: ["#047857", "rgba(16, 185, 129, 0.12)", "rgba(16, 185, 129, 0.28)"],
    dark: ["#34d399", "rgba(16, 185, 129, 0.14)", "rgba(52, 211, 153, 0.30)"],
  },
  spot: {
    light: ["#b45309", "rgba(245, 158, 11, 0.14)", "rgba(217, 119, 6, 0.30)"],
    dark: ["#fbbf24", "rgba(245, 158, 11, 0.16)", "rgba(251, 191, 36, 0.34)"],
  },
  flex: {
    light: ["#1d4ed8", "rgba(59, 130, 246, 0.12)", "rgba(59, 130, 246, 0.30)"],
    dark: ["#60a5fa", "rgba(59, 130, 246, 0.16)", "rgba(96, 165, 250, 0.34)"],
  },
  fast: {
    light: ["#0e7490", "rgba(6, 182, 212, 0.12)", "rgba(8, 145, 178, 0.30)"],
    dark: ["#22d3ee", "rgba(6, 182, 212, 0.16)", "rgba(34, 211, 238, 0.34)"],
  },
  ultrafast: {
    light: ["#a21caf", "rgba(217, 70, 239, 0.12)", "rgba(192, 38, 211, 0.30)"],
    dark: ["#e879f9", "rgba(217, 70, 239, 0.16)", "rgba(232, 121, 249, 0.34)"],
  },
  priority: {
    light: ["#6d28d9", "rgba(139, 92, 246, 0.12)", "rgba(124, 58, 237, 0.30)"],
    dark: ["#a78bfa", "rgba(139, 92, 246, 0.16)", "rgba(167, 139, 250, 0.34)"],
  },
  prime: {
    light: ["#be123c", "rgba(244, 63, 94, 0.12)", "rgba(225, 29, 72, 0.30)"],
    dark: ["#fb7185", "rgba(244, 63, 94, 0.16)", "rgba(251, 113, 133, 0.34)"],
  },
  other: {
    light: ["#475569", "rgba(100, 116, 139, 0.12)", "rgba(100, 116, 139, 0.28)"],
    dark: ["#94a3b8", "rgba(100, 116, 139, 0.18)", "rgba(148, 163, 184, 0.32)"],
  },
};

function applyTone(element: HTMLElement, tier: string, dark: boolean) {
  const palette = TONES[tierTone(tier)] ?? TONES.other;
  const [color, background, border] = palette[dark ? "dark" : "light"];
  element.style.color = color;
  element.style.backgroundColor = background;
  element.style.borderColor = border;
  element.style.cursor = "help";
  element.title = tierDescription(tier);
}

/** Colors each service tier pill and adds its hover description. */
export default function ServiceTierStyling() {
  useEffect(() => {
    let scheduled = false;
    const decorate = () => {
      const dark = document.documentElement.getAttribute("data-theme") === "dark";
      document.querySelectorAll<HTMLElement>('[aria-label="Service tiers"] > span').forEach((badge) => {
        applyTone(badge, (badge.textContent || "").trim().toLowerCase(), dark);
      });
      document.querySelectorAll<HTMLElement>('[aria-label="Service tier"] > button').forEach((button) => {
        applyTone(button, (button.textContent || "").trim().toLowerCase(), dark);
      });
    };
    const schedule = () => {
      if (scheduled) return;
      scheduled = true;
      window.requestAnimationFrame(() => {
        scheduled = false;
        decorate();
      });
    };
    decorate();
    const bodyObserver = new MutationObserver(schedule);
    bodyObserver.observe(document.body, { childList: true, characterData: true, subtree: true });
    const themeObserver = new MutationObserver(schedule);
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => {
      bodyObserver.disconnect();
      themeObserver.disconnect();
    };
  }, []);
  return null;
}
