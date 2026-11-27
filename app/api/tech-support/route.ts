import { NextResponse } from "next/server";
import {
  OB_IT_CACHE_TTL, QA_CACHE_TTL,
  scheduleCcIdRefresh, _dynamicAfssIds, refreshCcNames,
  readObItCache, writeObItCache,
  readQaCache, writeQaCache,
  buildObItDeduped, buildQaDeduped,
  aggregateQA, getQADateTo,
  getScheduleStaffIds, fetchAllScheduleBlocks, fetchJobDetailsMap,
  loadCcCache, saveCcCache, resolveUnknownCcNames,
  calcOtherBillable, calcInvestedTime,
  listOf, simGet, isAfssBlock, jobEstHours,
} from "./core";
import type { TechSupportResponse } from "./core";

export type { TechSupportStats, QARawJob, TechSupportResponse } from "./core";

export const maxDuration = 300;

export async function GET(req: Request) {
  const url    = new URL(req.url);
  const force  = url.searchParams.get("force") === "1";
  const all    = url.searchParams.get("all")   === "1";
  const aest   = new Date(Date.now() + 10 * 60 * 60 * 1000);
  const year   = url.searchParams.get("year")  ? Number(url.searchParams.get("year"))  : aest.getUTCFullYear();
  const month  = url.searchParams.get("month") ? Number(url.searchParams.get("month")) : aest.getUTCMonth() + 1;
  const dateTo = getQADateTo(year, month, all);

  if (url.searchParams.get("debug") === "rawday") {
    const date = url.searchParams.get("date") ?? `${year}-${String(month).padStart(2,"0")}-05`;
    const staffIds = await getScheduleStaffIds();
    const allStaff = listOf(await simGet(`/api/v1.0/companies/1/staff/?pageSize=250&columns=ID,Name`));
    const { fetchDayBlocks } = await import("./core");
    const blocks = await fetchDayBlocks(date);
    const jobBlocks = blocks.filter(b => b.Type === "job");
    return NextResponse.json({
      date,
      staffIdsFound: [...staffIds],
      totalStaffWithTentative: allStaff.filter(s => String(s.Name ?? "").toLowerCase().includes("tentative")).map(s => ({ id: s.ID, name: s.Name })),
      totalBlocksOnDate: blocks.length,
      jobBlocksOnDate: jobBlocks.length,
      jobBlocks: jobBlocks.map(b => ({
        staffId: (b.Staff as Record<string,unknown>)?.ID,
        staffName: (b.Staff as Record<string,unknown>)?.Name,
        jobId: (b.Project as Record<string,unknown>)?.ProjectID,
        ccId: (b.Project as Record<string,unknown>)?.CostCenterID,
        sectionId: (b.Project as Record<string,unknown>)?.SectionID,
        hours: b.TotalHours,
        type: b.Type,
      })),
    }, { headers: { "Cache-Control": "no-store" } });
  }

  if (url.searchParams.get("debug") === "list" || url.searchParams.get("debug") === "pipeline") {
    scheduleCcIdRefresh();
    await refreshCcNames();
    const staffIds = await getScheduleStaffIds();
    const afssIds = _dynamicAfssIds;
    const blockList    = await fetchAllScheduleBlocks(year, month, staffIds);
    const jobIds       = [...new Set(blockList.map(b => b.jobId))];
    const ccCache      = await loadCcCache();
    for (const b of blockList) {
      if (b.ccName.length > 0 && b.ccId > 0 && !ccCache.has(b.ccId)) ccCache.set(b.ccId, b.ccName);
    }
    await resolveUnknownCcNames(blockList, ccCache);
    await saveCcCache(ccCache);
    const jobMap     = await fetchJobDetailsMap(jobIds);
    const jobCcNames = ccCache;
    type DebugRow = { jobId: string; date: string; staffId: number; hours: number; estHrs: number; ccName: string; ccId: number; customer: string; stage: string };
    const ob: DebugRow[] = [];
    const it: DebugRow[] = [];
    // Dropped tracking for pipeline debug
    const droppedNotAfss:  object[] = [];
    const droppedNoJob:    object[] = [];
    const droppedBadStage: object[] = [];
    for (const b of blockList) {
      const resolvedName = b.ccName || (b.ccId > 0 && jobCcNames.has(b.ccId) ? jobCcNames.get(b.ccId)! : "");
      if (!isAfssBlock(b, jobCcNames, afssIds)) {
        droppedNotAfss.push({ jobId: b.jobId, date: b.date, staffId: b.staffId, hours: b.hours, ccName: resolvedName, ccId: b.ccId });
        continue;
      }
      const job = jobMap.get(b.jobId);
      if (!job) {
        droppedNoJob.push({ jobId: b.jobId, date: b.date, staffId: b.staffId, hours: b.hours, ccName: resolvedName, ccId: b.ccId });
        continue;
      }
      const stage = String(job.Stage ?? "").toLowerCase();
      if (stage !== "pending" && stage !== "progress") {
        droppedBadStage.push({ jobId: b.jobId, date: b.date, staffId: b.staffId, hours: b.hours, ccName: resolvedName, ccId: b.ccId, stage });
        continue;
      }
      const customer = String((job.Customer as Record<string, unknown>)?.CompanyName ?? "");
      const row = { jobId: b.jobId, date: b.date, staffId: b.staffId, hours: b.hours, estHrs: jobEstHours(job), ccName: resolvedName, ccId: b.ccId, customer, stage };
      const isInternal = ["REDMEN FIRE", "AFAC", "ADAIR OPERATION", "Z SAFE"].some(c => customer.toUpperCase().includes(c));
      if (isInternal) it.push(row); else ob.push(row);
    }
    // Card figures: jobs counted once each, hours = scheduled block hours.
    // estHrs (SimPRO LaborHours.Estimate) included for reconciliation.
    const uniq = (rows: DebugRow[]) => {
      const est = new Map<string, number>();
      let sched = 0;
      for (const r of rows) { sched += r.hours; if (!est.has(r.jobId)) est.set(r.jobId, r.estHrs); }
      const estSum = [...est.values()].reduce((s, h) => s + h, 0);
      return { jobs: est.size, schedHrs: Math.round(sched * 100) / 100, estHrs: Math.round(estSum * 100) / 100 };
    };
    const result: Record<string, unknown> = {
      obBlockCount: ob.length, itBlockCount: it.length, totalBlocks: ob.length + it.length,
      obUnique: uniq(ob), itUnique: uniq(it),
      ob, it,
    };
    if (url.searchParams.get("debug") === "pipeline") {
      result.totalBlocksFetched = blockList.length;
      result.droppedNotAfss  = droppedNotAfss;
      result.droppedNoJob    = droppedNoJob;
      result.droppedBadStage = droppedBadStage;
      result.droppedNotAfssCount  = droppedNotAfss.length;
      result.droppedNoJobCount    = droppedNoJob.length;
      result.droppedBadStageCount = droppedBadStage.length;
    }
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  }

  const nodc       = url.searchParams.get("excludeDatacom") === "1";
  const obItCached = await readObItCache(year, month, nodc);
  const obItFresh  = obItCached && (Date.now() - obItCached.ts < OB_IT_CACHE_TTL);
  let stale = false;
  let obItData: { otherBillable: { jobs: number; hours: number; amount: number }; investedTime: { jobs: number; hours: number; amount: number } };
  let obItAt = obItCached?.ts ?? 0;
  if (obItCached && obItFresh && !force) {
    obItData = obItCached.data;
  } else {
    // Always fetch live from SimPRO when cache is stale or forced.
    try {
      const built = await buildObItDeduped(year, month, force);
      await writeObItCache(year, month, built.regular, false);
      await writeObItCache(year, month, built.nodc,    true);
      obItData = nodc ? built.nodc : built.regular;
      obItAt = Date.now();
    } catch (err) {
      console.error("[tech-support:obIt]", err instanceof Error ? err.stack : err);
      if (!obItCached) return NextResponse.json({ error: "Technical support data is unavailable" }, { status: 503 });
      obItData = obItCached.data;
      stale = true;
    }
  }

  const qaCached = await readQaCache();
  const qaFresh  = qaCached && (Date.now() - qaCached.ts < QA_CACHE_TTL);
  let qaRawJobs: import("./core").QARawJob[];
  let qaAt = qaCached?.ts ?? 0;
  if (qaCached && qaFresh && !force) {
    qaRawJobs = qaCached.data;
  } else {
    try {
      qaRawJobs = await buildQaDeduped(force);
      await writeQaCache(qaRawJobs);
      qaAt = Date.now();
    } catch (err) {
      console.error("[tech-support:qa]", err instanceof Error ? err.stack : err);
      if (!qaCached) return NextResponse.json({ error: "Quality assurance data is unavailable" }, { status: 503 });
      qaRawJobs = qaCached.data;
      stale = true;
    }
  }

  return NextResponse.json(
    {
      otherBillable:    obItData.otherBillable,
      investedTime:     obItData.investedTime,
      qualityAssurance: aggregateQA(qaRawJobs, dateTo),
    } satisfies TechSupportResponse,
    { headers: { "Cache-Control": "no-store", "X-AFSS-Stale": stale ? "1" : "0", "X-AFSS-Snapshot-At": String(Math.min(obItAt, qaAt)) } }
  );
}
