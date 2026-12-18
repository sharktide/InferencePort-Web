/** Personal Year in Review, computed from the wallet usage ledger for one calendar year (UTC). */
import {
  SERVICE_NAMES,
  amountSpent,
  usageEventCount,
  usageResource,
  usageService,
  type UsageLedgerRow,
} from "./usageAnalytics";

export const REVIEW_YEAR = 2026;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const MONTHS_LONG = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const DAY_MS = 86_400_000;

export function plural(count: number, singular: string, pluralForm?: string): string {
  return count === 1 ? singular : (pluralForm || singular + "s");
}

/** True when the ledger mixes non-model events (storage, hosting, ...) with model API requests. */
export function hasMixedUsageEvents(totals: { requests: number; apiRequests: number }): boolean {
  return totals.requests !== totals.apiRequests;
}

/** Singular noun for one billable ledger unit: "usage event" when services are mixed in, otherwise "request". */
export function usageEventNoun(totals: { requests: number; apiRequests: number }): string {
  return hasMixedUsageEvents(totals) ? "usage event" : "request";
}

/** Coverage caveat for a ledger that hit the per-request API limit. */
export function ledgerCoverageNote(year: number, records: number, savedRows = 0): string {
  const saved = savedRows > 0 ? ", including " + savedRows + " saved in this browser" : "";
  return "Based on your " + records + " most recent wallet records" + saved + ". The ledger API returns at most the newest 500 records per view, so older " + year + " activity may be missing.";
}

const MODALITY_LABELS: Record<string, string> = {
  text: "Text", image: "Image", video: "Video", audio: "Audio", model3d: "3D models",
  embedding: "Embeddings", decision: "Decisions", realtime: "Realtime", other: "Other",
};

export function modalityLabel(key: string): string {
  const normalized = key.trim().toLowerCase();
  if (!normalized) return "Other";
  if (MODALITY_LABELS[normalized]) return MODALITY_LABELS[normalized];
  return normalized.charAt(0).toUpperCase() + normalized.slice(1);
}

export function formatMonthLong(month: number): string {
  return MONTHS_LONG[month - 1] || "";
}

export type PersonaId =
  | "night-owl" | "early-bird" | "shape-shifter" | "pathfinder" | "marathoner"
  | "loyalist" | "weekend-warrior" | "momentum" | "all-rounder";

export type ModelNameMap = Readonly<Record<string, string>>;

export interface YearModelStat { name: string; credits: number; requests: number; share: number }
export interface YearModalityStat { key: string; label: string; credits: number; requests: number; units: number; unitLabel: string | null; share: number }
export interface YearMonthStat { month: number; label: string; credits: number; requests: number }
export interface YearServiceStat { key: string; label: string; credits: number; requests: number; share: number }
export interface YearUnitStat { label: string; total: number }
export interface YearDayStat { date: string; credits: number; requests: number }
export interface YearPersona { id: PersonaId; title: string; kicker: string; blurb: string; proof: string }

export interface YearInReview {
  year: number;
  totals: {
    credits: number;
    apiCredits: number;
    nonApiCredits: number;
    requests: number;
    apiRequests: number;
    tokens: number;
    activeDays: number;
    modelCount: number;
    modalityCount: number;
  };
  modelShareBasis: "credits" | "requests";
  modalityShareBasis: "requests" | "credits";
  topModels: YearModelStat[];
  modalities: YearModalityStat[];
  months: YearMonthStat[];
  /** Usage events per UTC hour (0-23) for the year. */
  hours: number[];
  /** Active UTC days in date order, for the day-by-day calendar. */
  dayActivity: YearDayStat[];
  peakMonth: YearMonthStat | null;
  busiestDay: { date: string; label: string; credits: number; requests: number } | null;
  busiestHour: { hour: number; requests: number; share: number } | null;
  busiestWeekday: { day: number; label: string; requests: number; share: number } | null;
  longestStreak: { days: number; start: string; end: string } | null;
  firstActivity: string | null;
  lastActivity: string | null;
  biggestCharge: { label: string; credits: number; at: string | null } | null;
  units: YearUnitStat[];
  services: YearServiceStat[];
  persona: YearPersona | null;
}

/** Heading and lead for the Modalities scene, including one-modality and non-API ledgers. */
export function modalityHeadline(modalities: YearModalityStat[], year: number = REVIEW_YEAR): { heading: string; lead: string } {
  if (modalities.length === 0) {
    return { heading: "No model calls to break down.", lead: "Your " + year + " activity stayed within other InferencePort services." };
  }
  if (modalities.length === 1) {
    return {
      heading: "Your only modality was " + modalities[0].label + ".",
      lead: "You used one modality for model calls in " + year + ".",
    };
  }
  return {
    heading: modalities[0].label + " led your model usage.",
    lead: "You worked across " + modalities.length + " modalities in " + year + ".",
  };
}

/** Headline unit for scene 1: the token total when the ledger reports tokens, otherwise the largest usage unit. */
export function headlineUnitDetail(data: Pick<YearInReview, "units" | "totals">): { label: string; value: number; unit: string } | null {
  const tokenUnits = data.units.filter((unit) => /token/i.test(unit.label));
  if (tokenUnits.length > 0) return { label: "Tokens processed", value: data.totals.tokens, unit: "tokens" };
  const other = data.units.find((unit) => unit.total > 0);
  return other ? { label: "Usage units", value: other.total, unit: other.label } : null;
}

export interface YearCalendar {
  /** Week columns (Monday first, 7 cells each): a stat for active days, null for inactive days, undefined outside the year. */
  weeks: (YearDayStat | null | undefined)[][];
  months: { label: string; week: number }[];
}

/** Lay the year's active days into a Monday-first calendar grid with month labels. */
export function buildYearCalendar(year: number, dayActivity: YearDayStat[]): YearCalendar {
  const byDate = new Map(dayActivity.map((day) => [day.date, day]));
  const start = Date.UTC(year, 0, 1);
  const end = Date.UTC(year + 1, 0, 1);
  const totalDays = Math.round((end - start) / DAY_MS);
  const startWeekday = (new Date(start).getUTCDay() + 6) % 7;
  const weekCount = Math.ceil((startWeekday + totalDays) / 7);
  const weeks: (YearDayStat | null | undefined)[][] = Array.from({ length: weekCount }, () => new Array<YearDayStat | null | undefined>(7));
  for (let index = 0; index < totalDays; index++) {
    const cell = startWeekday + index;
    const date = dayKey(start + index * DAY_MS);
    weeks[Math.floor(cell / 7)][cell % 7] = byDate.get(date) ?? null;
  }
  const months = MONTHS.map((label, index) => {
    const offset = Math.round((Date.UTC(year, index, 1) - start) / DAY_MS);
    return { label, week: Math.floor((startWeekday + offset) / 7) };
  });
  return { weeks, months };
}

function dayKey(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** "2026-03-14" (or an ISO timestamp) -> "Mar 14", independent of the viewer's locale. */
export function formatDayShort(value: string | null | undefined): string {
  if (!value) return "";
  const key = value.slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!match) return key;
  const month = Number(match[2]);
  return (MONTHS[month - 1] || match[2]) + " " + Number(match[3]);
}

export function formatHour(hour: number): string {
  return String(Math.max(0, Math.min(23, Math.floor(hour)))).padStart(2, "0") + ":00";
}

function trimDecimal(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

/** Compact count for big display numbers: 12,345 / 123K / 1.2M / 3.4B. */
export function compactNumber(value: number): string {
  if (!Number.isFinite(value)) return "0";
  const abs = Math.abs(value);
  if (abs >= 1e12) return trimDecimal(value / 1e12) + "T";
  if (abs >= 1e9) return trimDecimal(value / 1e9) + "B";
  if (abs >= 1e6) return trimDecimal(value / 1e6) + "M";
  if (abs >= 100_000) return Math.round(value / 1000) + "K";
  return Math.round(value).toLocaleString("en-US");
}

/** Credit total with up to four decimals, like the usage dashboard. */
export function formatCreditTotal(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "0";
  if (value >= 100_000) return compactNumber(value);
  return value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
}

/** Share as a display percent: 0.36 -> "36", 0.006 -> "<1". */
export function percentLabel(share: number): string {
  const value = share * 100;
  if (!Number.isFinite(value) || value <= 0) return "0";
  if (value < 1) return "<1";
  if (value < 10) return (Math.round(value * 10) / 10).toString();
  return String(Math.round(value));
}

interface YearRow {
  entry: UsageLedgerRow;
  ms: number;
  credits: number;
  events: number;
  category: string;
}

/** Flat Council MCP surcharge rows are fees, not model calls. */
function isCouncilSurcharge(entry: UsageLedgerRow): boolean {
  const source = (entry.source || "").trim().toLowerCase();
  if (source === "council_mcp" || source === "council_mcp_refund") return true;
  return (entry.model || "").trim().toLowerCase().startsWith("council-");
}

/** Map model slugs from a /v1/models or /gen/models response to their friendly names. */
export function buildModelNameMap(models: unknown): Record<string, string> {
  const names: Record<string, string> = {};
  const list = Array.isArray(models)
    ? models
    : models && typeof models === "object" && Array.isArray((models as { data?: unknown }).data)
      ? (models as { data: unknown[] }).data
      : [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const model = item as Record<string, any>;
    const slugs = [model.id, model.upstream_id, model.openrouter?.slug]
      .filter((value): value is string => typeof value === "string" && value.trim().length > 0)
      .map((value) => value.trim());
    if (!slugs.length) continue;
    const rawName = typeof model.name === "string" ? model.name.trim() : "";
    let friendly = rawName || slugs[0];
    if ((model.type === "agent" || model.managed_by === "inferenceport-agents") && typeof model.owned_by === "string" && model.owned_by.trim()) {
      friendly = "@" + model.owned_by.trim() + "/" + friendly;
    }
    for (const slug of slugs) {
      if (!names[slug]) names[slug] = friendly;
    }
  }
  return names;
}

function modelDisplayName(raw: string | null | undefined, modelNames?: ModelNameMap): string {
  const slug = raw?.trim() || "";
  if (!slug) return "Unspecified model";
  return modelNames?.[slug] || slug;
}

interface PersonaInput {
  totalCredits: number;
  totalEvents: number;
  apiCredits: number;
  apiRequests: number;
  activeDays: number;
  modelCount: number;
  topModels: YearModelStat[];
  modelShareBasis: "credits" | "requests";
  modalities: YearModalityStat[];
  months: YearMonthStat[];
  peakMonth: YearMonthStat | null;
  busiestHour: { hour: number; requests: number; share: number } | null;
  busiestWeekday: { day: number; label: string; requests: number; share: number } | null;
  weekendShare: number;
  longestStreak: { days: number; start: string; end: string } | null;
}

function buildPersona(input: PersonaInput): YearPersona | null {
  const {
    totalCredits, totalEvents, apiCredits, apiRequests, activeDays, modelCount, topModels,
    modelShareBasis, modalities, months, peakMonth, busiestHour, busiestWeekday, weekendShare, longestStreak,
  } = input;
  if (totalCredits <= 0 && totalEvents <= 0) return null;
  const eventNounPlural = plural(2, totalEvents !== apiRequests ? "usage event" : "request");

  const hour = busiestHour;
  if (hour && totalEvents >= 8 && (hour.hour >= 22 || hour.hour <= 4) && hour.share >= 0.2) {
    return {
      id: "night-owl",
      title: "Night Owl",
      kicker: "Late-night builder",
      blurb: "You do your best work after dark. Most of your usage lands late in the day.",
      proof: "Your busiest hour was " + formatHour(hour.hour) + " UTC, with " + percentLabel(hour.share) + "% of your " + eventNounPlural + ".",
    };
  }
  if (hour && totalEvents >= 8 && hour.hour >= 5 && hour.hour <= 8 && hour.share >= 0.2) {
    return {
      id: "early-bird",
      title: "Early Bird",
      kicker: "Morning builder",
      blurb: "You get started before the day fills up. Most of your usage lands early.",
      proof: "Your busiest hour was " + formatHour(hour.hour) + " UTC, with " + percentLabel(hour.share) + "% of your " + eventNounPlural + ".",
    };
  }
  if (modalities.length >= 4) {
    const names = modalities.slice(0, 3).map((item) => item.label);
    return {
      id: "shape-shifter",
      title: "Shape Shifter",
      kicker: "Multi-modal",
      blurb: "You move between text, image, audio and more. One output format is not enough.",
      proof: "You worked across " + modalities.length + " modalities, including " + names.join(", ") + ".",
    };
  }
  if (modelCount >= 8) {
    return {
      id: "pathfinder",
      title: "Pathfinder",
      kicker: "Model explorer",
      blurb: "You would rather try a new model than stay with the same one. Every model is worth a test.",
      proof: "You worked with " + modelCount + " different models this year.",
    };
  }
  if (longestStreak && longestStreak.days >= 14) {
    return {
      id: "marathoner",
      title: "Marathoner",
      kicker: "Every-day builder",
      blurb: "You show up day after day. Your longest streak proves it.",
      proof: "Your longest streak ran " + longestStreak.days + " days, from " + formatDayShort(longestStreak.start) + " to " + formatDayShort(longestStreak.end) + ".",
    };
  }
  const top = topModels[0];
  if (top && top.share >= 0.6 && apiRequests >= 5) {
    return {
      id: "loyalist",
      title: "Loyalist",
      kicker: "One model, all in",
      blurb: "Once you find a model you trust, you keep coming back to it.",
      proof: top.name + " carried " + percentLabel(top.share) + "% of your model " + (modelShareBasis === "credits" ? "spend" : "requests") + ".",
    };
  }
  if (busiestWeekday && totalEvents >= 10 && weekendShare >= 0.45) {
    return {
      id: "weekend-warrior",
      title: "Weekend Warrior",
      kicker: "Weekend builder",
      blurb: "Your best ideas do not wait for Monday. Most of your usage lands on the weekend.",
      proof: percentLabel(weekendShare) + "% of your " + eventNounPlural + " landed on Saturday or Sunday.",
    };
  }
  const firstHalf = months.slice(0, 6).reduce((sum, month) => sum + month.credits, 0);
  const secondHalf = months.slice(6, 12).reduce((sum, month) => sum + month.credits, 0);
  if (peakMonth && peakMonth.month >= 10 && secondHalf > firstHalf * 1.5 && secondHalf > 0) {
    return {
      id: "momentum",
      title: "Momentum",
      kicker: "Picking up speed",
      blurb: "Your usage climbed through the year. The second half was much busier than the first.",
      proof: formatMonthLong(peakMonth.month) + " was your peak month, and the last six months beat the first six.",
    };
  }
  return {
    id: "all-rounder",
    title: "All-Rounder",
    kicker: "Steady all year",
    blurb: "A bit of everything, spread across the year. A solid, well-rounded year on InferencePort.",
    proof: totalEvents > 0
      ? "You logged " + compactNumber(totalEvents) + " " + plural(totalEvents, totalEvents !== apiRequests ? "usage event" : "request") + (modelCount > 0 ? " across " + modelCount + " " + plural(modelCount, "model") + " and " : " on ") + activeDays + " active " + plural(activeDays, "day") + "."
      : "You spent " + formatCreditTotal(totalCredits) + " credits on InferencePort this year.",
  };
}

export function buildYearInReview(entries: UsageLedgerRow[], year: number = REVIEW_YEAR, modelNames?: ModelNameMap): YearInReview {
  const startMs = Date.UTC(year, 0, 1);
  const endMs = Date.UTC(year + 1, 0, 1);
  const rows: YearRow[] = [];
  for (const entry of entries) {
    if (entry.entry_type !== "usage") continue;
    const ms = Date.parse(entry.created_at || "");
    if (!Number.isFinite(ms) || ms < startMs || ms >= endMs) continue;
    rows.push({
      entry, ms, credits: amountSpent(entry), events: usageEventCount(entry), category: usageService(entry),
    });
  }

  let credits = 0, apiCredits = 0, requests = 0, apiRequests = 0;
  let modelCredits = 0, modelRequests = 0;
  const serviceMap = new Map<string, { credits: number; requests: number }>();
  const monthRows: YearMonthStat[] = MONTHS.map((label, index) => ({ month: index + 1, label, credits: 0, requests: 0 }));
  const hourCounts = new Array<number>(24).fill(0);
  const weekdayCounts = new Array<number>(7).fill(0);
  const dayTotals = new Map<string, { credits: number; requests: number }>();
  const activeDays = new Set<string>();
  const modelMap = new Map<string, { credits: number; requests: number }>();
  const modalityMap = new Map<string, { credits: number; requests: number; units: number; unitTotals: Map<string, number> }>();
  const unitMap = new Map<string, number>();
  let biggestCharge: YearInReview["biggestCharge"] = null;

  for (const row of rows) {
    const { entry, ms, events, category } = row;
    credits += row.credits;
    requests += events;
    const service = serviceMap.get(category) || { credits: 0, requests: 0 };
    service.credits += row.credits;
    service.requests += events;
    serviceMap.set(category, service);

    const date = new Date(ms);
    const month = monthRows[date.getUTCMonth()];
    month.credits += row.credits;
    month.requests += events;
    hourCounts[date.getUTCHours()] += events;
    weekdayCounts[date.getUTCDay()] += events;

    const key = dayKey(ms);
    const day = dayTotals.get(key) || { credits: 0, requests: 0 };
    day.credits += row.credits;
    day.requests += events;
    dayTotals.set(key, day);
    if (events > 0 || (row.credits > 0 && category !== "rounding")) activeDays.add(key);

    if (row.credits > 0 && category !== "deployment" && (!biggestCharge || row.credits > biggestCharge.credits)) {
      biggestCharge = {
        label: category === "api" ? modelDisplayName(entry.model, modelNames) : usageResource(entry),
        credits: row.credits,
        at: entry.created_at || null,
      };
    }

    if (category !== "api") continue;
    apiCredits += row.credits;
    apiRequests += events;

    if (!isCouncilSurcharge(entry)) {
      const modelSlug = entry.model?.trim() || "Unspecified model";
      const model = modelMap.get(modelSlug) || { credits: 0, requests: 0 };
      model.credits += row.credits;
      model.requests += events;
      modelMap.set(modelSlug, model);
      modelCredits += row.credits;
      modelRequests += events;
    }

    const kind = (entry.usage_kind || "other").trim().toLowerCase() || "other";
    const modality = modalityMap.get(kind) || { credits: 0, requests: 0, units: 0, unitTotals: new Map<string, number>() };
    modality.credits += row.credits;
    modality.requests += events;
    const units = Number(entry.units);
    if (entry.units != null && Number.isFinite(units) && units > 0) {
      modality.units += units;
      const label = (entry.unit_label || "").trim() || "units";
      modality.unitTotals.set(label, (modality.unitTotals.get(label) || 0) + units);
      unitMap.set(label, (unitMap.get(label) || 0) + units);
    }
    modalityMap.set(kind, modality);
  }

  const modelShareBasis: YearInReview["modelShareBasis"] = modelCredits > 0 ? "credits" : "requests";
  const modelBasisTotal = modelShareBasis === "credits" ? modelCredits : modelRequests;
  const topModels: YearModelStat[] = Array.from(modelMap.entries())
    .map(([slug, stat]) => ({
      name: modelDisplayName(slug, modelNames), credits: stat.credits, requests: stat.requests,
      share: modelBasisTotal > 0 ? (modelShareBasis === "credits" ? stat.credits : stat.requests) / modelBasisTotal : 0,
    }))
    .sort((a, b) => b.credits - a.credits || b.requests - a.requests || a.name.localeCompare(b.name))
    .slice(0, 5);

  const modalityShareBasis: YearInReview["modalityShareBasis"] = apiRequests > 0 ? "requests" : "credits";
  const modalityBasisTotal = modalityShareBasis === "requests" ? apiRequests : apiCredits;
  const modalities: YearModalityStat[] = Array.from(modalityMap.entries())
    .map(([key, stat]) => {
      let unitLabel: string | null = null;
      let unitBest = 0;
      for (const [label, total] of stat.unitTotals) {
        if (total > unitBest) { unitBest = total; unitLabel = label; }
      }
      return {
        key, label: modalityLabel(key), credits: stat.credits, requests: stat.requests, units: stat.units, unitLabel,
        share: modalityBasisTotal > 0 ? (modalityShareBasis === "requests" ? stat.requests : stat.credits) / modalityBasisTotal : 0,
      };
    })
    .sort((a, b) => b.requests - a.requests || b.credits - a.credits || a.label.localeCompare(b.label));

  const units: YearUnitStat[] = Array.from(unitMap.entries())
    .map(([label, total]) => ({ label, total }))
    .sort((a, b) => b.total - a.total || a.label.localeCompare(b.label));
  const tokens = units.filter((unit) => /token/i.test(unit.label)).reduce((sum, unit) => sum + unit.total, 0);

  let peakMonth: YearMonthStat | null = null;
  for (const month of monthRows) {
    if (month.credits <= 0 && month.requests <= 0) continue;
    if (!peakMonth || month.credits > peakMonth.credits || (month.credits === peakMonth.credits && month.requests > peakMonth.requests)) {
      peakMonth = month;
    }
  }

  let busiestDay: YearInReview["busiestDay"] = null;
  for (const [date, totals] of dayTotals) {
    if (totals.credits <= 0 && totals.requests <= 0) continue;
    if (!busiestDay || totals.credits > busiestDay.credits || (totals.credits === busiestDay.credits && totals.requests > busiestDay.requests)) {
      busiestDay = { date, label: formatDayShort(date), credits: totals.credits, requests: totals.requests };
    }
  }

  let busiestHour: YearInReview["busiestHour"] = null;
  let busiestWeekday: YearInReview["busiestWeekday"] = null;
  if (requests > 0) {
    let bestHour = 0;
    let bestWeekday = 0;
    for (let hour = 1; hour < 24; hour++) if (hourCounts[hour] > hourCounts[bestHour]) bestHour = hour;
    for (let day = 1; day < 7; day++) if (weekdayCounts[day] > weekdayCounts[bestWeekday]) bestWeekday = day;
    if (hourCounts[bestHour] > 0) busiestHour = { hour: bestHour, requests: hourCounts[bestHour], share: hourCounts[bestHour] / requests };
    if (weekdayCounts[bestWeekday] > 0) busiestWeekday = { day: bestWeekday, label: WEEKDAYS[bestWeekday], requests: weekdayCounts[bestWeekday], share: weekdayCounts[bestWeekday] / requests };
  }

  const activeKeys = Array.from(activeDays).sort();
  const dayActivity: YearDayStat[] = activeKeys.map((date) => {
    const totals = dayTotals.get(date) || { credits: 0, requests: 0 };
    return { date, credits: totals.credits, requests: totals.requests };
  });
  const firstActivity = activeKeys[0] || null;
  const lastActivity = activeKeys[activeKeys.length - 1] || null;
  let longestStreak: YearInReview["longestStreak"] = null;
  let runStart = 0;
  for (let index = 0; index < activeKeys.length; index++) {
    if (index > 0) {
      const previous = Date.parse(activeKeys[index - 1] + "T00:00:00Z");
      const current = Date.parse(activeKeys[index] + "T00:00:00Z");
      if (current - previous !== DAY_MS) runStart = index;
    }
    const days = index - runStart + 1;
    if (!longestStreak || days > longestStreak.days) {
      longestStreak = { days, start: activeKeys[runStart], end: activeKeys[index] };
    }
  }

  const serviceShareTotal = credits > 0 ? credits : requests;
  const services: YearServiceStat[] = Array.from(serviceMap.entries())
    .map(([key, stat]) => ({
      key,
      label: SERVICE_NAMES[key as keyof typeof SERVICE_NAMES] || "Other charges",
      credits: stat.credits,
      requests: stat.requests,
      share: serviceShareTotal > 0 ? (credits > 0 ? stat.credits : stat.requests) / serviceShareTotal : 0,
    }))
    .filter((service) => service.credits > 0 || service.requests > 0)
    .sort((a, b) => b.credits - a.credits || b.requests - a.requests || a.label.localeCompare(b.label));

  const weekendShare = requests > 0 ? (weekdayCounts[0] + weekdayCounts[6]) / requests : 0;

  const persona = buildPersona({
    totalCredits: credits, totalEvents: requests, apiCredits, apiRequests, activeDays: activeDays.size,
    modelCount: modelMap.size, topModels, modelShareBasis, modalities, months: monthRows, peakMonth,
    busiestHour, busiestWeekday, weekendShare, longestStreak,
  });

  return {
    year,
    totals: {
      credits,
      apiCredits,
      nonApiCredits: Math.max(0, credits - apiCredits),
      requests,
      apiRequests,
      tokens,
      activeDays: activeDays.size,
      modelCount: modelMap.size,
      modalityCount: modalities.length,
    },
    modelShareBasis,
    modalityShareBasis,
    topModels,
    modalities,
    months: monthRows,
    hours: hourCounts,
    dayActivity,
    peakMonth,
    busiestDay,
    busiestHour,
    busiestWeekday,
    longestStreak,
    firstActivity,
    lastActivity,
    biggestCharge,
    units,
    services,
    persona,
  };
}
