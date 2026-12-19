"use client";

import { useMemo, useState } from "react";
import Icon, { type IconName } from "../Icon";
import {
  buildYearCalendar,
  compactNumber,
  formatCreditTotal,
  formatDayShort,
  formatHour,
  formatMonthLong,
  percentLabel,
  plural,
  usageEventNoun,
  type YearDayStat,
  type YearInReview,
  type YearModelStat,
} from "../../lib/yearInReview";
import s from "./YearInReviewFun.module.css";

const WEEKDAY_INITIALS = ["M", "T", "W", "T", "F", "S", "S"];
const WEEKDAYS_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function fullDateLabel(date: string): string {
  const month = Number(date.slice(5, 7));
  const day = Number(date.slice(8, 10));
  const year = date.slice(0, 4);
  const ms = Date.parse(date + "T00:00:00Z");
  const weekday = Number.isFinite(ms) ? WEEKDAYS_LONG[new Date(ms).getUTCDay()] : "";
  return (weekday ? weekday + ", " : "") + formatMonthLong(month) + " " + day + ", " + year;
}

/* ---------- Model orbit ---------- */

const PLANET_LOOKS = [
  { tone: s.planetOcean, variant: s.vSwirl, ring: false, moon: true },
  { tone: s.planetGold, variant: s.vBands, ring: true, moon: false },
  { tone: s.planetGreen, variant: s.vTerra, ring: false, moon: true },
  { tone: s.planetRose, variant: s.vCraters, ring: false, moon: false },
  { tone: s.planetIce, variant: s.vIce, ring: true, moon: true },
];

export function ModelOrbit({
  models,
  basis,
  year,
  totalModelCount,
}: {
  models: YearModelStat[];
  basis: YearInReview["modelShareBasis"];
  year: number;
  totalModelCount: number;
}) {
  const [selected, setSelected] = useState(0);
  const topShare = Math.max(0.0001, ...models.map((model) => model.share));
  const currentIndex = Math.min(selected, models.length - 1);
  const current = models[currentIndex];
  if (!current) return null;
  const basisLabel = basis === "credits" ? "spend" : "requests";
  const currentLook = PLANET_LOOKS[currentIndex % PLANET_LOOKS.length];
  const positions = models.map((_, index) => {
    const angle = (-90 + (360 / models.length) * index) * (Math.PI / 180);
    return { left: 50 + Math.cos(angle) * 38, top: 50 + Math.sin(angle) * 26 };
  });
  const currentPosition = positions[currentIndex] || { left: 50, top: 50 };
  const meta = models.length < totalModelCount
    ? "Top " + models.length + " of " + totalModelCount + " models"
    : totalModelCount + " " + plural(totalModelCount, "model");
  return (
    <div className={s.orbitCard}>
      <div className={s.cardHead}>
        <strong className={s.cardTitle}>Model system</strong>
        <span className={s.cardMeta}>{meta} · {year}</span>
      </div>
      <div className={s.orbitWrap}>
        <div className={s.orbitViewport}>
          <span className={s.shootingStar + " " + s.shootingStarA} aria-hidden="true" />
          <span className={s.shootingStar + " " + s.shootingStarB} aria-hidden="true" />
          <div
            className={s.orbitStage}
            role="group"
            aria-label={"Your top models as planets, sized by share of model " + basisLabel}
          >
            <svg className={s.orbitSvg} viewBox="0 0 100 100" aria-hidden="true">
              <ellipse cx="50" cy="50" rx="44" ry="30" className={s.orbitPathSoft} />
              <ellipse cx="50" cy="50" rx="38" ry="26" className={s.orbitPathMain} />
              <ellipse cx="50" cy="50" rx="34" ry="20" className={s.orbitPathTilt} transform="rotate(58 50 50)" />
              <ellipse cx="50" cy="50" rx="34" ry="20" className={s.orbitPathTiltAlt} transform="rotate(-58 50 50)" />
              <line x1="50" y1="50" x2={currentPosition.left} y2={currentPosition.top} className={s.orbitBeam} />
            </svg>
            <div className={s.sun} aria-hidden="true">
              <span className={s.sunCorona} />
              <span className={s.sunCore}>
                <span className={s.sunYou}>YOU</span>
                <span className={s.sunYear}>{year}</span>
              </span>
            </div>
            {models.map((model, index) => {
              const position = positions[index];
              const size = 34 + Math.round(Math.max(0, Math.min(1, model.share / topShare)) * 20);
              const active = index === currentIndex;
              const look = PLANET_LOOKS[index % PLANET_LOOKS.length];
              return (
                <button
                  key={model.name}
                  type="button"
                  className={s.planet + " " + look.tone + " " + look.variant + (active ? " " + s.planetActive : "")}
                  style={{ left: position.left + "%", top: position.top + "%", width: size + "px", height: size + "px" }}
                  aria-label={"Planet " + (index + 1) + ": " + model.name + ", " + percentLabel(model.share) + "% of model " + basisLabel}
                  aria-pressed={active}
                  onMouseEnter={() => setSelected(index)}
                  onFocus={() => setSelected(index)}
                  onClick={() => setSelected(index)}
                >
                  <span className={s.planetFloat} style={{ animationDelay: (index * -1.15) + "s" }}>
                    <span className={s.planetHalo} aria-hidden="true" />
                    {look.ring && <span className={s.planetRingBack} aria-hidden="true" />}
                    <span className={s.planetBody} aria-hidden="true">
                      <span className={s.planetTexture} />
                    </span>
                    {look.ring && <span className={s.planetRingFront} aria-hidden="true" />}
                    {look.moon && <span className={s.planetMoon} aria-hidden="true" />}
                    <span className={s.planetBadge} aria-hidden="true">{index + 1}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
      <div className={s.orbitReadout} aria-live="polite">
        <div className={s.orbitReadoutTop}>
          <span className={s.orbitRank}>
            <span className={s.orbitRankDot + " " + currentLook.tone} aria-hidden="true" />
            #{currentIndex + 1}
          </span>
          <strong className={s.orbitName}>{current.name}</strong>
          <span className={s.orbitShare}>{percentLabel(current.share)}%</span>
        </div>
        <div className={s.orbitTrack} aria-hidden="true">
          <span className={s.orbitFill} style={{ width: Math.max(4, Math.round(current.share * 100)) + "%" }} />
        </div>
        <p className={s.orbitMeta}>
          {compactNumber(current.requests)} {plural(current.requests, "request")} · {formatCreditTotal(current.credits)} credits · share of model {basisLabel}
        </p>
      </div>
      <p className={s.orbitHint}>Hover, tap or Tab to visit a planet. Bigger planets took a bigger share of your model {basisLabel}.</p>
    </div>
  );
}

/* ---------- Day calendar ---------- */

export function DayCalendar({
  year,
  days,
  busiestDay,
  eventNoun,
}: {
  year: number;
  days: YearDayStat[];
  busiestDay: YearInReview["busiestDay"];
  eventNoun: string;
}) {
  const calendar = useMemo(() => buildYearCalendar(year, days), [year, days]);
  const byDate = useMemo(() => new Map(days.map((day) => [day.date, day])), [days]);
  const fallbackDate = days.length ? days[days.length - 1].date : null;
  const initialDate = busiestDay && byDate.has(busiestDay.date) ? busiestDay.date : fallbackDate;
  const [selectedDate, setSelectedDate] = useState<string | null>(initialDate);
  const selectedDay = (selectedDate ? byDate.get(selectedDate) : undefined) || days[days.length - 1] || null;
  const selectedIsBusiest = Boolean(selectedDay && busiestDay && selectedDay.date === busiestDay.date);
  const useCredits = days.length > 0 && days.every((day) => day.requests <= 0);
  const maxValue = Math.max(0, ...days.map((day) => (useCredits ? day.credits : day.requests)));
  const levelFor = (day: YearDayStat): number => {
    const value = useCredits ? day.credits : day.requests;
    if (value <= 0) return 1;
    const ratio = maxValue > 0 ? value / maxValue : 0;
    if (ratio <= 0.25) return 1;
    if (ratio <= 0.5) return 2;
    if (ratio <= 0.75) return 3;
    return 4;
  };
  const levelClasses = [s.dayOff, s.dayL1, s.dayL2, s.dayL3, s.dayL4];
  return (
    <div className={s.calendarCard}>
      <div className={s.calendarHead}>
        <div className={s.calendarTitleWrap}>
          <strong className={s.cardTitle}>Your year, day by day</strong>
          <span className={s.cardMeta}>{days.length} active {plural(days.length, "day")} · UTC</span>
        </div>
        <div className={s.legend} aria-hidden="true">
          <span>Less</span>
          <span className={s.legendCell + " " + s.dayOff} />
          <span className={s.legendCell + " " + s.dayL1} />
          <span className={s.legendCell + " " + s.dayL2} />
          <span className={s.legendCell + " " + s.dayL3} />
          <span className={s.legendCell + " " + s.dayL4} />
          <span>More</span>
        </div>
      </div>
      <div className={s.calendarScroll}>
        <div className={s.calendarInner}>
          <div className={s.monthRow} aria-hidden="true">
            <span className={s.weekdaySpacer} />
            <div className={s.monthTrack} style={{ gridTemplateColumns: "repeat(" + calendar.weeks.length + ", 12px)" }}>
              {calendar.months.map((month) => (
                <span key={month.label} className={s.monthTick} style={{ gridColumn: month.week + 1 }}>{month.label}</span>
              ))}
            </div>
          </div>
          <div className={s.calendarBody}>
            <div className={s.weekdayCol} aria-hidden="true">
              {WEEKDAY_INITIALS.map((label, index) => <span key={index}>{label}</span>)}
            </div>
            <div
              className={s.dayGrid}
              role="group"
              aria-label={"Active days in " + year + " in UTC"}
              style={{ gridTemplateColumns: "repeat(" + calendar.weeks.length + ", 12px)" }}
            >
              {calendar.weeks.flatMap((week, weekIndex) =>
                week.map((cell, dayIndex) => {
                  const key = weekIndex + "-" + dayIndex;
                  if (cell === undefined) return <span key={key} className={s.dayEmpty} aria-hidden="true" />;
                  if (cell === null) return <span key={key} className={s.dayCell + " " + s.dayOff} aria-hidden="true" />;
                  const active = selectedDay?.date === cell.date;
                  const busy = busiestDay?.date === cell.date;
                  const className = s.dayCell + " " + (levelClasses[levelFor(cell)] || s.dayL1) + (busy ? " " + s.dayBusy : "") + (active ? " " + s.daySelected : "");
                  return (
                    <button
                      key={key}
                      type="button"
                      className={className}
                      aria-label={fullDateLabel(cell.date) + ": " + formatCreditTotal(cell.credits) + " credits, " + compactNumber(cell.requests) + " " + plural(cell.requests, eventNoun)}
                      aria-pressed={active}
                      onMouseEnter={() => setSelectedDate(cell.date)}
                      onFocus={() => setSelectedDate(cell.date)}
                      onClick={() => setSelectedDate(cell.date)}
                    />
                  );
                }),
              )}
            </div>
          </div>
        </div>
      </div>
      <div className={s.calendarFoot} aria-live="polite">
        {selectedDay ? (
          <>
            <div className={s.calendarSelectedTop}>
              <strong>{fullDateLabel(selectedDay.date)}</strong>
              {selectedIsBusiest && <span className={s.busyBadge}>Busiest day</span>}
            </div>
            <p className={s.calendarSelectedMeta}>
              {formatCreditTotal(selectedDay.credits)} credits · {compactNumber(selectedDay.requests)} {plural(selectedDay.requests, eventNoun)}
            </p>
          </>
        ) : (
          <p className={s.calendarSelectedMeta}>No active days in {year}.</p>
        )}
        <p className={s.calendarScrollHint}>Scroll sideways to see the rest of the year.</p>
      </div>
    </div>
  );
}

/* ---------- Stamp shelf ---------- */

interface Stamp {
  key: string;
  label: string;
  value: string;
  note: string;
  icon: IconName;
  tone: string;
}

export function StampShelf({ data }: { data: YearInReview }) {
  const eventNoun = usageEventNoun(data.totals);
  const stamps: Stamp[] = [];
  if (data.firstActivity) {
    stamps.push({
      key: "first",
      label: "First call",
      value: formatDayShort(data.firstActivity),
      note: "First logged activity in " + data.year,
      icon: "sparkle",
      tone: s.stampGold,
    });
  }
  if (data.longestStreak) {
    stamps.push({
      key: "streak",
      label: "Longest streak",
      value: data.longestStreak.days + " " + plural(data.longestStreak.days, "day"),
      note: formatDayShort(data.longestStreak.start) + " – " + formatDayShort(data.longestStreak.end),
      icon: "medal",
      tone: s.stampBlue,
    });
  }
  if (data.busiestDay) {
    stamps.push({
      key: "big-day",
      label: "Biggest day",
      value: formatDayShort(data.busiestDay.date),
      note: formatCreditTotal(data.busiestDay.credits) + " credits · " + compactNumber(data.busiestDay.requests) + " " + plural(data.busiestDay.requests, eventNoun),
      icon: "sun",
      tone: s.stampGreen,
    });
  }
  if (data.busiestHour) {
    stamps.push({
      key: "peak-hour",
      label: "Peak hour",
      value: formatHour(data.busiestHour.hour) + " UTC",
      note: percentLabel(data.busiestHour.share) + "% of " + plural(2, eventNoun),
      icon: "moon",
      tone: s.stampRose,
    });
  } else if (data.biggestCharge) {
    stamps.push({
      key: "biggest-charge",
      label: "Biggest charge",
      value: formatCreditTotal(data.biggestCharge.credits) + " cr",
      note: data.biggestCharge.label,
      icon: "medal",
      tone: s.stampRose,
    });
  }
  if (!stamps.length) return null;
  return (
    <section className={s.stampShelf} aria-label="Earned stamps">
      <div className={s.stampHead}>
        <strong className={s.cardTitle}>Earned stamps</strong>
        <span className={s.cardMeta}>{stamps.length} {plural(stamps.length, "moment")} from {data.year}</span>
      </div>
      <ul className={s.stampGrid}>
        {stamps.map((stamp, index) => (
          <li key={stamp.key} className={s.stamp + (index % 2 === 1 ? " " + s.stampAlt : "")}>
            <div className={s.stampTop}>
              <span>InferencePort Post</span>
              <span>{data.year}</span>
            </div>
            <div className={s.stampIconRow}>
              <span className={s.stampIcon + " " + stamp.tone} aria-hidden="true"><Icon name={stamp.icon} size={18} /></span>
              <span className={s.stampLabel}>{stamp.label}</span>
            </div>
            <strong className={s.stampValue}>{stamp.value}</strong>
            <span className={s.stampNote}>{stamp.note}</span>
            <span className={s.stampEarned} aria-hidden="true">Earned</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
