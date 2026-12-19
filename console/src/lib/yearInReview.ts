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
  | "archivist" | "shipwright" | "sparkbox-tinkerer"
  | "volume-veteran" | "token-titan" | "platform-nomad"
  | "day-one" | "quick-dip"
  | "midnight-oil" | "night-owl" | "dawn-patrol" | "early-bird" | "midday-machine" | "afternoon-architect" | "evening-alchemist"
  | "shape-shifter" | "visual-storyteller" | "sound-and-vision" | "prompt-painter" | "pathfinder"
  | "weekend-warrior" | "saturday-tinkerer" | "sunday-dreamer" | "monday-starter" | "friday-shipper" | "midweek-grinder"
  | "marathoner" | "daily-dabbler" | "one-month-wonder" | "season-specialist" | "burst-mode" | "comeback-kid"
  | "year-end-closer" | "momentum" | "autumn-surge" | "summer-surge" | "spring-bloom" | "new-year-sprint" | "late-bloomer" | "steady-hand"
  | "multimedia-maker" | "model-polyglot" | "dynamic-duo" | "soloist" | "loyalist" | "taster" | "multi-craft"
  | "wordsmith" | "frame-maker" | "motion-director" | "sound-sculptor" | "dimension-smith" | "vector-voyager" | "decision-architect" | "live-wire"
  | "warm-up" | "first-pick" | "all-rounder";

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

interface PersonaFacts {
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
  services: YearServiceStat[];
  units: YearUnitStat[];
  peakMonth: YearMonthStat | null;
  busiestDay: YearInReview["busiestDay"];
  busiestHour: YearInReview["busiestHour"];
  busiestWeekday: YearInReview["busiestWeekday"];
  weekendShare: number;
  longestStreak: YearInReview["longestStreak"];
  firstActivity: string | null;
  dayActivity: YearDayStat[];
}

interface PersonaRule {
  id: PersonaId;
  title: string;
  when: (f: PersonaFacts) => boolean;
  make: (f: PersonaFacts) => { kicker: string; blurb: string; proof: string };
}

function personaEventNoun(f: PersonaFacts): string {
  return f.totalEvents !== f.apiRequests ? "usage event" : "request";
}

function personaBasisNoun(f: PersonaFacts): string {
  return f.modelShareBasis === "credits" ? "spend" : "requests";
}

function joinNames(labels: string[]): string {
  if (labels.length === 0) return "";
  if (labels.length === 1) return labels[0];
  if (labels.length === 2) return labels[0] + " and " + labels[1];
  return labels.slice(0, -1).join(", ") + " and " + labels[labels.length - 1];
}

function monthWeight(f: PersonaFacts, month: YearMonthStat): number {
  return f.totalCredits > 0 ? month.credits : month.requests;
}

function totalMonthWeight(f: PersonaFacts): number {
  return f.months.reduce((sum, month) => sum + monthWeight(f, month), 0);
}

function monthShare(f: PersonaFacts, monthNumber: number): number {
  const total = totalMonthWeight(f);
  const month = f.months.find((item) => item.month === monthNumber);
  return total > 0 && month ? monthWeight(f, month) / total : 0;
}

function seasonShare(f: PersonaFacts, fromMonth: number, toMonth: number): number {
  const total = totalMonthWeight(f);
  if (total <= 0) return 0;
  const sum = f.months
    .filter((month) => month.month >= fromMonth && month.month <= toMonth)
    .reduce((acc, month) => acc + monthWeight(f, month), 0);
  return sum / total;
}

function firstHalfWeight(f: PersonaFacts): number {
  return f.months.slice(0, 6).reduce((sum, month) => sum + monthWeight(f, month), 0);
}

function secondHalfWeight(f: PersonaFacts): number {
  return f.months.slice(6, 12).reduce((sum, month) => sum + monthWeight(f, month), 0);
}

function activeMonthsOf(f: PersonaFacts): YearMonthStat[] {
  return f.months.filter((month) => month.credits > 0 || month.requests > 0);
}

function maxMonthShareOf(f: PersonaFacts): number {
  return f.peakMonth ? monthShare(f, f.peakMonth.month) : 0;
}

function shareNounOf(f: PersonaFacts): string {
  return f.totalCredits > 0 ? "credits" : plural(2, personaEventNoun(f));
}

function modalityShareOf(f: PersonaFacts, key: string): number {
  return f.modalities.find((modality) => modality.key === key)?.share || 0;
}

function serviceCountOf(f: PersonaFacts): number {
  return f.services.filter((service) => service.key !== "rounding" && (service.credits > 0 || service.requests > 0)).length;
}

function nonApiShareOf(f: PersonaFacts): number {
  const nonApiCredits = Math.max(0, f.totalCredits - f.apiCredits);
  if (f.totalCredits > 0) return nonApiCredits / f.totalCredits;
  if (f.totalEvents > 0) return Math.max(0, f.totalEvents - f.apiRequests) / f.totalEvents;
  return 0;
}

function tokensOf(f: PersonaFacts): number {
  return f.units.filter((unit) => /token/i.test(unit.label)).reduce((sum, unit) => sum + unit.total, 0);
}

function busiestDayShareOf(f: PersonaFacts): number {
  if (!f.busiestDay) return 0;
  if (f.totalEvents > 0 && f.busiestDay.requests > 0) return f.busiestDay.requests / f.totalEvents;
  return f.totalCredits > 0 ? f.busiestDay.credits / f.totalCredits : 0;
}

function longestQuietGap(f: PersonaFacts): { days: number; after: string } {
  let best = { days: 0, after: "" };
  for (let index = 1; index < f.dayActivity.length; index++) {
    const previous = Date.parse(f.dayActivity[index - 1].date + "T00:00:00Z");
    const current = Date.parse(f.dayActivity[index].date + "T00:00:00Z");
    if (!Number.isFinite(previous) || !Number.isFinite(current)) continue;
    const days = Math.round((current - previous) / DAY_MS) - 1;
    if (days > best.days) best = { days, after: f.dayActivity[index].date };
  }
  return best;
}

function timeProof(f: PersonaFacts, hour: PersonaFacts["busiestHour"]): string {
  if (!hour) return "";
  return "Your busiest hour was " + formatHour(hour.hour) + " UTC, with " + percentLabel(hour.share) + "% of your " + plural(2, personaEventNoun(f)) + ".";
}

const MODALITY_SPECIALISTS: { key: string; id: PersonaId; title: string; kicker: string; blurb: string }[] = [
  { key: "text", id: "wordsmith", title: "Wordsmith", kicker: "Text-first builder", blurb: "You think in language. Prompts, drafts and long conversations are your home turf." },
  { key: "image", id: "frame-maker", title: "Frame Maker", kicker: "Still-image builder", blurb: "You think in frames. Images are the main output of your year." },
  { key: "video", id: "motion-director", title: "Motion Director", kicker: "Moving-image maker", blurb: "You direct motion. Video is your main output." },
  { key: "audio", id: "sound-sculptor", title: "Sound Sculptor", kicker: "Audio maker", blurb: "You shape sound. Audio is your main output." },
  { key: "model3d", id: "dimension-smith", title: "Dimension Smith", kicker: "3D maker", blurb: "You build in three dimensions. 3D models are your main craft." },
  { key: "embedding", id: "vector-voyager", title: "Vector Voyager", kicker: "Embedding explorer", blurb: "You map meaning in vector space. Embeddings are your main tool." },
  { key: "decision", id: "decision-architect", title: "Decision Architect", kicker: "Decision maker", blurb: "You turn questions into structured choices. Decisions are your main output." },
  { key: "realtime", id: "live-wire", title: "Live Wire", kicker: "Realtime builder", blurb: "You build for the moment. Realtime sessions are your main output." },
];

/** Ordered persona catalog. The first matching rule wins, so specific signals sit above broad ones. */
export const PERSONA_RULES: PersonaRule[] = [
  /* Non-model service specialists */
  {
    id: "archivist", title: "Archivist",
    when: (f) => f.apiRequests === 0 && f.services[0]?.key === "storage" && f.services[0].credits > 0,
    make: (f) => {
      const service = f.services[0];
      const events = service ? service.requests : 0;
      return {
        kicker: "Bucket keeper",
        blurb: "You built a place to keep your work. Storage was the center of your year, not model calls.",
        proof: formatCreditTotal(service ? service.credits : 0) + " credits went to Buckets storage across " + compactNumber(events) + " " + plural(events, personaEventNoun(f)) + ".",
      };
    },
  },
  {
    id: "shipwright", title: "Shipwright",
    when: (f) => f.apiRequests === 0 && f.services[0]?.key === "deployment" && f.services[0].credits > 0,
    make: (f) => {
      const service = f.services[0];
      const events = service ? service.requests : 0;
      return {
        kicker: "Model launcher",
        blurb: "You spent the year shipping models to the world. Hosting was your main move.",
        proof: formatCreditTotal(service ? service.credits : 0) + " credits went to Featherless hosting across " + compactNumber(events) + " " + plural(events, personaEventNoun(f)) + ".",
      };
    },
  },
  {
    id: "sparkbox-tinkerer", title: "Sparkbox Tinkerer",
    when: (f) => f.apiRequests === 0 && f.services[0]?.key === "sparkboxes" && f.services[0].credits > 0,
    make: (f) => {
      const service = f.services[0];
      const events = service ? service.requests : 0;
      return {
        kicker: "Box builder",
        blurb: "You turned Sparkboxes into your workshop. Small custom tools did the heavy lifting.",
        proof: formatCreditTotal(service ? service.credits : 0) + " credits went to Sparkboxes across " + compactNumber(events) + " " + plural(events, personaEventNoun(f)) + ".",
      };
    },
  },

  /* Rare badges */
  {
    id: "volume-veteran", title: "Volume Veteran",
    when: (f) => f.totalEvents >= 1000,
    make: (f) => ({
      kicker: "High-volume builder",
      blurb: "You put in serious volume this year. Repetition turned into real craft.",
      proof: compactNumber(f.totalEvents) + " " + plural(2, personaEventNoun(f)) + " across " + f.activeDays + " active " + plural(f.activeDays, "day") + (f.modelCount > 0 ? " and " + f.modelCount + " " + plural(f.modelCount, "model") : "") + ".",
    }),
  },
  {
    id: "token-titan", title: "Token Titan",
    when: (f) => tokensOf(f) >= 1_000_000,
    make: (f) => ({
      kicker: "Long-context builder",
      blurb: "You think in long contexts. Millions of tokens passed through your prompts and pipelines.",
      proof: compactNumber(tokensOf(f)) + " tokens processed across " + compactNumber(f.totalEvents) + " " + plural(f.totalEvents, personaEventNoun(f)) + ".",
    }),
  },
  {
    id: "platform-nomad", title: "Platform Nomad",
    when: (f) => f.apiRequests > 0 && serviceCountOf(f) >= 3 && nonApiShareOf(f) >= 0.1,
    make: (f) => ({
      kicker: "Full-platform builder",
      blurb: "You do not stay in one corner of the platform. Models, storage and tools all show up in your year.",
      proof: percentLabel(nonApiShareOf(f)) + "% of your " + (f.totalCredits > 0 ? "spend" : plural(2, personaEventNoun(f))) + " landed outside the model API, across " + serviceCountOf(f) + " services.",
    }),
  },

  /* Very small ledgers */
  {
    id: "day-one", title: "Day One",
    when: (f) => f.totalEvents === 1,
    make: (f) => ({
      kicker: "First step",
      blurb: "Every big year starts somewhere. Yours started with a single call.",
      proof: f.topModels[0] ? "You made your first call with " + f.topModels[0].name + "." : "You logged your first usage event on InferencePort.",
    }),
  },
  {
    id: "quick-dip", title: "Quick Dip",
    when: (f) => f.totalEvents > 1 && f.totalEvents <= 4 && f.activeDays <= 2,
    make: (f) => ({
      kicker: "Short and sweet",
      blurb: "A quick visit, not a long stay. You dropped in, tried a few things and left your mark.",
      proof: "You logged " + compactNumber(f.totalEvents) + " " + plural(2, personaEventNoun(f)) + " across " + f.activeDays + " active " + plural(f.activeDays, "day") + ".",
    }),
  },

  /* Time of day */
  {
    id: "midnight-oil", title: "Midnight Oil",
    when: (f) => Boolean(f.busiestHour) && f.totalEvents >= 8 && f.busiestHour!.share >= 0.2 && f.busiestHour!.hour <= 1,
    make: (f) => ({
      kicker: "After-hours operator",
      blurb: "You do your sharpest work when the day is done. Your peak hour sits just after midnight.",
      proof: timeProof(f, f.busiestHour),
    }),
  },
  {
    id: "night-owl", title: "Night Owl",
    when: (f) => Boolean(f.busiestHour) && f.totalEvents >= 8 && f.busiestHour!.share >= 0.2 && ((f.busiestHour!.hour >= 22 && f.busiestHour!.hour <= 23) || (f.busiestHour!.hour >= 2 && f.busiestHour!.hour <= 4)),
    make: (f) => ({
      kicker: "Late-night builder",
      blurb: "You do your best work after dark. Most of your usage lands late in the day.",
      proof: timeProof(f, f.busiestHour),
    }),
  },
  {
    id: "dawn-patrol", title: "Dawn Patrol",
    when: (f) => Boolean(f.busiestHour) && f.totalEvents >= 8 && f.busiestHour!.share >= 0.2 && f.busiestHour!.hour >= 5 && f.busiestHour!.hour <= 6,
    make: (f) => ({
      kicker: "First-light builder",
      blurb: "You are already building while the rest of the world sleeps in.",
      proof: timeProof(f, f.busiestHour),
    }),
  },
  {
    id: "early-bird", title: "Early Bird",
    when: (f) => Boolean(f.busiestHour) && f.totalEvents >= 8 && f.busiestHour!.share >= 0.2 && f.busiestHour!.hour >= 7 && f.busiestHour!.hour <= 8,
    make: (f) => ({
      kicker: "Morning builder",
      blurb: "You get started before the day fills up. Most of your usage lands early.",
      proof: timeProof(f, f.busiestHour),
    }),
  },
  {
    id: "midday-machine", title: "Midday Machine",
    when: (f) => Boolean(f.busiestHour) && f.totalEvents >= 8 && f.busiestHour!.share >= 0.22 && f.busiestHour!.hour >= 11 && f.busiestHour!.hour <= 13,
    make: (f) => ({
      kicker: "Noon powerhouse",
      blurb: "You hit your stride in the middle of the day. Your busiest hour lands around noon.",
      proof: timeProof(f, f.busiestHour),
    }),
  },
  {
    id: "afternoon-architect", title: "Afternoon Architect",
    when: (f) => Boolean(f.busiestHour) && f.totalEvents >= 8 && f.busiestHour!.share >= 0.22 && f.busiestHour!.hour >= 14 && f.busiestHour!.hour <= 17,
    make: (f) => ({
      kicker: "Afternoon builder",
      blurb: "Your best ideas take shape after lunch. Your busiest hour lands in the afternoon.",
      proof: timeProof(f, f.busiestHour),
    }),
  },
  {
    id: "evening-alchemist", title: "Evening Alchemist",
    when: (f) => Boolean(f.busiestHour) && f.totalEvents >= 8 && f.busiestHour!.share >= 0.22 && f.busiestHour!.hour >= 18 && f.busiestHour!.hour <= 21,
    make: (f) => ({
      kicker: "After-hours creator",
      blurb: "You turn evening hours into output. Your busiest hour lands after the workday.",
      proof: timeProof(f, f.busiestHour),
    }),
  },

  /* Signature breadth and format mixes */
  {
    id: "shape-shifter", title: "Shape Shifter",
    when: (f) => f.modalities.length >= 5,
    make: (f) => ({
      kicker: "Multi-modal",
      blurb: "You move between text, image, audio and more. One output format is not enough.",
      proof: "You worked across " + f.modalities.length + " modalities, including " + f.modalities.slice(0, 3).map((item) => item.label).join(", ") + ".",
    }),
  },
  {
    id: "visual-storyteller", title: "Visual Storyteller",
    when: (f) => f.apiRequests >= 8 && modalityShareOf(f, "image") >= 0.15 && modalityShareOf(f, "video") >= 0.15,
    make: (f) => ({
      kicker: "Image and motion",
      blurb: "You build with both still frames and moving pictures. Image and video share the work.",
      proof: "Images took " + percentLabel(modalityShareOf(f, "image")) + "% of your model requests, and video took " + percentLabel(modalityShareOf(f, "video")) + "%.",
    }),
  },
  {
    id: "sound-and-vision", title: "Sound & Vision",
    when: (f) => f.apiRequests >= 8 && modalityShareOf(f, "audio") >= 0.15 && modalityShareOf(f, "image") + modalityShareOf(f, "video") >= 0.15,
    make: (f) => ({
      kicker: "Audio and picture",
      blurb: "You pair sound with pictures. Audio and visuals both show up in your work.",
      proof: "Audio took " + percentLabel(modalityShareOf(f, "audio")) + "% of your model requests, while image and video together took " + percentLabel(modalityShareOf(f, "image") + modalityShareOf(f, "video")) + "%.",
    }),
  },
  {
    id: "prompt-painter", title: "Prompt Painter",
    when: (f) => f.apiRequests >= 8 && modalityShareOf(f, "text") >= 0.15 && modalityShareOf(f, "image") >= 0.25,
    make: (f) => ({
      kicker: "Text to image",
      blurb: "You write the prompt, then shape the picture. Text and image feed each other.",
      proof: "Images took " + percentLabel(modalityShareOf(f, "image")) + "% of your model requests, with text at " + percentLabel(modalityShareOf(f, "text")) + "%.",
    }),
  },
  {
    id: "pathfinder", title: "Pathfinder",
    when: (f) => f.modelCount >= 8,
    make: (f) => ({
      kicker: "Model explorer",
      blurb: "You would rather try a new model than stay with the same one. Every model is worth a test.",
      proof: "You worked with " + f.modelCount + " different models this year.",
    }),
  },

  /* Weekday rhythm */
  {
    id: "weekend-warrior", title: "Weekend Warrior",
    when: (f) => f.totalEvents >= 10 && f.weekendShare >= 0.45 && Boolean(f.busiestWeekday),
    make: (f) => ({
      kicker: "Weekend builder",
      blurb: "Your best ideas do not wait for Monday. Most of your usage lands on the weekend.",
      proof: percentLabel(f.weekendShare) + "% of your " + plural(2, personaEventNoun(f)) + " landed on Saturday or Sunday.",
    }),
  },
  {
    id: "saturday-tinkerer", title: "Saturday Tinkerer",
    when: (f) => f.totalEvents >= 10 && Boolean(f.busiestWeekday) && f.busiestWeekday!.day === 6 && f.busiestWeekday!.share >= 0.24,
    make: (f) => ({
      kicker: "Weekend builder",
      blurb: "Saturday is your workshop day. It is your busiest day of the week.",
      proof: percentLabel(f.busiestWeekday ? f.busiestWeekday.share : 0) + "% of your " + plural(2, personaEventNoun(f)) + " landed on Saturdays.",
    }),
  },
  {
    id: "sunday-dreamer", title: "Sunday Dreamer",
    when: (f) => f.totalEvents >= 10 && Boolean(f.busiestWeekday) && f.busiestWeekday!.day === 0 && f.busiestWeekday!.share >= 0.24,
    make: (f) => ({
      kicker: "Sunday sketcher",
      blurb: "Sunday is when your ideas get room to breathe. It is your busiest day of the week.",
      proof: percentLabel(f.busiestWeekday ? f.busiestWeekday.share : 0) + "% of your " + plural(2, personaEventNoun(f)) + " landed on Sundays.",
    }),
  },
  {
    id: "monday-starter", title: "Monday Starter",
    when: (f) => f.totalEvents >= 10 && Boolean(f.busiestWeekday) && f.busiestWeekday!.day === 1 && f.busiestWeekday!.share >= 0.24,
    make: (f) => ({
      kicker: "Fresh-week builder",
      blurb: "You start the week with momentum. Monday is your busiest day.",
      proof: percentLabel(f.busiestWeekday ? f.busiestWeekday.share : 0) + "% of your " + plural(2, personaEventNoun(f)) + " landed on Mondays.",
    }),
  },
  {
    id: "friday-shipper", title: "Friday Shipper",
    when: (f) => f.totalEvents >= 10 && Boolean(f.busiestWeekday) && f.busiestWeekday!.day === 5 && f.busiestWeekday!.share >= 0.24,
    make: (f) => ({
      kicker: "End-of-week finisher",
      blurb: "You finish the week strong. Friday is your busiest day.",
      proof: percentLabel(f.busiestWeekday ? f.busiestWeekday.share : 0) + "% of your " + plural(2, personaEventNoun(f)) + " landed on Fridays.",
    }),
  },
  {
    id: "midweek-grinder", title: "Midweek Grinder",
    when: (f) => f.totalEvents >= 12 && Boolean(f.busiestWeekday) && [2, 3, 4].includes(f.busiestWeekday!.day) && f.busiestWeekday!.share >= 0.26 && f.weekendShare <= 0.2,
    make: (f) => ({
      kicker: "Weekday workhorse",
      blurb: "You do steady work between Monday and Friday. Weekdays carry almost all of your usage.",
      proof: percentLabel(f.busiestWeekday ? f.busiestWeekday.share : 0) + "% of your " + plural(2, personaEventNoun(f)) + " landed on " + (f.busiestWeekday ? f.busiestWeekday.label : "a weekday") + "s.",
    }),
  },

  /* Streaks, pace and season */
  {
    id: "marathoner", title: "Marathoner",
    when: (f) => Boolean(f.longestStreak) && f.longestStreak!.days >= 14,
    make: (f) => ({
      kicker: "Every-day builder",
      blurb: "You show up day after day. Your longest streak proves it.",
      proof: f.longestStreak ? "Your longest streak ran " + f.longestStreak.days + " days, from " + formatDayShort(f.longestStreak.start) + " to " + formatDayShort(f.longestStreak.end) + "." : "",
    }),
  },
  {
    id: "daily-dabbler", title: "Daily Dabbler",
    when: (f) => f.activeDays >= 21 && f.totalEvents / f.activeDays <= 2.5 && activeMonthsOf(f).length >= 3,
    make: (f) => {
      const average = f.totalEvents / f.activeDays;
      const rounded = Math.round(average * 10) / 10;
      return {
        kicker: "Small habits, big year",
        blurb: "You show up often in small doses. Tiny sessions add up across the year.",
        proof: "You were active on " + f.activeDays + " days, averaging about " + trimDecimal(average) + " " + (rounded === 1 ? personaEventNoun(f) : plural(2, personaEventNoun(f))) + " a day.",
      };
    },
  },
  {
    id: "one-month-wonder", title: "One-Month Wonder",
    when: (f) => activeMonthsOf(f).length === 1 && f.totalEvents >= 6,
    make: (f) => {
      const month = activeMonthsOf(f)[0];
      return {
        kicker: "Single-month sprint",
        blurb: "You picked one month and made it count. Almost all of your activity lives there.",
        proof: "All " + compactNumber(f.totalEvents) + " " + plural(2, personaEventNoun(f)) + " landed in " + formatMonthLong(month ? month.month : 1) + ".",
      };
    },
  },
  {
    id: "burst-mode", title: "Burst Mode",
    when: (f) => Boolean(f.busiestDay) && f.activeDays >= 3 && f.totalEvents >= 10 && busiestDayShareOf(f) >= 0.25,
    make: (f) => {
      const usesEvents = f.totalEvents > 0 && Boolean(f.busiestDay && f.busiestDay.requests > 0);
      return {
        kicker: "Big-day builder",
        blurb: "Your work arrives in bursts. One big day carried a large share of the year.",
        proof: "You put " + percentLabel(busiestDayShareOf(f)) + "% of your " + (usesEvents ? plural(2, personaEventNoun(f)) : "credits") + " into one day: " + (f.busiestDay ? f.busiestDay.label : "your peak day") + ".",
      };
    },
  },
  {
    id: "comeback-kid", title: "Comeback Kid",
    when: (f) => f.activeDays >= 4 && f.totalEvents >= 6 && longestQuietGap(f).days >= 30,
    make: (f) => {
      const gap = longestQuietGap(f);
      return {
        kicker: "Back for more",
        blurb: "A long break did not slow you down. You returned and kept building.",
        proof: "You came back on " + formatDayShort(gap.after) + " after " + gap.days + " quiet days.",
      };
    },
  },
  {
    id: "year-end-closer", title: "Year-End Closer",
    when: (f) => Boolean(f.peakMonth) && f.peakMonth!.month === 12 && activeMonthsOf(f).length >= 2 && f.totalEvents >= 8,
    make: (f) => {
      const peak = f.peakMonth;
      return {
        kicker: "December finisher",
        blurb: "You saved your biggest push for the final month. December was your peak.",
        proof: "December led with " + (peak && peak.credits > 0 ? formatCreditTotal(peak.credits) + " credits and " : "") + compactNumber(peak ? peak.requests : 0) + " " + plural(peak ? peak.requests : 0, personaEventNoun(f)) + ".",
      };
    },
  },
  {
    id: "momentum", title: "Momentum",
    when: (f) => Boolean(f.peakMonth) && f.peakMonth!.month >= 10 && secondHalfWeight(f) > firstHalfWeight(f) * 1.5 && secondHalfWeight(f) > 0 && f.totalEvents >= 8,
    make: (f) => ({
      kicker: "Picking up speed",
      blurb: "Your usage climbed through the year. The second half was much busier than the first.",
      proof: (f.peakMonth ? formatMonthLong(f.peakMonth.month) : "Your final months") + " was your peak month, and the last six months beat the first six.",
    }),
  },
  {
    id: "autumn-surge", title: "Autumn Surge",
    when: (f) => Boolean(f.peakMonth) && f.peakMonth!.month >= 9 && f.peakMonth!.month <= 11 && secondHalfWeight(f) > firstHalfWeight(f) * 1.25 && secondHalfWeight(f) > 0 && f.totalEvents >= 8,
    make: (f) => ({
      kicker: "Fall momentum",
      blurb: "Your year found another gear in the fall. The second half ran hotter than the first.",
      proof: (f.peakMonth ? formatMonthLong(f.peakMonth.month) : "The fall") + " led the way, and the last six months beat the first six.",
    }),
  },
  {
    id: "summer-surge", title: "Summer Surge",
    when: (f) => f.totalEvents >= 10 && activeMonthsOf(f).length >= 3 && seasonShare(f, 6, 8) >= 0.55,
    make: (f) => ({
      kicker: "Long-day builder",
      blurb: "Your busiest stretch came with long days and warm nights. Summer carried your year.",
      proof: "June to August carried " + percentLabel(seasonShare(f, 6, 8)) + "% of your " + shareNounOf(f) + ".",
    }),
  },
  {
    id: "spring-bloom", title: "Spring Bloom",
    when: (f) => f.totalEvents >= 10 && activeMonthsOf(f).length >= 3 && seasonShare(f, 3, 5) >= 0.55,
    make: (f) => ({
      kicker: "Fresh-start builder",
      blurb: "Your year came alive in spring. Most of your activity landed between March and May.",
      proof: "March to May carried " + percentLabel(seasonShare(f, 3, 5)) + "% of your " + shareNounOf(f) + ".",
    }),
  },
  {
    id: "new-year-sprint", title: "New Year Sprint",
    when: (f) => Boolean(f.peakMonth) && f.peakMonth!.month === 1 && monthShare(f, 1) >= 0.35 && activeMonthsOf(f).length >= 2 && f.totalEvents >= 8,
    make: (f) => {
      const peak = f.peakMonth;
      return {
        kicker: "Fast starter",
        blurb: "You came out of the gate fast. January set the pace for the year.",
        proof: "January carried " + percentLabel(monthShare(f, 1)) + "% of your " + shareNounOf(f) + " with " + compactNumber(peak ? peak.requests : 0) + " " + plural(peak ? peak.requests : 0, personaEventNoun(f)) + ".",
      };
    },
  },
  {
    id: "late-bloomer", title: "Late Bloomer",
    when: (f) => Boolean(f.firstActivity) && Number((f.firstActivity || "").slice(5, 7)) >= 9 && activeMonthsOf(f).length >= 2 && f.activeDays >= 4 && f.totalEvents >= 6,
    make: (f) => ({
      kicker: "Second-half starter",
      blurb: "Your year started late and finished strong. The best part came after summer.",
      proof: "Your first call came on " + formatDayShort(f.firstActivity) + ", and you logged " + compactNumber(f.totalEvents) + " " + plural(2, personaEventNoun(f)) + " from there.",
    }),
  },
  {
    id: "season-specialist", title: "Season Specialist",
    when: (f) => activeMonthsOf(f).length >= 2 && activeMonthsOf(f).length <= 3 && f.totalEvents >= 6,
    make: (f) => ({
      kicker: "Focused window",
      blurb: "You go deep in a short season, then step back. Your activity clusters in a few months.",
      proof: "Your activity stayed inside " + joinNames(activeMonthsOf(f).map((month) => formatMonthLong(month.month))) + ".",
    }),
  },
  {
    id: "steady-hand", title: "Steady Hand",
    when: (f) => activeMonthsOf(f).length >= 8 && f.activeDays >= 10 && f.totalEvents >= 12 && maxMonthShareOf(f) <= 1.8 / activeMonthsOf(f).length,
    make: (f) => ({
      kicker: "Even keel",
      blurb: "You kept a steady pace all year. No single month ran away with your usage.",
      proof: "You were active in " + activeMonthsOf(f).length + " months, and no month took more than " + percentLabel(maxMonthShareOf(f)) + "% of your " + shareNounOf(f) + ".",
    }),
  },

  /* Model and format patterns */
  {
    id: "multimedia-maker", title: "Multimedia Maker",
    when: (f) => f.modalities.length >= 4 && f.apiRequests >= 8,
    make: (f) => ({
      kicker: "Cross-format builder",
      blurb: "You mix several formats in one year. No single output type holds all of your ideas.",
      proof: "You worked across " + f.modalities.length + " modalities, including " + f.modalities.slice(0, 3).map((item) => item.label).join(", ") + ".",
    }),
  },
  {
    id: "model-polyglot", title: "Model Polyglot",
    when: (f) => Boolean(f.topModels[0]) && f.modelCount >= 5 && f.topModels[0].share < 0.5 && f.apiRequests >= 8,
    make: (f) => {
      const top = f.topModels[0];
      return {
        kicker: "Many-model fluent",
        blurb: "You speak several model dialects. You like to match each job to a different model.",
        proof: "You used " + f.modelCount + " models in " + compactNumber(f.apiRequests) + " requests; " + (top ? top.name : "Your top model") + " led with " + percentLabel(top ? top.share : 0) + "%.",
      };
    },
  },
  {
    id: "dynamic-duo", title: "Dynamic Duo",
    when: (f) => f.modelCount === 2 && Boolean(f.topModels[0]) && f.topModels[0].share <= 0.75 && f.apiRequests >= 6,
    make: (f) => {
      const top = f.topModels[0];
      const second = f.topModels[1];
      return {
        kicker: "Two-model team",
        blurb: "You run a two-model team. Each one has a clear role in your work.",
        proof: (top ? top.name : "Your top model") + " (" + percentLabel(top ? top.share : 0) + "%) and " + (second ? second.name + " (" + percentLabel(second.share) + "%)" : "your second model") + " split your model " + personaBasisNoun(f) + ".",
      };
    },
  },
  {
    id: "soloist", title: "Soloist",
    when: (f) => f.modelCount === 1 && Boolean(f.topModels[0]) && f.apiRequests >= 6,
    make: (f) => {
      const top = f.topModels[0];
      return {
        kicker: "One model, one focus",
        blurb: "You found your instrument and played it all year. One model did the whole job.",
        proof: (top ? top.name : "Your model") + " carried all " + compactNumber(f.apiRequests) + " model " + plural(f.apiRequests, "request") + " this year.",
      };
    },
  },
  {
    id: "loyalist", title: "Loyalist",
    when: (f) => Boolean(f.topModels[0]) && f.topModels[0].share >= 0.8 && f.apiRequests >= 10 && f.modelCount >= 2,
    make: (f) => {
      const top = f.topModels[0];
      return {
        kicker: "One model, all in",
        blurb: "Once you find a model you trust, you keep coming back to it.",
        proof: (top ? top.name : "Your top model") + " carried " + percentLabel(top ? top.share : 0) + "% of your model " + personaBasisNoun(f) + ".",
      };
    },
  },
  {
    id: "taster", title: "Taster",
    when: (f) => f.modelCount >= 3 && f.apiRequests >= 3 && f.apiRequests <= 6,
    make: (f) => ({
      kicker: "Quick sampler",
      blurb: "You tried a handful of models to see what each one can do. A small tour of the model menu.",
      proof: "You tried " + f.modelCount + " models across " + compactNumber(f.apiRequests) + " requests.",
    }),
  },
  {
    id: "multi-craft", title: "Multi-Craft",
    when: (f) => f.modalities.length >= 3 && f.apiRequests >= 8 && (f.modalities[2]?.share || 0) >= 0.15,
    make: (f) => ({
      kicker: "Three-format builder",
      blurb: "You balance three formats without spreading too thin. Each one gets a real share of your work.",
      proof: "You split " + compactNumber(f.apiRequests) + " requests across " + joinNames(f.modalities.slice(0, 3).map((item) => item.label)) + ".",
    }),
  },
  ...MODALITY_SPECIALISTS.map((spec): PersonaRule => ({
    id: spec.id,
    title: spec.title,
    when: (f) => f.apiRequests >= 5 && f.modalities[0]?.key === spec.key && f.modalities[0].share >= 0.6,
    make: (f) => ({
      kicker: spec.kicker,
      blurb: spec.blurb,
      proof: (f.modalities[0]?.label || modalityLabel(spec.key)) + " made up " + percentLabel(f.modalities[0]?.share || 0) + "% of your model requests.",
    }),
  })),

  /* Fallbacks */
  {
    id: "warm-up", title: "Warm-Up",
    when: (f) => f.totalEvents <= 5,
    make: (f) => ({
      kicker: "Just getting started",
      blurb: "A handful of calls, a clear direction. Your year was a warm-up for bigger things.",
      proof: "You logged " + compactNumber(f.totalEvents) + " " + plural(2, personaEventNoun(f)) + " across " + f.activeDays + " active " + plural(f.activeDays, "day") + (f.topModels[0] ? ", mostly with " + f.topModels[0].name : "") + ".",
    }),
  },
  {
    id: "first-pick", title: "First Pick",
    when: (f) => Boolean(f.topModels[0]) && f.topModels[0].share >= 0.55 && f.apiRequests >= 4,
    make: (f) => {
      const top = f.topModels[0];
      return {
        kicker: "Decisive builder",
        blurb: "You know what you like. One model keeps earning your call.",
        proof: (top ? top.name : "Your top model") + " carried " + percentLabel(top ? top.share : 0) + "% of your model " + personaBasisNoun(f) + ".",
      };
    },
  },
  {
    id: "all-rounder", title: "All-Rounder",
    when: () => true,
    make: (f) => ({
      kicker: "Steady all year",
      blurb: "A bit of everything, spread across the year. A solid, well-rounded year on InferencePort.",
      proof: f.totalEvents > 0
        ? "You logged " + compactNumber(f.totalEvents) + " " + plural(f.totalEvents, personaEventNoun(f)) + (f.modelCount > 0 ? " across " + f.modelCount + " " + plural(f.modelCount, "model") + " and " : " on ") + f.activeDays + " active " + plural(f.activeDays, "day") + "."
        : "You spent " + formatCreditTotal(f.totalCredits) + " credits on InferencePort this year.",
    }),
  },
];

function buildPersona(facts: PersonaFacts): YearPersona | null {
  if (facts.totalCredits <= 0 && facts.totalEvents <= 0) return null;
  const rule = PERSONA_RULES.find((candidate) => candidate.when(facts));
  if (!rule) return null;
  const copy = rule.make(facts);
  return { id: rule.id, title: rule.title, kicker: copy.kicker, blurb: copy.blurb, proof: copy.proof };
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
    modelCount: modelMap.size, topModels, modelShareBasis, modalities, months: monthRows,
    services, units, peakMonth, busiestDay, busiestHour, busiestWeekday, weekendShare, longestStreak,
    firstActivity, dayActivity,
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
