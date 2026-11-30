"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Sparks from "./Sparks";
import AuditorCalendar from "./AuditorCalendar";
import RefreshCountdown from "./RefreshCountdown";
import { query } from "../lib/clientQuery";
import { addMonths } from "../lib/calendarMath";
import type { WorkforceRow, WorkforceSnapshot } from "../lib/workforceTypes";

function thisMonth() { return new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()).slice(0, 7); }
const hours = (value: number | null) => value === null ? "Not available" : `${value.toLocaleString("en-AU", { maximumFractionDigits: 2 })} h`;
const snapshots = new Map<string, WorkforceSnapshot>();
const clock = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

export default function WorkforceDayView({ embedded = false }: { embedded?: boolean }) {
  const [date, setDate] = useState(thisMonth);
  const [followToday, setFollowToday] = useState(true);
  const [snapshot, setSnapshot] = useState<WorkforceSnapshot | null>(() => snapshots.get(thisMonth()) ?? null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [company, setCompany] = useState("all");
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState("all");
  const [scheduledOnly, setScheduledOnly] = useState(false);
  const [page, setPage] = useState(0);
  const [expanded, setExpanded] = useState<string | null>(null);
  const refreshAction = useRef<((force?: boolean) => Promise<void>) | null>(null);

  useEffect(() => {
    let cancelled = false;
    let busy = false;
    async function refresh(force = false) {
      if (busy || document.visibilityState === "hidden") return;
      busy = true;
      setLoading(true);
      try {
        const response = await query(`/api/workforce?month=${date}${force ? "&force=1" : ""}`);
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? "Unable to retrieve the workforce");
        if (snapshots.size >= 14) snapshots.delete(snapshots.keys().next().value!);
        snapshots.set(date, result);
        if (!cancelled) { setSnapshot(result); setError(result.stale ? result.error ?? "The source snapshot is outdated." : ""); }
      } catch (failure) {
        if (!cancelled) setError(failure instanceof Error ? failure.message : "Unable to refresh the workforce");
      } finally { busy = false; if (!cancelled) setLoading(false); }
    }
    const onVisible = () => { if (document.visibilityState === "visible") void refresh(); };
    refreshAction.current = refresh;
    void refresh();
    const timer = setInterval(() => {
      if (followToday && thisMonth() !== date) { setDate(thisMonth()); setPage(0); }
      else void refresh();
    }, 60_000);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onVisible);
    return () => { cancelled = true; refreshAction.current = null; clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); window.removeEventListener("online", onVisible); };
  }, [date, followToday]);

  // Keep month snapshots separate while a newly selected month loads.
  const current = snapshot?.month === date ? snapshot : snapshots.get(date) ?? null;
  const people = useMemo(() => (current?.people ?? []).filter(person =>
    (company === "all" || person.companies.includes(Number(company))) &&
    (kind === "all" || person.type === kind) &&
    (!scheduledOnly || person.allocations.length > 0) &&
    `${person.name} ${person.position} ${person.id}`.toLowerCase().includes(search.toLowerCase())
  ), [current, company, kind, scheduledOnly, search]);
  const total = (field: "allocatedHours" | "remainingHours") => people.reduce((sum, person) => sum + (person[field] ?? 0), 0);
  const unknownFree = people.filter(person => person.remainingHours == null).length;
  const unknownAllocated = people.filter(person => person.allocatedHours === null).length;
  const pages = Math.max(1, Math.ceil(people.length / 50));
  const activePage = Math.min(page, pages - 1);
  const visible = people.slice(activePage * 50, activePage * 50 + 50);
  const updateFilter = (action: () => void) => { action(); setPage(0); };
  const companyName = (id: number) => current?.companies.find(item => item.id === id)?.name ?? String(id);
  const timestamp = (value: number) => new Date(value).toLocaleString("en-AU", { timeZone: current?.timezone ?? "Australia/Sydney", dateStyle: "medium", timeStyle: "short" });
  const Title = embedded ? "h2" : "h1";

  return <div className={`dashboard-workspace workforce-workspace ${embedded ? "embedded-workforce" : ""}`}>
    <header className="page-introduction"><div><Title>Monthly auditor capacity</Title><p>Monthly schedules for Muhammad Soban, Ryan Gordon and Josh Roger. Based on 8 hours per weekday, excluding DATACOM bookings.</p></div><div className="intro-badges"><span className="connected-badge">Automatic sync</span>{current && !current.archived && <RefreshCountdown snapshotAt={new Date(current.fetchedAt)} windowMs={(current?.refreshSeconds ?? 60) * 1000} onDue={() => void refreshAction.current?.()} />}</div></header>
    <div className="workforce-toolbar application-panel">
      <div className="workforce-period-controls">
      <label>Schedule month<input type="month" value={date} onChange={event => { if (event.target.value) { setDate(event.target.value); setFollowToday(false); setPage(0); } }} /></label>
      <button type="button" onClick={() => { setDate(addMonths(thisMonth(), -1)); setFollowToday(false); setPage(0); }} aria-pressed={!followToday && date === addMonths(thisMonth(), -1)}>Previous month</button>
      <button type="button" onClick={() => { setDate(thisMonth()); setFollowToday(true); setPage(0); }} aria-pressed={followToday}>This month</button>
      <button type="button" disabled={loading || !!current?.archived} title={current?.archived ? "Past months show the saved copy and cannot be re-synced" : undefined} onClick={() => void refreshAction.current?.(true)}>Sync now</button>
      </div>
      <div className="workforce-filter-controls">
      <label>Company<select value={company} onChange={event => updateFilter(() => setCompany(event.target.value))}><option value="all">All companies</option>{current?.companies.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label>Workforce<select value={kind} onChange={event => updateFilter(() => setKind(event.target.value))}><option value="all">Employees &amp; contractors</option><option value="employee">Employees</option><option value="contractor">Contractors</option></select></label>
      <label className="workforce-search">Find a person<input type="search" placeholder="Name, role or staff ID" value={search} onChange={event => updateFilter(() => setSearch(event.target.value))} /></label>
      <label className="scheduled-filter"><input type="checkbox" checked={scheduledOnly} onChange={event => updateFilter(() => setScheduledOnly(event.target.checked))} /> With allocations only</label>
      </div>
    </div>
    <div className="workforce-record-status">
    <div className="workforce-sync" role="status" aria-live="polite">{loading ? (current ? "Refreshing Simpro data…" : "Retrieving the three auditors and their schedules. The first sync can take a few minutes…") : current ? `Schedules: ${timestamp(current.fetchedAt)} · Workforce: ${timestamp(current.rosterFetchedAt)}` : "Waiting for Simpro"}<span>Schedules checked every minute · Workforce refreshed every 5 minutes · {current?.timezone ?? "Australia/Sydney"}</span></div>
    {current && <p className="workforce-history-note">DATACOM excluded: {current.excludedDatacomAllocations ?? 0} booking entries. {current.archived ? "Saved copy of a past month, kept by this app. It does not change if Simpro later edits or deletes these schedules." : current.savedAt ? "This month is saved by the app as it changes." : "Monthly record has not been saved yet."} {current.savedAt ? `Saved: ${timestamp(current.savedAt)}.` : ""}</p>}
    {!!current?.savedMonths?.length && <label className="workforce-saved-months">Saved months <select aria-label="Saved months" value={current.savedMonths.includes(date) ? date : ""} onChange={event => { if (event.target.value) { setDate(event.target.value); setFollowToday(false); setPage(0); } }}><option value="">Select a saved month</option>{current.savedMonths.map(month => <option key={month} value={month}>{month}</option>)}</select></label>}
    </div>
    {error && <div className="workforce-warning" role="alert">{error} {current ? `Last complete snapshot: ${timestamp(current.fetchedAt)}.` : "No capacity totals are available."}</div>}
    {current?.warnings.map(warning => <div className="workforce-warning" key={warning}>{warning}</div>)}
    <div className="metric-grid workforce-metrics">
      <div className="metric-card"><div className="metric-label">People in this view</div><strong>{current ? people.length.toLocaleString() : "—"}</strong><p>Auditors matching the selected filters.</p></div>
      <div className="metric-card"><div className="metric-label">Scheduled this month</div><strong>{current ? hours(unknownAllocated ? null : total("allocatedHours")) : "—"}</strong><p>{unknownAllocated ? `${hours(total("allocatedHours"))} known; ${unknownAllocated} auditors have missing scheduled hours.` : "Job and activity hours recorded in Simpro."}</p></div>
      <div className="metric-card metric-2"><Sparks count={8} /><div className="metric-label">Remaining this month</div><strong>{current ? hours(unknownFree ? null : total("remainingHours")) : "—"}</strong><p>{unknownFree ? `${hours(total("remainingHours"))} known; remaining hours are unknown for ${unknownFree} auditors.` : "Monthly working allowance minus scheduled hours."}</p></div>
    </div>
    <section className="application-panel">
      <div className="panel-heading"><div><h2>Monthly schedule</h2></div><span className="workforce-count">{current ? `${people.length} people · ${current.companies.length} source companies` : "Loading…"}</span></div>
      <p className="workforce-explanation">Open an auditor to view allocations. Hours include all companies for each selected person.</p>
      <div className="panel-table-scroll">
        <table className="workforce-table"><caption className="sr-only">Simpro workforce for {date}. Values are scheduled hours, not timesheet actuals.</caption>
          <thead><tr><th scope="col">Auditor / resource</th><th scope="col">Monthly working hours</th><th scope="col">Job hours</th><th scope="col">Activities &amp; other</th><th scope="col">Remaining this month</th><th scope="col">Schedule</th></tr></thead>
          <tbody>{visible.map(person => <WorkforcePersonRows key={person.key} person={person} expanded={expanded === person.key} onToggle={() => setExpanded(expanded === person.key ? null : person.key)} companyName={companyName} />)}
            {!visible.length && <tr><td colSpan={6} className="workforce-empty">{loading && !current ? "Loading workforce…" : !current ? "Simpro data is unavailable. Retrying automatically." : "No people match these filters."}</td></tr>}
          </tbody>
        </table>
      </div>
      {pages > 1 && <div className="workforce-pagination"><span>{people.length ? `${activePage * 50 + 1}–${Math.min((activePage + 1) * 50, people.length)} of ${people.length}` : "0 people"}</span><div><button type="button" disabled={activePage === 0} onClick={() => setPage(activePage - 1)}>Previous</button><span>Page {activePage + 1} of {pages}</span><button type="button" disabled={activePage >= pages - 1} onClick={() => setPage(activePage + 1)}>Next</button></div></div>}
    </section>
    <AuditorCalendar />
    <details className="report-note workforce-method"><summary>How monthly capacity is calculated</summary><p>Read-only Simpro schedules. The working allowance is user-confirmed: 8 hours per auditor per weekday in the full selected month. Remaining hours = monthly allowance minus Simpro scheduled job and activity hours, with a minimum of zero; excess bookings are shown separately. Leave, breaks and holidays reduce remaining hours when scheduled as activities. Overlapping bookings are flagged and retain their reported hours. Simpro scheduling windows are separate from the daily allowance. DATACOM cost-centre bookings are excluded from hours, counts and overlap warnings. This is capacity for the included work, not total free time in the Simpro calendar. The app keeps its own saved copy of every month, with earlier revisions retained. Past months show that copy and are not re-read from Simpro, so later edits or deletions in Simpro do not change them. These are scheduled hours, not actual worked or paid hours.</p></details>
  </div>;
}

function WorkforcePersonRows({ person, expanded, onToggle, companyName }: { person: WorkforceRow; expanded: boolean; onToggle: () => void; companyName: (id: number) => string }) {
  return <>
    <tr><th scope="row"><button className="person-toggle" type="button" onClick={onToggle} aria-expanded={expanded} aria-controls={`allocations-${person.key}`}><span>{person.name}</span><svg className="toggle-icon" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true"><path d={expanded ? "M3 8h10" : "M3 8h10M8 3v10"} /></svg></button><small>{person.position || person.type} · ID {person.id}</small></th><td>{hours(person.workingHours ?? null)}<small>8 h per weekday</small></td><td>{hours(person.jobHours)}</td><td>{hours(person.activityHours)}</td><td>{hours(person.remainingHours ?? null)}{(person.overbookedHours ?? 0) > 0 && <small className="capacity-alert capacity-over">{hours(person.overbookedHours ?? null)} overbooked</small>}</td><td><span>{person.allocations.length} allocation{person.allocations.length === 1 ? "" : "s"}</span>{person.issues.length > 0 && <small className="capacity-alert">{person.issues.join(" · ")}</small>}</td></tr>
    {expanded && <tr id={`allocations-${person.key}`} className="allocation-detail"><td colSpan={6}><div><p className="allocation-companies">Companies: {person.companies.map(companyName).join(" · ")}</p>{person.allocations.length ? <ul>{person.allocations.map(allocation => <li key={allocation.key}><div><span className={`allocation-type ${allocation.type === "job" ? "is-job" : ""}`}>{allocation.jobId ? `Job #${allocation.jobId}` : allocation.type}</span><strong>{allocation.title}</strong><p>{[allocation.stage, allocation.customer, allocation.site, companyName(allocation.company)].filter(Boolean).join(" · ")}</p></div><div className="allocation-time"><strong>{hours(allocation.hours)}</strong><small>{allocation.date}</small><small>{allocation.intervals.length ? allocation.intervals.map(([start, end]) => `${clock(start)}–${clock(end)}`).join(", ") : "Times not available"}</small></div></li>)}</ul> : <p>No scheduled allocations for this month.</p>}</div></td></tr>}
  </>;
}
