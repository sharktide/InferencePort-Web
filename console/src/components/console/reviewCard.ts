/* Share card drawing for the 2026 recap (canvas, 1200 × 1440). Editorial paper style, matching the recap page. */
import {
  compactNumber,
  formatCreditTotal,
  formatHour,
  formatMonthLong,
  hasMixedUsageEvents,
  percentLabel,
  plural,
  usageEventNoun,
  type YearInReview,
} from "../../lib/yearInReview";

const SANS = '"DM Sans", "Segoe UI", system-ui, sans-serif';
const MONO = '"JetBrains Mono", ui-monospace, monospace';
const PAPER = "#f8f6f0";
const INK = "#111827";
const BODY = "#4b5563";
const MUTED = "#6b7280";
const HAIR = "#dedcd3";
const GOLD = "#fcd704";
const WARN = "#92400e";

function fillRoundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, color: string) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

function hairline(ctx: CanvasRenderingContext2D, y: number, x1: number, x2: number) {
  ctx.save();
  ctx.strokeStyle = HAIR;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x1, y + 1);
  ctx.lineTo(x2, y + 1);
  ctx.stroke();
  ctx.restore();
}

function hairlineVertical(ctx: CanvasRenderingContext2D, x: number, y1: number, y2: number) {
  ctx.save();
  ctx.strokeStyle = HAIR;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x + 1, y1);
  ctx.lineTo(x + 1, y2);
  ctx.stroke();
  ctx.restore();
}

function fitText(ctx: CanvasRenderingContext2D, text: string, weight: number, startSize: number, minSize: number, family: string, maxWidth: number): number {
  let size = startSize;
  while (size > minSize) {
    ctx.font = weight + " " + size + "px " + family;
    if (ctx.measureText(text).width <= maxWidth) break;
    size -= 2;
  }
  return size;
}

function ellipsizeText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let low = 1;
  let high = text.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (ctx.measureText(text.slice(0, mid) + "…").width <= maxWidth) low = mid;
    else high = mid - 1;
  }
  return text.slice(0, low) + "…";
}

function drawBolt(ctx: CanvasRenderingContext2D, x: number, y: number, height: number) {
  const scale = height / 565;
  ctx.save();
  ctx.translate(x - 170 * scale, y - 30 * scale);
  ctx.scale(scale, scale);
  ctx.fillStyle = GOLD;
  if (typeof Path2D !== "undefined") {
    ctx.fill(new Path2D("M320 45h145L352 233h121L183 580l105-252H183z"));
  } else {
    ctx.beginPath();
    ctx.moveTo(320, 45); ctx.lineTo(465, 45); ctx.lineTo(352, 233); ctx.lineTo(473, 233);
    ctx.lineTo(183, 580); ctx.lineTo(288, 328); ctx.lineTo(183, 328); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

export interface ReviewCardOptions {
  truncated?: boolean;
  records?: number;
  savedRows?: number;
}

export function drawReviewCard(canvas: HTMLCanvasElement, data: YearInReview, options: ReviewCardOptions = {}) {
  const persona = data.persona;
  if (!persona) return;
  const W = 1200;
  const H = 1440;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is unavailable.");

  const L = 80;
  const R = 1120;
  const maxWidth = R - L;

  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = GOLD;
  ctx.fillRect(0, 0, W, 12);
  ctx.fillRect(0, H - 12, W, 12);

  /* Header */
  fillRoundRect(ctx, L, 58, 52, 52, 12, INK);
  drawBolt(ctx, 97, 68, 32);
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.fillStyle = INK;
  ctx.font = "600 36px " + SANS;
  ctx.fillText("InferencePort", 148, 94);
  ctx.fillStyle = MUTED;
  ctx.font = "500 20px " + MONO;
  ctx.textAlign = "right";
  ctx.fillText(data.year + " · YEAR IN REVIEW", R, 93);
  ctx.textAlign = "left";
  hairline(ctx, 138, L, R);

  /* 2026 type */
  ctx.fillStyle = MUTED;
  ctx.font = "500 20px " + MONO;
  ctx.fillText("YOUR " + data.year + " TYPE", L, 208);
  const titleSize = fitText(ctx, persona.title, 600, 140, 68, SANS, maxWidth - 28);
  ctx.font = "600 " + titleSize + "px " + SANS;
  const title = ellipsizeText(ctx, persona.title, maxWidth - 28);
  const titleWidth = ctx.measureText(title).width;
  fillRoundRect(ctx, L - 10, 356 - titleSize * 0.76, titleWidth + 20, titleSize * 0.86, 16, GOLD);
  ctx.fillStyle = INK;
  ctx.font = "600 " + titleSize + "px " + SANS;
  ctx.fillText(title, L, 356);
  ctx.fillStyle = BODY;
  ctx.font = "500 30px " + SANS;
  ctx.fillText(ellipsizeText(ctx, persona.kicker, maxWidth), L, 428);
  hairline(ctx, 476, L, R);

  /* Six headline stats */
  const mixed = hasMixedUsageEvents(data.totals);
  const eventNounPlural = plural(2, usageEventNoun(data.totals));
  const streak = data.longestStreak ? data.longestStreak.days + " " + plural(data.longestStreak.days, "day") : "—";
  const cells: [string, string][] = [
    [mixed ? "USAGE EVENTS" : "REQUESTS", compactNumber(data.totals.requests)],
    ["CREDITS SPENT", formatCreditTotal(data.totals.credits)],
    ["ACTIVE DAYS", compactNumber(data.totals.activeDays)],
    ["MODELS USED", compactNumber(data.totals.modelCount)],
    ["LONGEST STREAK", streak],
    ["BUSIEST MONTH", data.peakMonth ? formatMonthLong(data.peakMonth.month) : "—"],
  ];
  const colX = [L, 435, 790];
  const colW = [322, 322, 310];
  cells.forEach((cell, index) => {
    const column = index % 3;
    const row = Math.floor(index / 3);
    const x = colX[column];
    const labelY = row === 0 ? 528 : 686;
    const valueY = row === 0 ? 594 : 752;
    ctx.fillStyle = MUTED;
    ctx.font = "500 18px " + MONO;
    ctx.fillText(cell[0], x, labelY);
    const size = fitText(ctx, cell[1], 600, 54, 30, SANS, colW[column]);
    ctx.font = "600 " + size + "px " + SANS;
    ctx.fillStyle = INK;
    ctx.fillText(ellipsizeText(ctx, cell[1], colW[column]), x, valueY);
  });
  hairline(ctx, 636, L, R);
  hairlineVertical(ctx, 404, 508, 776);
  hairlineVertical(ctx, 759, 508, 776);
  hairline(ctx, 790, L, R);

  /* Top model */
  const modelBasis = data.modelShareBasis === "credits" ? "spend" : "requests";
  ctx.fillStyle = MUTED;
  ctx.font = "500 18px " + MONO;
  ctx.fillText(modelBasis === "spend" ? "TOP MODEL BY SPEND" : "TOP MODEL BY REQUESTS", L, 844);
  const topModel = data.topModels[0];
  ctx.fillStyle = INK;
  if (topModel) {
    const nameSize = fitText(ctx, topModel.name, 600, 44, 24, SANS, maxWidth);
    ctx.font = "600 " + nameSize + "px " + SANS;
    ctx.fillText(ellipsizeText(ctx, topModel.name, maxWidth), L, 902);
    ctx.fillStyle = BODY;
    ctx.font = "500 24px " + SANS;
    const detail = compactNumber(topModel.requests) + " " + plural(topModel.requests, "request") + " · " + percentLabel(topModel.share) + "% of model " + modelBasis;
    ctx.fillText(ellipsizeText(ctx, detail, maxWidth), L, 944);
  } else {
    ctx.font = "600 40px " + SANS;
    ctx.fillText("No model API usage", L, 900);
    ctx.fillStyle = BODY;
    ctx.font = "500 24px " + SANS;
    ctx.fillText("Usage stayed with other InferencePort services.", L, 944);
  }
  hairline(ctx, 988, L, R);

  /* Rhythm */
  const hourValue = data.busiestHour ? formatHour(data.busiestHour.hour) + " UTC" : "—";
  const hourSub = data.busiestHour ? percentLabel(data.busiestHour.share) + "% of " + eventNounPlural : "No " + eventNounPlural + " logged";
  const dayValue = data.busiestWeekday ? data.busiestWeekday.label : "—";
  const daySub = data.busiestWeekday ? percentLabel(data.busiestWeekday.share) + "% of " + eventNounPlural : "No " + eventNounPlural + " logged";
  const facts: [string, string, string, number][] = [
    ["BUSIEST HOUR", hourValue, hourSub, L],
    ["BUSIEST WEEKDAY", dayValue, daySub, 620],
  ];
  facts.forEach(([label, value, sub, x]) => {
    ctx.fillStyle = MUTED;
    ctx.font = "500 18px " + MONO;
    ctx.fillText(label, x, 1042);
    const size = fitText(ctx, value, 600, 42, 28, SANS, 480);
    ctx.fillStyle = INK;
    ctx.font = "600 " + size + "px " + SANS;
    ctx.fillText(ellipsizeText(ctx, value, 480), x, 1106);
    ctx.fillStyle = MUTED;
    ctx.font = "400 22px " + SANS;
    ctx.fillText(ellipsizeText(ctx, sub, 480), x, 1140);
  });
  hairline(ctx, 1218, L, R);

  /* Footer */
  ctx.fillStyle = INK;
  ctx.font = "600 28px " + SANS;
  ctx.fillText("inferenceport.ai", L, 1272);
  ctx.fillStyle = BODY;
  ctx.font = "500 24px " + SANS;
  ctx.textAlign = "right";
  ctx.fillText("Your " + data.year + " in review", R, 1272);
  ctx.textAlign = "left";
  ctx.font = "400 19px " + SANS;
  if (options.truncated) {
    ctx.fillStyle = WARN;
    const saved = options.savedRows && options.savedRows > 0 ? ", including " + options.savedRows + " saved in this browser" : "";
    const caveat = "Based on your " + (options.records ?? 0) + " most recent wallet records" + saved + " · Older " + data.year + " activity may be missing";
    ctx.fillText(ellipsizeText(ctx, caveat, maxWidth), L, 1314);
    ctx.fillStyle = MUTED;
    ctx.fillText("Personal wallet usage · Dates and hours in UTC", L, 1342);
  } else {
    ctx.fillStyle = MUTED;
    ctx.fillText("Based on personal wallet usage in " + data.year + " · Dates and hours in UTC", L, 1322);
  }
}
