"use client";

import { useEffect, useMemo, useRef, useState } from "react";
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
import { useProximity, useTilt } from "./pointerFx";
import s from "./YearInReviewFun.module.css";

const DAY_MS = 86_400_000;

function dayKeyOf(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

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

/* ---------- Model spectrum ---------- */

export function ModelSpectrum({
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
  const tilt = useTilt<HTMLDivElement>(2);
  const current = models[Math.min(selected, models.length - 1)];
  if (!current) return null;
  const basisLabel = basis === "credits" ? "spend" : "requests";
  const tones = [s.segBlue, s.segGold, s.segGreen, s.segRose, s.segInk];
  return (
    <div
      className={s.spectrumCard + " " + s.tilt}
      ref={tilt.ref}
      onPointerMove={tilt.onPointerMove}
      onPointerLeave={tilt.onPointerLeave}
    >
      <div className={s.cardHead}>
        <strong className={s.cardTitle}>Model {basisLabel}</strong>
        <span className={s.cardMeta}>{totalModelCount} {plural(totalModelCount, "model")} · {year}</span>
      </div>
      <div
        className={s.spectrum}
        role="group"
        aria-label={"Your top models as one bar, each segment sized by share of model " + basisLabel}
      >
        {models.map((model, index) => {
          const active = index === selected;
          return (
            <button
              key={model.name}
              type="button"
              className={s.spectrumSeg + " " + (tones[index % tones.length] || "") + (active ? " " + s.spectrumSegActive : "")}
              style={{ width: Math.max(1.6, model.share * 100) + "%", animationDelay: (index * 90) + "ms" }}
              aria-label={model.name + ": " + percentLabel(model.share) + "% of model " + basisLabel}
              aria-pressed={active}
              onMouseEnter={() => setSelected(index)}
              onFocus={() => setSelected(index)}
              onClick={() => setSelected(index)}
            />
          );
        })}
      </div>
      <p className={s.spectrumScale} aria-hidden="true">
        <span>0%</span>
        <span>25%</span>
        <span>50%</span>
        <span>75%</span>
        <span>100%</span>
      </p>
      <div className={s.spectrumReadout} aria-live="polite">
        <span key={current.name} className={s.spectrumReadoutInner}>
          <span className={s.spectrumRank}>#{selected + 1}</span>
          <strong className={s.spectrumName}>{current.name}</strong>
          <span className={s.spectrumShare}>{percentLabel(current.share)}% of model {basisLabel}</span>
          <span className={s.spectrumMeta}>{compactNumber(current.requests)} {plural(current.requests, "request")} · {formatCreditTotal(current.credits)} credits</span>
        </span>
      </div>
      <ol className={s.spectrumList} aria-label="Your top models">
        {models.map((model, index) => {
          const active = index === selected;
          return (
            <li key={model.name}>
              <button
                type="button"
                className={s.spectrumRow + (active ? " " + s.spectrumRowActive : "")}
                style={{ animationDelay: (360 + index * 70) + "ms" }}
                aria-pressed={active}
                onMouseEnter={() => setSelected(index)}
                onFocus={() => setSelected(index)}
                onClick={() => setSelected(index)}
              >
                <span className={s.spectrumRowRank} aria-hidden="true">{index + 1}</span>
                <span className={s.spectrumRowName}>{model.name}</span>
                <span className={s.spectrumRowShare}>{percentLabel(model.share)}%</span>
                <span className={s.spectrumRowMeta}>{compactNumber(model.requests)} {plural(model.requests, "request")}</span>
                <span className={s.spectrumRowCredits}>{formatCreditTotal(model.credits)} cr</span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/* ---------- Year scrubber ---------- */

export function YearScrubber({
  year,
  days,
  eventNoun,
  cutoff,
  onChange,
}: {
  year: number;
  days: YearDayStat[];
  eventNoun: string;
  cutoff: string | null;
  onChange: (date: string | null) => void;
}) {
  const startMs = Date.UTC(year, 0, 1);
  const totalDays = Math.round((Date.UTC(year + 1, 0, 1) - startMs) / DAY_MS);
  const byDate = useMemo(() => new Map(days.map((day) => [day.date, day])), [days]);
  const prefix = useMemo(() => {
    const credits = new Array<number>(totalDays + 1).fill(0);
    const requests = new Array<number>(totalDays + 1).fill(0);
    let c = 0;
    let r = 0;
    for (let i = 0; i < totalDays; i++) {
      const day = byDate.get(dayKeyOf(startMs + i * DAY_MS));
      if (day) {
        c += day.credits;
        r += day.requests;
      }
      credits[i + 1] = c;
      requests[i + 1] = r;
    }
    return { credits, requests };
  }, [byDate, startMs, totalDays]);

  const dayIndex = cutoff ? Math.round((Date.parse(cutoff + "T00:00:00Z") - startMs) / DAY_MS) + 1 : totalDays;
  const [playing, setPlaying] = useState(false);
  const playFrame = useRef(0);
  const playPos = useRef(0);

  const stopPlaying = () => {
    setPlaying(false);
    if (playFrame.current) cancelAnimationFrame(playFrame.current);
    playFrame.current = 0;
  };
  useEffect(() => stopPlaying, []);

  const togglePlay = () => {
    if (playing) {
      stopPlaying();
      return;
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      onChange(null);
      return;
    }
    playPos.current = cutoff ? Math.max(1, dayIndex) : 1;
    setPlaying(true);
    const step = () => {
      playPos.current = Math.min(totalDays, playPos.current + totalDays / (5.5 * 60));
      const idx = Math.floor(playPos.current);
      onChange(idx >= totalDays ? null : dayKeyOf(startMs + (idx - 1) * DAY_MS));
      if (idx >= totalDays) {
        stopPlaying();
        return;
      }
      playFrame.current = requestAnimationFrame(step);
    };
    playFrame.current = requestAnimationFrame(step);
  };

  const cutoffLabel = cutoff ? formatDayShort(cutoff) : formatDayShort(dayKeyOf(startMs + (totalDays - 1) * DAY_MS));
  return (
    <div className={s.scrubCard}>
      <div className={s.cardHead}>
        <strong className={s.cardTitle}>Scrub your year</strong>
        <span className={s.cardMeta}>cumulative · UTC</span>
      </div>
      <div className={s.scrubRow}>
        <button type="button" className={s.scrubPlay} onClick={togglePlay} aria-pressed={playing}>
          {playing ? "Pause" : "Play"}
        </button>
        <input
          type="range"
          className={s.scrubRange}
          min={1}
          max={totalDays}
          value={dayIndex}
          aria-label="Day of the year"
          aria-valuetext={cutoffLabel}
          style={{ ["--fill" as string]: ((dayIndex / totalDays) * 100).toFixed(1) + "%" }}
          onChange={(event) => {
            stopPlaying();
            const idx = Number(event.target.value);
            onChange(idx >= totalDays ? null : dayKeyOf(startMs + (idx - 1) * DAY_MS));
          }}
        />
      </div>
      <div className={s.scrubReadout} aria-live="polite">
        <span key={dayIndex} className={s.scrubValue}>
          <strong>{cutoff ? cutoffLabel : "Full year"}</strong>
          <span>{formatCreditTotal(prefix.credits[dayIndex])} credits</span>
          <span>{compactNumber(prefix.requests[dayIndex])} {plural(prefix.requests[dayIndex], eventNoun)}</span>
          <span>day {dayIndex} of {totalDays}</span>
        </span>
      </div>
    </div>
  );
}

/* ---------- Day calendar ---------- */

export function DayCalendar({
  year,
  days,
  busiestDay,
  eventNoun,
  cutoff = null,
}: {
  year: number;
  days: YearDayStat[];
  busiestDay: YearInReview["busiestDay"];
  eventNoun: string;
  cutoff?: string | null;
}) {
  const calendar = useMemo(() => buildYearCalendar(year, days), [year, days]);
  const byDate = useMemo(() => new Map(days.map((day) => [day.date, day])), [days]);
  const fallbackDate = days.length ? days[days.length - 1].date : null;
  const initialDate = busiestDay && byDate.has(busiestDay.date) ? busiestDay.date : fallbackDate;
  const [selectedDate, setSelectedDate] = useState<string | null>(initialDate);
  const [cross, setCross] = useState<{ w: number; d: number } | null>(null);
  const tilt = useTilt<HTMLDivElement>(1.1);
  const dock = useProximity<HTMLDivElement>("button", 80);
  const selectedDay = (selectedDate ? byDate.get(selectedDate) : undefined) || days[days.length - 1] || null;
  const cutoffMs = cutoff ? Date.parse(cutoff + "T00:00:00Z") : null;
  const startMs = Date.UTC(year, 0, 1);
  const startWeekday = (new Date(startMs).getUTCDay() + 6) % 7;
  const isFuture = (weekIndex: number, dayIndex: number): boolean => {
    if (cutoffMs === null) return false;
    const offset = weekIndex * 7 + dayIndex - startWeekday;
    return offset >= 0 && startMs + offset * DAY_MS > cutoffMs;
  };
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
    <div
      className={s.calendarCard + " " + s.tilt}
      ref={tilt.ref}
      onPointerMove={tilt.onPointerMove}
      onPointerLeave={tilt.onPointerLeave}
    >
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
              ref={dock}
              aria-label={"Active days in " + year + " in UTC"}
              style={{ gridTemplateColumns: "repeat(" + calendar.weeks.length + ", 12px)" }}
              data-cross={cross ? "1" : undefined}
              onPointerLeave={() => setCross(null)}
            >
              {calendar.weeks.flatMap((week, weekIndex) =>
                week.map((cell, dayIndex) => {
                  const key = weekIndex + "-" + dayIndex;
                  const future = isFuture(weekIndex, dayIndex) ? " " + s.dayFuture : "";
                  if (cell === undefined) return <span key={key} className={s.dayEmpty} aria-hidden="true" />;
                  if (cell === null) return <span key={key} className={s.dayCell + " " + s.dayOff + future} aria-hidden="true" />;
                  const active = selectedDay?.date === cell.date;
                  const busy = busiestDay?.date === cell.date;
                  const crossRow = cross?.d === dayIndex && !active;
                  const crossCol = cross?.w === weekIndex && !active;
                  const className = s.dayCell + " " + (levelClasses[levelFor(cell)] || s.dayL1)
                    + (busy ? " " + s.dayBusy : "") + (active ? " " + s.daySelected : "")
                    + (crossRow ? " " + s.crossRow : "") + (crossCol ? " " + s.crossCol : "") + future;
                  const focusCell = () => {
                    setSelectedDate(cell.date);
                    setCross({ w: weekIndex, d: dayIndex });
                  };
                  return (
                    <button
                      key={key}
                      type="button"
                      className={className}
                      aria-label={fullDateLabel(cell.date) + ": " + formatCreditTotal(cell.credits) + " credits, " + compactNumber(cell.requests) + " " + plural(cell.requests, eventNoun)}
                      aria-pressed={active}
                      onMouseEnter={focusCell}
                      onFocus={focusCell}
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

/* ---------- Year records ---------- */

interface RecordRow {
  key: string;
  label: string;
  value: string;
  note: string;
}

export function YearRecords({ data }: { data: YearInReview }) {
  const eventNoun = usageEventNoun(data.totals);
  const tilt = useTilt<HTMLElement>(1.6);
  const rows: RecordRow[] = [];
  if (data.firstActivity) {
    rows.push({
      key: "first",
      label: "First call",
      value: formatDayShort(data.firstActivity),
      note: "First logged activity in " + data.year,
    });
  }
  if (data.longestStreak) {
    rows.push({
      key: "streak",
      label: "Longest streak",
      value: data.longestStreak.days + " " + plural(data.longestStreak.days, "day"),
      note: formatDayShort(data.longestStreak.start) + " – " + formatDayShort(data.longestStreak.end),
    });
  }
  if (data.busiestDay) {
    rows.push({
      key: "big-day",
      label: "Biggest day",
      value: formatDayShort(data.busiestDay.date),
      note: formatCreditTotal(data.busiestDay.credits) + " credits · " + compactNumber(data.busiestDay.requests) + " " + plural(data.busiestDay.requests, eventNoun),
    });
  }
  if (data.busiestHour) {
    rows.push({
      key: "peak-hour",
      label: "Peak hour",
      value: formatHour(data.busiestHour.hour) + " UTC",
      note: percentLabel(data.busiestHour.share) + "% of " + plural(2, eventNoun),
    });
  } else if (data.biggestCharge) {
    rows.push({
      key: "biggest-charge",
      label: "Biggest charge",
      value: formatCreditTotal(data.biggestCharge.credits) + " credits",
      note: data.biggestCharge.label,
    });
  }
  if (!rows.length) return null;
  return (
    <section
      className={s.recordsCard + " " + s.tilt}
      aria-label="Year records"
      ref={tilt.ref}
      onPointerMove={tilt.onPointerMove}
      onPointerLeave={tilt.onPointerLeave}
    >
      <div className={s.recordsHead}>
        <strong className={s.cardTitle}>Records</strong>
        <span className={s.cardMeta}>{data.year}</span>
      </div>
      <dl className={s.recordsList}>
        {rows.map((row, index) => (
          <div key={row.key} className={s.recordRow} style={{ animationDelay: (index * 80) + "ms" }}>
            <dt>{row.label}</dt>
            <dd>
              <strong>{row.value}</strong>
              <span>{row.note}</span>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}