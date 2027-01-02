/** One subscription allowance. The API sends `limit: null` for an unlimited one. */
export interface Meter { used?: number; limit?: number | null; remaining?: number | null }

export function formatMeter(meter?: Meter): string {
  const used = meter?.used;
  if (!meter || typeof used !== "number" || !Number.isFinite(used)) return "No plan meter reported";
  if (meter.limit === null) return `${used} used (unlimited)`;
  if (typeof meter.limit !== "number" || !Number.isFinite(meter.limit)) return "No plan meter reported";
  return `${used} / ${meter.limit} (${meter.remaining ?? Math.max(0, meter.limit - used)} remaining)`;
}

/** How much of a limited allowance is used, 0 to 100; null when there is no bar to draw. */
export function meterPercent(meter?: Meter): number | null {
  return meter && typeof meter.used === "number" && typeof meter.limit === "number" && meter.limit > 0
    ? Math.max(0, Math.min(100, (meter.used / meter.limit) * 100)) : null;
}
