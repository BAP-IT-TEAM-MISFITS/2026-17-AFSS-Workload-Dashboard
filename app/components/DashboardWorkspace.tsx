"use client";
import { query } from "../lib/clientQuery";

import { useEffect, useMemo, useRef, useState } from "react";
import React from "react";
import Link from "next/link";
import OperationsSummary from "./OperationsSummary";
import OverviewBoard from "./OverviewBoard";
import Sparks from "./Sparks";
import RefreshCountdown from "./RefreshCountdown";
import { statusKey } from "../lib/jobStatus";
import { computeDemand } from "../lib/demandMath";

type RawJob = Record<string, unknown>;

// Shared with app/dashboard2/page.tsx and app/page.tsx — the Backlog page's
// Tech Support raw drill-down views read this to inherit whichever month is
// selected here, instead of exposing their own separate month picker.
const DASHBOARD_MONTH_FILTER_KEY = "afss-dashboard-month-filter";
type AfacProspect  = { jobs: number; hours: number; dateFrom: string; dateTo: string; costCentreFiltered: boolean };

const COMPANIES = [
  { id: 1,  label: "RM AFSS" },
  { id: 8,  label: "CHUBB/AFAC AFSS" },
  { id: 10, label: "AE Evac Procedure Audits\n(385 Per Hour)" },
] as const;

const STATUS_ROWS = [
  { key: "scheduled", label: "Scheduled Awaiting to be Done",             bg: "#355b4b", color: "#fff" },
  { key: "awaiting",  label: "Awaiting Client Info",                       bg: "#943f45", color: "#fff" },
  { key: "tentative", label: "Tentative Awaiting Scheduling",              bg: "#96512f", color: "#fff" },
  { key: "complete",  label: "Attendance Complete/Results To Be Released",  bg: "#665363", color: "#fff" },
] as const;

function jobPrice(job: RawJob): number {
  const p = Number((job.Total as Record<string, unknown>)?.ExTax ?? 0);
  return p > 0 ? p : 330;
}

// CHUBB/AFAC (Company 8): no $330 default — use actual price or $0
function jobPriceAfac(job: RawJob): number {
  return Number((job.Total as Record<string, unknown>)?.ExTax ?? 0);
}

function jobHours(job: RawJob): number {
  const totals   = job.Totals as Record<string, unknown> | undefined;
  const resCost  = totals?.ResourcesCost as Record<string, unknown> | undefined;
  const labHours = resCost?.LaborHours   as Record<string, unknown> | undefined;
  const est      = labHours?.Estimate != null ? Number(labHours.Estimate) : 0;
  return est > 0 ? est : 2;
}

// CHUBB/AFAC (Company 8): booked schedule hours first — SimPRO's Committed can
// be 0 even when a schedule block exists (resource/rate setup), and the manual
// report counts the booked time. Only truly unbooked jobs default to 2.
function jobHoursAfac(job: RawJob): number {
  const sched = Number(job._scheduledHours ?? 0);
  if (sched > 0) return sched;
  const totals    = job.Totals as Record<string, unknown> | undefined;
  const resCost   = totals?.ResourcesCost as Record<string, unknown> | undefined;
  const labHours  = resCost?.LaborHours   as Record<string, unknown> | undefined;
  const committed = labHours?.Committed   != null ? Number(labHours.Committed) : 0;
  return committed > 0 ? committed : 2;
}

// RM AFSS (Company 1): use actual Committed hours whenever the job has any
// booked (even under 2 hrs, e.g. 1.5); only unbooked jobs (Committed = 0)
// default to the 2 hr estimate.
function jobHoursRm(job: RawJob): number {
  const totals    = job.Totals as Record<string, unknown> | undefined;
  const resCost   = totals?.ResourcesCost as Record<string, unknown> | undefined;
  const labHours  = resCost?.LaborHours   as Record<string, unknown> | undefined;
  const committed = labHours?.Committed   != null ? Number(labHours.Committed) : 0;
  return committed > 0 ? committed : 2;
}

function scheduledHrs(job: RawJob): number {
  return Number(job._scheduledHours ?? 0);
}

// AE Evac (company 10): jobs still at an early sales-contact stage in SimPRO
// with no real estimate or price entered yet (Estimate/Total both 0) and no
// booked schedule — dropped entirely (not counted, not just zeroed) wherever
// AE Evac backlog is tallied, per explicit request. The _scheduledDate check
// is required: AE Evac's real hours/price live in _scheduledHours (booked
// schedule), not Totals.ResourcesCost.LaborHours.Estimate/Total.ExTax — those
// SimPRO fields are $0/0 for EVERY AE Evac job, scheduled or not, so without
// this check a real, already-scheduled job would wrongly count as "empty" too.
function isEmptyAeJob(job: RawJob): boolean {
  if (job._scheduledDate) return false;
  const totals   = job.Totals as Record<string, unknown> | undefined;
  const resCost  = totals?.ResourcesCost as Record<string, unknown> | undefined;
  const labHours = resCost?.LaborHours   as Record<string, unknown> | undefined;
  const est      = labHours?.Estimate != null ? Number(labHours.Estimate) : 0;
  const price    = Number((job.Total as Record<string, unknown>)?.ExTax ?? 0);
  return est <= 0 && price <= 0;
}

// Only true if the job appears in a visible status row (excludes complete).
function isInAnyRow(job: RawJob): boolean {
  return statusKey(job) !== "complete";
}

function hrsForJob(job: RawJob): number {
  if (statusKey(job) === "scheduled") {
    const sh = scheduledHrs(job);
    return sh > 0 ? sh : jobHours(job);
  }
  return jobHours(job);
}

interface Stats { count: number; hrs: number; amt: number }

function agg(jobs: RawJob[], getHrs: (j: RawJob) => number = jobHours, getAmt: (j: RawJob) => number = jobPrice): Stats {
  return jobs.reduce<Stats>(
    (a, j) => ({ count: a.count + 1, hrs: a.hrs + getHrs(j), amt: a.amt + getAmt(j) }),
    { count: 0, hrs: 0, amt: 0 }
  );
}

function fmtAmt(n: number) {
  return `$ ${n.toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtSigned(n: number) {
  return n >= 0 ? n.toFixed(2) : `-(${Math.abs(n).toFixed(2)})`;
}

function StatCells({ s: st, bold, loading, title }: { s: Stats; bold?: boolean; loading?: boolean; title?: string }) {
  const cls = `border border-[#e5e7eb] px-2 py-3 text-sm ${bold ? "font-bold italic" : ""}`;
  if (loading) {
    return (
      <>
        <td className={`${cls} text-center text-gray-400`}>—</td>
        <td className={`${cls} text-center text-gray-400`}>—</td>
        <td className={`${cls} text-right text-gray-400`}>—</td>
      </>
    );
  }
  const hoverCls = title ? " cursor-help underline decoration-dotted" : "";
  return (
    <>
      <td className={`${cls} text-center${hoverCls}`} title={title || undefined}>{st.count}</td>
      <td className={`${cls} text-center${hoverCls}`} title={title || undefined}>{st.hrs.toFixed(2)}</td>
      <td className={`${cls} text-right${hoverCls}`} title={title || undefined}>{fmtAmt(st.amt)}</td>
    </>
  );
}

// Last-known jobs persisted in the browser so the dashboard never renders empty
// (or half-loaded) numbers: stored data paints instantly and each company's
// figures are silently replaced once its complete live response arrives.
const JOBS_LS_KEY = "d1-jobs-v1";

function readStoredJobs(): Record<number, RawJob[]> | null {
  try {
    if (typeof window === "undefined") return null;
    const s = localStorage.getItem(JOBS_LS_KEY);
    const parsed = s ? (JSON.parse(s) as Record<number, RawJob[]>) : null;
    return parsed && Object.keys(parsed).length > 0 ? parsed : null;
  } catch { return null; }
}

function readStoredJobsTs(): Date | null {
  try {
    const t = typeof window !== "undefined" ? localStorage.getItem(`${JOBS_LS_KEY}-ts`) : null;
    return t ? new Date(Number(t)) : null;
  } catch { return null; }
}

export type DashboardView = "overview" | "workload" | "financials" | "capacity" | "support" | "demand";
const pageDetails: Record<DashboardView, { title: string; description: string }> = {
  overview: { title: "Operations overview", description: "A clearer view of your workload, business activity and next priorities." },
  workload: { title: "Workload", description: "Explore audit demand by company and operational status." },
  financials: { title: "Financial overview", description: "Understand the value and distribution of your existing workload." },
  capacity: { title: "Auditor capacity", description: "Plan availability, review leave and compare supply with demand." },
  support: { title: "Support work", description: "Review other billable work, invested time and quality assurance." },
  demand: { title: "Demand vs supply", description: "Compare audit and technical demand against available hours this month." },
};
export default function DashboardWorkspace({ view = "overview" }: { view?: DashboardView }) {
  const [byCompany, setByCompany] = useState<Record<number, RawJob[]>>(() => readStoredJobs() ?? {});
  // Latest jobs, readable synchronously inside load() and persisted to localStorage.
  const byCompanyRef = useRef(byCompany);
  const [loading,   setLoading]   = useState(Object.keys(byCompany).length === 0);
  const [hasData,   setHasData]   = useState(Object.keys(byCompany).length > 0);
  const [updated,   setUpdated]   = useState<Date | null>(() => readStoredJobsTs());
  const [dataStale, setDataStale] = useState(Object.keys(byCompany).length > 0);
  const partialTimerRef    = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [now,            setNow]            = useState(() => new Date());
  const [monthFilter,    setMonthFilter]    = useState<string>(() => {
    if (typeof window !== "undefined") {
      const p = new URLSearchParams(window.location.search).get("m");
      if (p) return p;
      try { return localStorage.getItem(DASHBOARD_MONTH_FILTER_KEY) ?? "all"; } catch { /* storage unavailable */ }
    }
    return "all";
  });
  // Mutable ref always tracks the latest monthFilter so stale-closure callbacks
  // (visibilitychange handler, 90 s timer, 1 h interval) can read the current value,
  // and in-flight fetch callbacks can discard responses for the wrong month.
  const monthFilterRef = useRef<string>(monthFilter);
  const [afacProspect,   setAfacProspect]   = useState<AfacProspect | null>(null);
  const [afacStale, setAfacStale] = useState(false);
  const [afacExclusions, setAfacExclusions] = useState<string[]>([]);
  const [afacExcDate, setAfacExcDate] = useState("");
  const [afacExcSaving, setAfacExcSaving] = useState(false);
  const [afacExcSaved, setAfacExcSaved] = useState(false);
  const [afacExcError, setAfacExcError] = useState("");
  const [techSupplyHours, setTechSupplyHours] = useState<number | null>(null);
  const [techSupplyInput, setTechSupplyInput] = useState("");
  const [techSupplySaving, setTechSupplySaving] = useState(false);
  const [techSupplyError, setTechSupplyError] = useState("");
  useEffect(() => {
    if (view !== "demand") return;
    fetch("/api/technical-supply").then(r => r.json()).then(d => {
      const hours = Number(d.hours) || 0;
      setTechSupplyHours(hours);
      setTechSupplyInput(String(hours));
    }).catch(() => setTechSupplyHours(0));
  }, [view]);
  async function saveTechnicalSupply() {
    setTechSupplySaving(true);
    setTechSupplyError("");
    if (techSupplyInput.trim() === "" || !Number.isFinite(Number(techSupplyInput)) || Number(techSupplyInput) < 0) {
      setTechSupplyError("Enter technical supply hours as a number of 0 or more.");
      setTechSupplySaving(false);
      return;
    }
    try {
      const hours = Number(techSupplyInput);
      const response = await fetch("/api/technical-supply", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ hours }) });
      if (!response.ok) throw new Error("save failed");
      setTechSupplyHours(hours);
    } catch { setTechSupplyError("Technical supply hours could not be saved. Please try again."); }
    setTechSupplySaving(false);
  }

  // Technical Support Works — all three sections auto-fetched from API.
  // Initialise from localStorage so last-known values show instantly on refresh.
  const [obData, setObData] = useState<{ jobs: number; hours: number; amount: number } | null>(() => {
    try { const mf = typeof window !== "undefined" ? (new URLSearchParams(window.location.search).get("m") ?? "all") : "all"; const s = localStorage.getItem(`d1-ts-ob-original-team-${mf}`); return s ? JSON.parse(s) : null; } catch { return null; }
  });
  const [itData, setItData] = useState<{ jobs: number; hours: number; amount: number } | null>(() => {
    try { const mf = typeof window !== "undefined" ? (new URLSearchParams(window.location.search).get("m") ?? "all") : "all"; const s = localStorage.getItem(`d1-ts-it-original-team-${mf}`); return s ? JSON.parse(s) : null; } catch { return null; }
  });
  const [qaData, setQaData] = useState<{ jobs: number; hours: number; amount: number } | null>(() => {
    try { const mf = typeof window !== "undefined" ? (new URLSearchParams(window.location.search).get("m") ?? "all") : "all"; const s = localStorage.getItem(`d1-ts-qa-${mf}`); return s ? JSON.parse(s) : null; } catch { return null; }
  });
  const [techStale, setTechStale] = useState(true);
  const [techRefreshing, setTechRefreshing] = useState(false);
  const [refreshSecsLeft, setRefreshSecsLeft] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const jobsLoading = useRef(false);

  async function load(force = false, silent = false) {
    if (view === "support") return;
    if (jobsLoading.current) return;
    jobsLoading.current = true;
    if (partialTimerRef.current) { clearTimeout(partialTimerRef.current); partialTimerRef.current = null; }
    // Never blank the table when we already have data (stored or live) — sync
    // quietly behind the current numbers and replace them as results land.
    const quiet = silent || Object.keys(byCompanyRef.current).length > 0;
    if (quiet) { setSyncing(true); } else { setLoading(true); }
    let anyFailed = false;
    let anyStale = false;
    let oldestSnapshot = Infinity;
    const sfx = force ? "&force=1" : "";

    await Promise.all(
      COMPANIES.map(async co => {
        // Fetch both stages before painting the company — a lone Pending response
        // would otherwise briefly shrink the company to half its jobs.
        const stages = await Promise.all(
          (["Pending", "Progress"] as const).map(async stage => {
            try {
              const r = await query(`/api/data?company=${co.id}&stage=${stage}${sfx}`);
              const d = await r.json();
              if (d?.error) throw new Error(d.error); // error response — retry later
              const jobs: RawJob[] = Array.isArray(d) ? d : (d.Result ?? []);
              const snapshotAt = Number(r.headers.get("X-AFSS-Snapshot-At"));
              const stale = r.headers.get("X-AFSS-Stale") !== "0";
              return { jobs: jobs.map((j: RawJob) => ({ ...j, _company: co.id })), snapshotAt, stale };
            } catch { return null; }
          })
        );
        if (stages.some(s => s === null)) { anyFailed = true; return; } // keep last-known data for this company
        const complete = stages.filter((s): s is NonNullable<typeof s> => s !== null);
        byCompanyRef.current = { ...byCompanyRef.current, [co.id]: complete.flatMap(s => s.jobs) };
        for (const result of complete) {
          if (result.stale || !Number.isFinite(result.snapshotAt) || result.snapshotAt <= 0) anyStale = true;
          else oldestSnapshot = Math.min(oldestSnapshot, result.snapshotAt);
        }
        setByCompany(byCompanyRef.current);
        setHasData(true);
      })
    );

    jobsLoading.current = false;
    setDataStale(anyFailed || anyStale);
    if (!anyFailed && !anyStale && Number.isFinite(oldestSnapshot)) setUpdated(new Date(oldestSnapshot));
    try {
      localStorage.setItem(JOBS_LS_KEY, JSON.stringify(byCompanyRef.current));
      if (!anyFailed && !anyStale && Number.isFinite(oldestSnapshot)) {
        localStorage.setItem(`${JOBS_LS_KEY}-ts`, String(oldestSnapshot));
      }
    } catch {} // quota / private mode — the stored copy is an optimisation only

    if (quiet) { setSyncing(false); } else { setLoading(false); }
    if (!silent && anyFailed) {
      // Some companies failed (e.g. cold cache still warming) — retry after 30 s
      // eslint-disable-next-line react-hooks/exhaustive-deps
      partialTimerRef.current = setTimeout(() => load(), 30_000);
    }
  }

  useEffect(() => {
    load(false); // eslint-disable-line react-hooks/exhaustive-deps
    const t = setInterval(() => { load(false, true); loadAfacProspect(false, monthFilterRef.current); loadTechSupport(false, monthFilterRef.current); }, 60_000);
    const tRefresh = setTimeout(() => loadTechSupport(false, monthFilterRef.current), 90_000); // eslint-disable-line react-hooks/exhaustive-deps
    return () => { clearInterval(t); clearTimeout(tRefresh); if (partialTimerRef.current) clearTimeout(partialTimerRef.current); };
  }, []); // intentional: load is stable, we only want this to run once

  // Auto-retry if data failed to load (e.g. cold-start API errors) — keeps
  // retrying every 5 s until SimPRO responds with real job data.
  useEffect(() => {
    if (loading || hasData) return;
    const t = setTimeout(() => load(), 30_000); // eslint-disable-line react-hooks/exhaustive-deps
    return () => clearTimeout(t);
  }, [loading, hasData]);

  function loadAfacProspect(force = false, mf = monthFilter) {
    if (view === "workload") return;
    const p = new URLSearchParams();
    if (force) p.set("force", "1");
    if (mf !== "all") {
      const [y, m] = mf.split("-");
      p.set("year", y);
      p.set("month", m);
    }
    query(`/api/afac-prospect?${p}`)
      .then(r => {
        if (!r.ok) throw new Error("AFAC prospect data is unavailable");
        if (monthFilterRef.current === mf) setAfacStale(r.headers.get("X-AFSS-Stale") !== "0");
        return r.json();
      })
      .then(d => { if (monthFilterRef.current !== mf) return; if (d?.jobs != null) setAfacProspect(d); })
      .catch(() => { if (monthFilterRef.current === mf) setAfacStale(true); });
  }

  function loadTechSupport(force = false, mf = monthFilter) {
    if (view === "workload") return;
    const p = new URLSearchParams();
    if (force) p.set("force", "1");
    if (mf === "all") {
      p.set("all", "1");
    } else {
      const [y, m] = mf.split("-");
      p.set("year", y);
      p.set("month", m);
    }
    if (force) setTechRefreshing(true);
    query(`/api/tech-support?${p}`)
      .then(r => {
        if (!r.ok) throw new Error("Technical support data is unavailable");
        if (monthFilterRef.current === mf) setTechStale(r.headers.get("X-AFSS-Stale") !== "0");
        return r.json();
      })
      .then(d => {
        if (monthFilterRef.current !== mf) return; // discard stale response
        if (d?.otherBillable    != null) { setObData(d.otherBillable);    try { localStorage.setItem(`d1-ts-ob-original-team-${mf}`, JSON.stringify(d.otherBillable));    } catch {} }
        if (d?.investedTime     != null) { setItData(d.investedTime);     try { localStorage.setItem(`d1-ts-it-original-team-${mf}`, JSON.stringify(d.investedTime));     } catch {} }
        if (d?.qualityAssurance != null) { setQaData(d.qualityAssurance); try { localStorage.setItem(`d1-ts-qa-${mf}`, JSON.stringify(d.qualityAssurance)); } catch {} }
      })
      .catch(() => { if (monthFilterRef.current === mf) setTechStale(true); })
      .finally(() => { if (force) setTechRefreshing(false); });
  }

  function loadAfacExclusions() {
    if (view !== "demand") return;
    query("/api/afac-exclusions")
      .then(r => { if (!r.ok) throw new Error("Exclusions unavailable"); return r.json(); })
      .then(d => { if (Array.isArray(d)) setAfacExclusions(d); })
      .catch(() => {});
  }

  function saveAfacExclusions(next: string[]) {
    setAfacExcSaving(true);
    setAfacExcError("");
    fetch("/api/afac-exclusions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(next) })
      .then(r => { if (!r.ok) throw new Error("Save failed"); setAfacExclusions(next); setAfacExcSaved(true); setTimeout(() => setAfacExcSaved(false), 2000); loadAfacProspect(true, monthFilterRef.current); })
      .catch(() => setAfacExcError("Could not save exclusions. Try again."))
      .finally(() => setAfacExcSaving(false));
  }

  useEffect(() => {
    if (view !== "demand") return;
    loadAfacExclusions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  useEffect(() => {






    // The month effect loads these sources once; visibility checks respect cache freshness.

    // Re-fetch shared data when this tab becomes visible so changes made in
    // the other dashboard are reflected immediately without a manual refresh.
    function onVisible() {
      if (document.visibilityState === "visible") {
        load(false, true);


        loadAfacProspect(false, monthFilterRef.current); // eslint-disable-line react-hooks/exhaustive-deps
        loadTechSupport(false, monthFilterRef.current); // eslint-disable-line react-hooks/exhaustive-deps
      }
    }
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, []); // intentional: stable refs, run once

  // Fire exactly at midnight so the month label flips in real time
  useEffect(() => {
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const ms = midnight.getTime() - Date.now();
    const t = setTimeout(() => setNow(new Date()), ms);
    return () => clearTimeout(t);
  }, [now]);

  // Sync month filter to URL so it survives hard reloads; keep ref current so
  // stale callbacks can always see the latest selected month. Also persist it
  // so the Backlog page's Tech Support raw views can pick up the same month.
  useEffect(() => {
    monthFilterRef.current = monthFilter;
    const url = new URL(window.location.href);
    if (monthFilter === "all") url.searchParams.delete("m");
    else url.searchParams.set("m", monthFilter);
    window.history.replaceState(null, "", url.toString());
    try { localStorage.setItem(DASHBOARD_MONTH_FILTER_KEY, monthFilter); } catch {}
  }, [monthFilter]);

  // Re-fetch tech support and AFAC prospect whenever month changes.
  // Restore last-known values immediately so dashes never flash on screen.
  useEffect(() => {
    try {
      const ob = localStorage.getItem(`d1-ts-ob-original-team-${monthFilter}`);
      const it = localStorage.getItem(`d1-ts-it-original-team-${monthFilter}`);
      const qa = localStorage.getItem(`d1-ts-qa-${monthFilter}`);
      setObData(ob ? JSON.parse(ob) : null);
      setItData(it ? JSON.parse(it) : null);
      setQaData(qa ? JSON.parse(qa) : null);
    } catch { setObData(null); setItData(null); setQaData(null); }
    setAfacProspect(null);
    setTechStale(true);
    setAfacStale(true);
    loadTechSupport(false, monthFilter); // eslint-disable-line react-hooks/exhaustive-deps

    loadAfacProspect(false, monthFilter); // eslint-disable-line react-hooks/exhaustive-deps
  }, [monthFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  // Cold-start recovery: if tech-support data is still null 15 s after mount
  // (server was still building the cache when the first request arrived),
  // keep retrying every 15 s until it loads.
  useEffect(() => {
    if (obData != null || itData != null || qaData != null) return;
    const t = setTimeout(() => loadTechSupport(false, monthFilter), 15_000); // eslint-disable-line react-hooks/exhaustive-deps
    return () => clearTimeout(t);
  }, [obData, itData, qaData]); // eslint-disable-line react-hooks/exhaustive-deps

  // Countdown timer for Refresh now button
  useEffect(() => {
    if (!techRefreshing) { setRefreshSecsLeft(0); return; }
    setRefreshSecsLeft(90);
    const t = setInterval(() => setRefreshSecsLeft(s => Math.max(0, s - 1)), 1000);
    const safety = setTimeout(() => setTechRefreshing(false), 150_000);
    return () => { clearInterval(t); clearTimeout(safety); };
  }, [techRefreshing]);

  // Exclude jobs with "A BLOCK PLANS" technician from dashboard counts
  const isBlockPlansJob = (job: RawJob) =>
    ((job.Technicians as Record<string, unknown>[]) ?? [])
      .some(t => String((t as Record<string, unknown>).Name ?? "").toUpperCase().includes("BLOCK PLANS"));

  const allJobs = Object.values(byCompany).flat().filter(j => !isBlockPlansJob(j));
  const coJobs  = (id: number) => (byCompany[id] ?? []).filter(j => !isBlockPlansJob(j));
  const filterJobs = (jobs: RawJob[]) => {
    if (monthFilter === "all") {
      // AE Evac (company 10): the backlog view only counts audits booked from
      // the start of the current month to the end of the month after next
      // (e.g. Jul-Sep) — SimPRO carries next year's evac program with 2027
      // schedule dates. Unscheduled (tentative) jobs stay visible.
      const winStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
      const winEndD  = new Date(now.getFullYear(), now.getMonth() + 3, 0);
      const winEnd   = `${winEndD.getFullYear()}-${String(winEndD.getMonth() + 1).padStart(2, "0")}-${String(winEndD.getDate()).padStart(2, "0")}`;
      return jobs.filter(j => {
        if ((j._company as number) !== 10) return true;
        const sched = j._scheduledDate as string | null;
        if (!sched) return true;
        return sched >= winStart && sched <= winEnd;
      });
    }
    const [fy, fm] = monthFilter.split("-").map(Number);
    const isFutureMonth = fy > now.getFullYear() || (fy === now.getFullYear() && fm > now.getMonth() + 1);
    const isPastMonth   = fy < now.getFullYear() || (fy === now.getFullYear() && fm < now.getMonth() + 1);
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const monthEndStr = `${fy}-${String(fm).padStart(2, "0")}-${String(new Date(fy, fm, 0).getDate()).padStart(2, "0")}`;
    return jobs.filter(j => {
      const due = j.DueDate as string | null;
      if (due && new Date(due).getFullYear() > fy) return false;

      const sched = j._scheduledDate as string | null;
      if (sched) {
        // Every company: scheduled jobs use today -> end of month for the
        // current/future month, so already-past scheduled days don't
        // inflate this month's Sum of Est. Hrs. Past months still show
        // their whole month (there's no "today" to window from).
        if (!isPastMonth) return sched >= todayStr && sched <= monthEndStr;
        const dt = new Date(sched);
        return dt.getFullYear() === fy && dt.getMonth() + 1 === fm;
      }
      // Tentative jobs (no scheduled date):
      // No DueDate at all: always include, any company — nothing to judge it against.
      // Already overdue and still unscheduled: always include when browsing
      // the current/future month — these get folded into "Scheduled
      // Awaiting to be Done" (see statusKey) as live backlog risk, not tied
      // to any one month. A past-month view still requires the due date to
      // fall in that specific month, so overdue jobs don't leak into every
      // earlier month's numbers.
      // CHUBB (company 8): always include all pending jobs regardless of DueDate.
      // RM AFSS (company 1): DueDate must fall on/before the end of the
      // current/future month; past months show the whole month.
      // Others: include if DueDate falls on/before the end of month.
      if (!due) return true;
      if (!isPastMonth && due < todayStr) return true;
      if ((j._company as number) === 8) return true;
      if ((j._company as number) === 1) {
        if (!isPastMonth) return due <= monthEndStr;
        const dt = new Date(due);
        return dt.getFullYear() === fy && dt.getMonth() + 1 === fm;
      }
      if (isFutureMonth) return true;
      const dt = new Date(due);
      return dt.getFullYear() === fy && dt.getMonth() + 1 === fm;
    });
  };
  const visibleAll  = filterJobs(allJobs);
  const visibleCo   = (id: number) => filterJobs(coJobs(id));
  // Fixed range (current month through December) rather than deriving from
  // job dates — a month with no jobs yet should still be selectable, not
  // silently missing from the dropdown.
  const monthRange: string[] = [];
  for (let m = now.getMonth() + 1; m <= 12; m++) {
    monthRange.push(`${now.getFullYear()}-${String(m).padStart(2, "0")}`);
  }
  const monthOptions = [
    { value: "all", label: "All" },
    ...monthRange.map(val => {
      const [y, m] = val.split("-").map(Number);
      const d = new Date(y, m - 1, 1);
      return { value: val, label: d.toLocaleString("en-AU", { month: "long", year: "numeric" }) };
    }),
  ];

  const summaryCompanies = COMPANIES.map(co => ({
    ...co,
    ...agg(visibleCo(co.id).filter(isInAnyRow).filter(j => !(co.id === 10 && isEmptyAeJob(j))),
      co.id === 8 ? jobHoursAfac : co.id === 1 ? jobHoursRm : hrsForJob,
      co.id === 8 ? jobPriceAfac : jobPrice),
  }));
  const backlogStats = COMPANIES.reduce((acc, co) => { const coJobs = visibleCo(co.id).filter(isInAnyRow).filter(j => !(co.id === 10 && isEmptyAeJob(j))); const s = agg(coJobs, co.id === 8 ? jobHoursAfac : co.id === 1 ? jobHoursRm : hrsForJob, co.id === 8 ? jobPriceAfac : jobPrice); return { count: acc.count + s.count, hrs: acc.hrs + s.hrs, amt: acc.amt + s.amt }; }, { count: 0, hrs: 0, amt: 0 });
  const summaryTotal = { count: backlogStats.count + (obData?.jobs ?? 0) + (itData?.jobs ?? 0) + (qaData?.jobs ?? 0) + (afacProspect?.jobs ?? 0), hrs: backlogStats.hrs + (afacProspect?.hours ?? 0) + (obData?.hours ?? 0) + (itData?.hours ?? 0) + (qaData?.hours ?? 0), amt: backlogStats.amt + (obData?.amount ?? 0) + (itData?.amount ?? 0) + (qaData?.amount ?? 0) + ((afacProspect?.hours ?? 0) * 100) };
  const summaryReady = COMPANIES.every(co => co.id in byCompany) && obData !== null && itData !== null && qaData !== null && afacProspect !== null;
  const summarySources = [
    { label: "Other billable work", amount: obData?.amount ?? null, href: "/support" },
    { label: "Invested time", amount: itData?.amount ?? null, href: "/support" },
    { label: "Quality assurance", amount: qaData?.amount ?? null, href: "/support" },
    { label: "AFAC prospect demand", amount: afacProspect ? afacProspect.hours * 100 : null, href: "/capacity" },
  ];
  const details = pageDetails[view];

  // Supply vs demand. Audit supply is deterministic (3 auditors x 8h per
  // weekday, same allowance as Auditor capacity); technical supply is a
  // manually entered, saved figure.
  const demandTarget = monthFilter !== "all" ? monthFilter : `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const [demandYear, demandMonth] = demandTarget.split("-").map(Number);
  const demandReady = COMPANIES.every(co => co.id in byCompany) && afacProspect !== null && obData !== null && itData !== null && qaData !== null && techSupplyHours !== null;
  const {
    supplyAuditHours, demandAuditHours, excessAuditHours, excessAuditDays,
    supplyTechHours, demandTechHours, excessTechHours, excessTechDays,
    supplyOverallHours, demandOverallHours, varianceHours, varianceDays, varianceWeeks,
  } = computeDemand({
    year: demandYear, month: demandMonth,
    backlogHours: backlogStats.hrs, afacProspectHours: afacProspect?.hours ?? 0,
    otherBillableHours: obData?.hours ?? 0, investedHours: itData?.hours ?? 0, qaHours: qaData?.hours ?? 0,
    technicalSupplyHours: techSupplyHours ?? 0,
  });


  return (
    <div className={`dashboard-workspace view-${view}`}>
      <header className="page-introduction"><div><h1>{details.title}</h1><p>{details.description}</p></div><div className="intro-badges"><span className="connected-badge">Simpro connected data</span><RefreshCountdown snapshotAt={updated} onDue={() => { load(false, true); loadAfacProspect(false, monthFilterRef.current); loadTechSupport(false, monthFilterRef.current); }} /></div></header>
      {/* Nav */}
      <div className="workspace-nav flex flex-wrap items-center gap-x-2 gap-y-1 px-4 py-2.5 shrink-0">
        <Link href="/jobs" className="backlog-link text-sm font-medium shrink-0"><svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M13 8H3M7 4L3 8l4 4" /></svg>Backlog</Link>
        <span className="nav-info flex-1 min-w-0 flex flex-wrap items-center gap-x-2 gap-y-1 overflow-hidden">
          {loading && !hasData && <span className="text-xs text-[#c94437] animate-pulse shrink-0">Loading…</span>}
          {updated && !loading && (
            <span className="text-xs text-neutral-400 shrink-0">Oldest job snapshot: {updated.toLocaleString()}{dataStale ? " (may be outdated)" : ""}</span>
          )}
          {syncing && !loading && <span className="text-xs text-[#c94437] animate-pulse shrink-0">Syncing…</span>}
          {(techStale || afacStale) && (
            <span className="text-xs text-amber-700">{techStale ? "Tech support: last saved data; retrying automatically" : ""}{techStale && afacStale ? " | " : ""}{afacStale ? "AFAC demand: last saved data; retrying automatically" : ""}</span>
          )}
          <span className="text-xs text-neutral-400 truncate">
            {hasData && `${visibleAll.length} total jobs${monthFilter !== "all" ? ` in ${monthOptions.find(o => o.value === monthFilter)?.label ?? ""}` : " across all companies"}`}
          </span>
        </span>
        <button
          type="button"
          disabled={syncing || loading || techRefreshing}
          onClick={() => { load(true, true); loadAfacProspect(true, monthFilter); loadTechSupport(true, monthFilter); }}
          className="shrink-0 px-2 py-1 rounded border border-neutral-300 text-xs bg-white disabled:opacity-50"
          title="Fetch current SimPRO data. Automatic checks run every 90 seconds with a five-minute cache."
        >Refresh all data</button>
        <select
          aria-label="Reporting period"
          value={monthFilter}
          onChange={e => setMonthFilter(e.target.value)}
          className="shrink-0 px-2 py-1 rounded border border-neutral-300 text-xs bg-white text-neutral-800 font-semibold cursor-pointer"
        >
          {monthOptions.map(o => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      </div>

      {view === "overview" && <OverviewBoard ready={summaryReady} stale={dataStale || techStale || afacStale} period={monthOptions.find(option => option.value === monthFilter)?.label ?? "All periods"} rows={[
        ...summaryCompanies.map(co => ({ key: `co-${co.id}`, label: co.label.split("\n")[0], group: "Job backlog" as const, jobs: co.count, hrs: co.hrs, amt: co.amt, href: "/workload" })),
        { key: "ob", label: "Other billable work", group: "Support and demand" as const, jobs: obData?.jobs ?? 0, hrs: obData?.hours ?? 0, amt: obData?.amount ?? 0, href: "/support" },
        { key: "it", label: "Invested time", group: "Support and demand" as const, jobs: itData?.jobs ?? 0, hrs: itData?.hours ?? 0, amt: itData?.amount ?? 0, href: "/support" },
        { key: "qa", label: "Quality assurance", group: "Support and demand" as const, jobs: qaData?.jobs ?? 0, hrs: qaData?.hours ?? 0, amt: qaData?.amount ?? 0, href: "/support" },
        { key: "afac", label: "AFAC prospect demand", group: "Support and demand" as const, jobs: afacProspect?.jobs ?? 0, hrs: afacProspect?.hours ?? 0, amt: (afacProspect?.hours ?? 0) * 100, href: "/demand" },
      ]} />}
      {view === "financials" && <OperationsSummary view={view} companies={summaryCompanies} total={summaryTotal} sources={summarySources} ready={summaryReady} stale={dataStale || techStale || afacStale} period={monthOptions.find(option => option.value === monthFilter)?.label ?? "All periods"} />}
      {view === "workload" && (() => {
        const sumStats = (a: { count: number; hrs: number; amt: number }, b: { count: number; hrs: number; amt: number }) =>
          ({ count: a.count + b.count, hrs: a.hrs + b.hrs, amt: a.amt + b.amt });
        const zero = { count: 0, hrs: 0, amt: 0 };
        const perCompany = COMPANIES.map(co => {
          const ready = co.id in byCompany;
          const rows = STATUS_ROWS.map(row => {
            const getHrs = row.key === "scheduled" ? (j: RawJob) => scheduledHrs(j) > 0 ? scheduledHrs(j) : jobHours(j) : jobHours;
            const jobs = visibleCo(co.id).filter(j => statusKey(j) === row.key).filter(j => !(row.key === "tentative" && co.id === 10 && isEmptyAeJob(j)));
            const stats = row.key === "complete" ? zero : agg(jobs, co.id === 8 ? jobHoursAfac : co.id === 1 ? jobHoursRm : getHrs, co.id === 8 ? jobPriceAfac : jobPrice);
            return { row, stats };
          });
          const total = rows.reduce((sum, { stats }) => sumStats(sum, stats), zero);
          return { co, ready, rows, total };
        });
        const allReady = perCompany.every(c => c.ready);
        const allRows = STATUS_ROWS.map((row, index) => ({
          row,
          stats: perCompany.reduce((sum, c) => sumStats(sum, c.rows[index].stats), zero),
        }));
        const grandTotal = perCompany.reduce((sum, c) => sumStats(sum, c.total), zero);
        const statusBlock = (row: typeof STATUS_ROWS[number], stats: { count: number; hrs: number; amt: number }, ready: boolean) =>
          <div className="workload-status" key={row.key}><h3>{row.label}</h3><dl><div><dt>Jobs</dt><dd>{ready ? stats.count : "—"}</dd></div><div><dt>Est. hours</dt><dd>{ready ? stats.hrs.toFixed(1) : "—"}</dd></div><div><dt>Value</dt><dd>{ready ? fmtAmt(stats.amt) : "—"}</dd></div></dl></div>;
        const totalBlock = (total: { count: number; hrs: number; amt: number }, ready: boolean) =>
          <div className="workload-status workload-total"><h3>Total</h3><dl><div><dt>Jobs</dt><dd>{ready ? total.count : "—"}</dd></div><div><dt>Est. hours</dt><dd>{ready ? total.hrs.toFixed(1) : "—"}</dd></div><div><dt>Value</dt><dd>{ready ? fmtAmt(total.amt) : "—"}</dd></div></dl></div>;
        return <div className="workload-cards">
          <section className="application-panel workload-card workload-card-all"><Sparks />
            <h2>All companies</h2>
            {totalBlock(grandTotal, allReady)}
            {allRows.map(({ row, stats }) => statusBlock(row, stats, allReady))}
          </section>
          {perCompany.map(({ co, ready, rows, total }) => <section key={co.id} className="application-panel workload-card"><Sparks />
            <h2>{co.label.split("\n")[0]}</h2>
            {totalBlock(total, ready)}
            {rows.map(({ row, stats }) => statusBlock(row, stats, ready))}
          </section>)}
          <p className="report-note">Status groups and totals follow the existing report. The attendance-complete row retains its existing zero-value treatment. Use Jobs to inspect individual records.</p>
        </div>;
      })()}
      {view === "demand" && (() => {
        const periodLabel = monthFilter === "all" ? "All months" : (monthOptions.find(o => o.value === monthFilter)?.label ?? "");
        const streams = [
          { title: "Other billable work", sub: "Scheduled to tech teams (100 per hour): RM jobs, drafting, billable estimation", data: obData },
          { title: "Invested time", sub: "Training, courses and non-billable assigned time (100 per hour)", data: itData },
          { title: "Quality assurance", sub: "Overall total of jobs in Simpro (100 per hour)", data: qaData },
        ];
        const dateText = (d: string) => new Date(d + "T00:00:00").toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });
        const monthName = new Date(demandYear, demandMonth - 1, 1).toLocaleDateString("en-AU", { month: "long", year: "numeric" });
        const value = (n: number) => demandReady ? n.toFixed(2) : "—";
        const signed = (n: number) => demandReady ? fmtSigned(n) : "—";
        const verdict = (excess: number) => !demandReady ? <span className="dvx-verdict">Waiting for data</span>
          : excess > 0 ? <span className="dvx-verdict is-over">Over capacity</span>
          : excess < 0 ? <span className="dvx-verdict is-spare">Spare capacity</span>
          : <span className="dvx-verdict">Balanced</span>;
        const bars = (supply: number, demand: number, supplyLabel: string, demandLabel: string, demandParts?: string) => {
          const max = Math.max(supply, demand, 1);
          const width = (n: number) => `${demandReady ? Math.max(0, n) / max * 100 : 0}%`;
          return <div className="dvx-bars">
            <div className="dvx-bar"><span className="dvx-bar-label">{supplyLabel}</span><span className="dvx-track"><span className="dvx-fill is-supply" style={{ width: width(supply) }} /></span><strong>{value(supply)}<small> h</small></strong></div>
            <div className="dvx-bar"><span className="dvx-bar-label">{demandLabel}</span><span className="dvx-track"><span className={`dvx-fill is-demand ${demandReady && demand > supply ? "is-over" : ""}`} style={{ width: width(demand) }} /></span><strong>{value(demand)}<small> h</small></strong></div>
            {demandParts && <p className="dvx-parts">{demandParts}</p>}
          </div>;
        };
        const fmtH = (n: number) => n.toLocaleString("en-AU", { maximumFractionDigits: 2 });
        return <div className="dv dvx">
          <section className="dvx-hero" aria-labelledby="dvx-overall">
            <Sparks count={8} />
            <div className="dvx-hero-top">
              <h2 id="dvx-overall" className="dvx-hero-label">Overall demand vs supply · {monthName}</h2>
              {verdict(varianceHours)}
            </div>
            <div className="dvx-hero-body">
              <div className="dvx-hero-figure"><span>Variance in man hours</span><strong>{signed(varianceHours)}</strong></div>
              <dl className="dvx-hero-facts">
                <div><dt>Supply overall</dt><dd>{value(supplyOverallHours)}</dd></div>
                <div><dt>Demand overall</dt><dd>{value(demandOverallHours)}</dd></div>
                <div><dt>Variance in days</dt><dd>{signed(varianceDays)}</dd></div>
                <div><dt>Variance in man weeks</dt><dd>{signed(varianceWeeks)}</dd></div>
              </dl>
            </div>
            {bars(supplyOverallHours, demandOverallHours, "Supply", "Demand")}
          </section>

          <div className="dvx-pair">
            <section className="dvx-card" aria-labelledby="dvx-audits">
              <header className="dvx-card-head"><div><h2 id="dvx-audits">AFSS Audits</h2><p>Supply vs demand</p></div>{verdict(excessAuditHours)}</header>
              {bars(supplyAuditHours, demandAuditHours, "Supply hours audits", "Demand hours audits", `Workload backlog ${fmtH(backlogStats.hrs)} h + AFAC prospect ${fmtH(afacProspect?.hours ?? 0)} h. Supply is 3 auditors × 8 h per weekday.`)}
              <dl className="dvx-figures">
                <div><dt>Excess demand hours audits</dt><dd>{signed(excessAuditHours)}</dd></div>
                <div><dt>Excess demand days audits</dt><dd>{signed(excessAuditDays)}</dd></div>
              </dl>
            </section>
            <section className="dvx-card" aria-labelledby="dvx-tech">
              <header className="dvx-card-head"><div><h2 id="dvx-tech">Technical works</h2><p>Supply vs demand</p></div>{verdict(excessTechHours)}</header>
              <div className="dvx-supply-input">
                <label htmlFor="dvx-tech-supply">Supply hours technical<small>This month&apos;s available technical team hours</small></label>
                <span className="demand-input-group">
                  <input id="dvx-tech-supply" type="number" min={0} step="0.5" value={techSupplyInput} onChange={e => setTechSupplyInput(e.target.value)} />
                  <button type="button" onClick={saveTechnicalSupply} disabled={techSupplySaving}>{techSupplySaving ? "Saving…" : "Save"}</button>
                </span>
              </div>
              {techSupplyError && <p className="demand-error" role="alert">{techSupplyError}</p>}
              {bars(supplyTechHours, demandTechHours, "Supply hours technical", "Demand hours technical", `Other billable ${fmtH(obData?.hours ?? 0)} h + Invested time ${fmtH(itData?.hours ?? 0)} h + Quality assurance ${fmtH(qaData?.hours ?? 0)} h.`)}
              <dl className="dvx-figures">
                <div><dt>Excess demand hours</dt><dd>{signed(excessTechHours)}</dd></div>
                <div><dt>Excess demand days</dt><dd>{signed(excessTechDays)}</dd></div>
              </dl>
            </section>
          </div>

          <section className="dvx-sources" aria-labelledby="dvx-sources">
            <header className="dvx-sources-head"><h2 id="dvx-sources">Where the demand comes from</h2><span>Technical support works · {periodLabel}</span></header>
            <div className="dvx-tiles">
              {streams.map(st => <article className="dvx-tile" key={st.title}>
                <h3>{st.title}</h3><p>{st.sub}</p>
                <dl><div><dt># of jobs</dt><dd>{st.data ? st.data.jobs : "—"}</dd></div><div><dt>Sum of est. hrs</dt><dd>{st.data ? st.data.hours.toFixed(2) : "—"}</dd></div><div><dt>Amount</dt><dd>{st.data ? fmtAmt(st.data.amount) : "—"}</dd></div></dl>
                <span className="dvx-feeds">Counts toward technical demand</span>
              </article>)}
            </div>
            <article className="dvx-tile dvx-afac">
              <div className="dvx-afac-main">
                <h3>AFAC prospect demand</h3><p>Not yet won but assumed will be needed (100 per hour)</p>
                <dl><div><dt># of jobs</dt><dd>{afacProspect ? afacProspect.jobs : "—"}</dd></div><div><dt>Sum of est. hrs</dt><dd>{afacProspect ? afacProspect.hours.toFixed(2) : "—"}</dd></div><div><dt>Amount</dt><dd>{afacProspect ? fmtAmt(afacProspect.hours * 100) : "—"}</dd></div></dl>
                <p className="dvx-caption">{afacProspect ? `AFAC Chubb previous years scheduled (${dateText(afacProspect.dateFrom)} – ${dateText(afacProspect.dateTo)})` : "AFAC Chubb previous years scheduled"}</p>
                <span className="dvx-feeds">Counts toward audit demand</span>
              </div>
              <div className="dvx-exclude">
                <label>Exclude dates
                  <span className="demand-input-group">
                    <input type="date" value={afacExcDate} onChange={e => setAfacExcDate(e.target.value)} />
                    <button type="button" disabled={!afacExcDate || afacExclusions.includes(afacExcDate) || afacExcSaving} onClick={() => { const next = [...afacExclusions, afacExcDate].sort(); saveAfacExclusions(next); setAfacExcDate(""); }}>{afacExcSaving ? "Saving…" : "Add"}</button>
                  </span>
                </label>
                {afacExcSaved && <span className="demand-saved">Saved</span>}
                {afacExcError && <p className="demand-error" role="alert">{afacExcError}</p>}
                {afacExclusions.length > 0 ? <ul className="demand-exclude-list">
                  {afacExclusions.map(d => <li key={d}>{dateText(d)}<button type="button" aria-label={`Remove ${d}`} onClick={() => saveAfacExclusions(afacExclusions.filter(x => x !== d))}>×</button></li>)}
                </ul> : <p className="dvx-none">No dates excluded.</p>}
              </div>
            </article>
          </section>
          <p className="report-note">Supply hours for audits use the same 8-hour-per-weekday allowance as Auditor capacity. Technical team supply is a manually entered figure, saved for every visitor. Demand follows the current Workload, Support work and AFAC prospect totals for the selected period. Negative figures in brackets mean supply is greater than demand.</p>
        </div>;
      })()}
      {view === "support" && <div className="support-cards">
        {[
          { title: "Other billable work", description: "Scheduled technical work, including drafting and billable estimation.", data: obData },
          { title: "Invested time", description: "Training, courses and non-billable technical assignments.", data: itData },
          { title: "Quality assurance", description: "Quality assurance workload included in the current report.", data: qaData },
        ].map(item => <section className="application-panel support-card" key={item.title}><h2>{item.title}</h2><p>{item.description}</p><dl className="support-metrics"><div><dt>Jobs</dt><dd>{item.data?.jobs ?? "—"}</dd></div><div><dt>Hours</dt><dd>{item.data?.hours.toFixed(1) ?? "—"}</dd></div><div><dt>Value</dt><dd>{item.data ? fmtAmt(item.data.amount) : "—"}</dd></div></dl></section>)}
        <p className="report-note">Values use the current reporting rules. Open Jobs and select a raw-data view for the underlying records.</p>
      </div>}
    </div>
  );
}
