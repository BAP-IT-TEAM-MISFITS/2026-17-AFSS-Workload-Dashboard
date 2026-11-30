"use client";

import { useEffect, useMemo, useState } from "react";
import { query } from "../lib/clientQuery";
import { addMonths, calendarWeeks, DAY_ALLOWANCE, freeWeekdays, monthsFrom, summarizeDay, type DaySummary } from "../lib/calendarMath";
import type { WorkforceSnapshot } from "../lib/workforceTypes";

const MONTHS_SHOWN = 5; // last month, this month + the next three
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const sydneyToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const monthLabel = (month: string, style: "long" | "short" = "long") => new Date(`${month}-01T00:00:00`).toLocaleDateString("en-AU", { month: style, year: "numeric" });
const dayLabel = (date: string) => new Date(`${date}T00:00:00`).toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const h = (n: number) => `${n.toLocaleString("en-AU", { maximumFractionDigits: 2 })} h`;
const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

type Holiday = { date: string; name?: string; localName?: string };
const snapshotCache = new Map<string, WorkforceSnapshot>();
const holidayCache = new Map<string, Holiday[]>();

const STATUS_TEXT: Record<DaySummary["status"], string> = {
  weekend: "", holiday: "Public holiday", free: "Free", partial: "Part booked", full: "Fully booked", over: "Overbooked",
};

// Leave-planning calendar: pick an auditor to see booked hours per day for
// last month, this month and the next three. Read-only; uses the same capacity data.
export default function AuditorCalendar() {
  const today = sydneyToday();
  const thisMonth = today.slice(0, 7);
  const months = useMemo(() => monthsFrom(addMonths(thisMonth, -1), MONTHS_SHOWN), [thisMonth]);
  const [month, setMonth] = useState(thisMonth);
  const [auditor, setAuditor] = useState("");
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState("");

  // Load the visible month first, then the other months quietly in order.
  useEffect(() => {
    let cancelled = false;
    async function loadMonth(m: string, visible: boolean) {
      if (!snapshotCache.has(m)) {
        if (visible) setLoading(m);
        const r = await query(`/api/workforce?month=${m}`);
        const body = await r.json();
        if (!r.ok) throw new Error(body.error ?? "Unable to retrieve schedules");
        snapshotCache.set(m, body);
      }
      if (!holidayCache.has(m)) {
        const [y, mm] = m.split("-").map(Number);
        try { const r = await query(`/api/public-holidays?year=${y}&month=${mm}`); holidayCache.set(m, r.ok ? await r.json() : []); }
        catch { holidayCache.set(m, []); }
      }
      if (!cancelled) setVersion(v => v + 1);
    }
    (async () => {
      setError("");
      try { await loadMonth(month, true); }
      catch (e) { if (!cancelled) setError(e instanceof Error ? e.message : "Unable to retrieve schedules"); }
      finally { if (!cancelled) setLoading(null); }
      for (const m of months) if (m !== month && !cancelled) { try { await loadMonth(m, false); } catch { /* retried when opened */ } }
    })();
    return () => { cancelled = true; };
  }, [month, months]);

  const snapshot = snapshotCache.get(month) ?? null;
  const holidays = useMemo(() => holidayCache.get(month) ?? [], [month, version]);
  const holidaySet = useMemo(() => new Set(holidays.map(x => x.date)), [holidays]);
  const auditors = useMemo(() => {
    const names = new Map<string, string>();
    for (const m of months) for (const p of snapshotCache.get(m)?.people ?? []) names.set(p.key, p.name);
    return [...names].sort((a, b) => a[1].localeCompare(b[1]));
  }, [months, version]);
  const person = snapshot?.people.find(p => p.key === auditor) ?? null;
  const allocations = useMemo(() => person?.allocations ?? [], [person]);
  const weeks = useMemo(() => calendarWeeks(month), [month]);
  const free = useMemo(() => auditor && snapshot ? freeWeekdays(month, allocations, holidaySet).filter(d => month < thisMonth || d >= today) : [], [auditor, snapshot, month, allocations, holidaySet, today]);
  const monthBooked = allocations.reduce((s, a) => s + (a.hours ?? 0), 0);
  const detail = selectedDay && auditor ? summarizeDay(selectedDay, allocations, holidaySet) : null;
  const holidayName = (d: string) => { const x = holidays.find(item => item.date === d); return x ? (x.localName || x.name || "Public holiday") : ""; };

  return <section className="application-panel auditor-calendar" aria-labelledby="auditor-calendar-title">
    <div className="panel-heading"><div><h2 id="auditor-calendar-title">Auditor calendar</h2></div><span className="workforce-count">{monthLabel(months[0], "short")} – {monthLabel(months[months.length - 1], "short")}</span></div>
    <p className="workforce-explanation">Choose an auditor to see booked hours on each day, from last month to three months ahead. Use it to check free days before approving leave.</p>

    <div className="cal-controls">
      <label>Auditor
        <select value={auditor} onChange={e => { setAuditor(e.target.value); setSelectedDay(null); }}>
          <option value="">Select an auditor</option>
          {auditors.map(([key, name]) => <option key={key} value={key}>{name}</option>)}
        </select>
      </label>
      <div className="cal-months" role="tablist" aria-label="Month">
        {months.map(m => <button key={m} type="button" role="tab" aria-selected={m === month} className={m === month ? "is-active" : ""} onClick={() => { setMonth(m); setSelectedDay(null); }}>{monthLabel(m, "short")}</button>)}
      </div>
    </div>

    {auditor && person && <div className="cal-summary" role="status">
      <strong>{person.name}</strong>
      <span>{h(monthBooked)} booked in {monthLabel(month)}</span>
      <span>{free.length} free weekday{free.length === 1 ? "" : "s"} {month === thisMonth ? "left this month" : month < thisMonth ? "that month" : "this month"}</span>
    </div>}
    {auditor && snapshot && !person && <div className="cal-summary" role="status">No schedule data for this auditor in {monthLabel(month)}.</div>}
    {loading === month && <div className="cal-loading" role="status">Loading {monthLabel(month)} schedules from Simpro. The first load can take up to a minute…</div>}
    {error && <div className="workforce-warning" role="alert">{error}</div>}

    <div className="cal-scroll">
      <table className={`cal-grid ${auditor ? "has-auditor" : "is-blank"}`}>
        <caption className="sr-only">{monthLabel(month)}{person ? ` bookings for ${person.name}` : ""}</caption>
        <thead><tr>{WEEKDAYS.map(d => <th key={d} scope="col">{d}</th>)}</tr></thead>
        <tbody>{weeks.map((week, i) => <tr key={i}>{week.map((d, j) => {
          if (!d) return <td key={j} className="cal-empty" />;
          const s = summarizeDay(d, allocations, holidaySet);
          const hol = holidayName(d);
          const cls = ["cal-day", `is-${s.status}`, d === today ? "is-today" : "", d < today ? "is-past" : "", d === selectedDay ? "is-selected" : ""].filter(Boolean).join(" ");
          const showData = !!auditor && !!person;
          return <td key={j} className={showData ? cls : `cal-day ${s.status === "weekend" ? "is-weekend" : ""} ${hol ? "is-holiday" : ""} ${d === today ? "is-today" : ""} ${d < today ? "is-past" : ""}`}>
            <button type="button" disabled={!showData} onClick={() => setSelectedDay(d === selectedDay ? null : d)} aria-pressed={d === selectedDay}
              aria-label={`${dayLabel(d)}${showData ? `: ${s.status === "weekend" ? "weekend" : `${h(s.hours)} booked, ${STATUS_TEXT[s.status]}`}` : ""}${hol ? `, ${hol}` : ""}`}>
              <span className="cal-date">{Number(d.slice(8))}</span>
              {hol && <span className="cal-holiday">{hol}</span>}
              {showData && s.status !== "weekend" && <>
                <span className="cal-hours">{s.hours ? h(s.hours) : s.status === "holiday" ? "" : "0 h"}</span>
                <span className="cal-bar" aria-hidden="true"><span style={{ width: `${Math.min(100, (s.hours / DAY_ALLOWANCE) * 100)}%` }} /></span>
                <span className="cal-status">{s.unknownHours ? "Hours unknown" : STATUS_TEXT[s.status]}</span>
              </>}
              {showData && s.status === "weekend" && s.hours > 0 && <span className="cal-hours">{h(s.hours)}</span>}
            </button>
          </td>;
        })}</tr>)}</tbody>
      </table>
    </div>

    {auditor && <ul className="cal-legend" aria-label="Legend">
      <li><i className="is-free" />Free (0 h)</li><li><i className="is-partial" />Part booked</li><li><i className="is-full" />Fully booked (8 h)</li><li><i className="is-over" />Overbooked</li><li><i className="is-holiday" />Public holiday</li>
    </ul>}

    {detail && <div className="cal-detail" aria-live="polite">
      <div className="cal-detail-head"><h3>{dayLabel(detail.date)}</h3><span>{h(detail.hours)} booked{detail.activityHours ? ` · ${h(detail.jobHours)} jobs, ${h(detail.activityHours)} activities` : ""}</span></div>
      {detail.items.length ? <ul>{detail.items.map(a => <li key={a.key}>
        <span className={`allocation-type ${a.type === "job" ? "is-job" : ""}`}>{a.jobId ? `Job #${a.jobId}` : a.type}</span>
        <div><strong>{a.title || a.reference}</strong><p>{[a.customer, a.site].filter(Boolean).join(" · ")}</p></div>
        <div className="allocation-time"><strong>{a.hours == null ? "Hours unknown" : h(a.hours)}</strong><small>{a.intervals.length ? a.intervals.map(([s, e]) => `${clock(s)}–${clock(e)}`).join(", ") : "Times not available"}</small></div>
      </li>)}</ul> : <p>No bookings on this day.</p>}
    </div>}
    <p className="cal-note">Booked hours are Simpro schedules (jobs and activities such as leave), excluding DATACOM. Overlapping bookings are added together. Public holidays are NSW.</p>
  </section>;
}
