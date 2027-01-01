/* Reading video job answers. The API reports pending, processing, completed or failed, with progress from 0 to 1;
   the OpenAI names (queued, in_progress) and percentages are accepted too. */

export type VideoPhase = "queued" | "in_progress" | "completed" | "failed";

export function videoPhase(status: unknown): VideoPhase {
  switch (String(status ?? "").toLowerCase()) {
    case "completed": return "completed";
    case "failed":
    case "cancelled":
    case "expired": return "failed";
    case "processing":
    case "in_progress": return "in_progress";
    default: return "queued";
  }
}

/** Percent done, or undefined when the service has nothing to report: 0 would show as a bar that never moves. */
export function videoPercent(progress: unknown): number | undefined {
  if (typeof progress !== "number" || !Number.isFinite(progress) || progress <= 0) return undefined;
  return Math.min(100, progress <= 1 ? progress * 100 : progress);
}
