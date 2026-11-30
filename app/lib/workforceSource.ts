import { normalizeAllocation, summarizePerson, summarizeMonth, monthDates, isDashboardTechnician } from "./workforceMath";
import type { Allocation, AvailabilityRule, WorkforceCompany, WorkforcePerson, WorkforceSnapshot } from "./workforceTypes";
import { listSavedMonths, readSavedMonth, saveMonth, WORKFORCE_FILTER_VERSION } from "./workforceHistory";

type Row = Record<string, unknown>;
type Roster = { companies: WorkforceCompany[]; people: WorkforcePerson[]; activities: Record<string, string>; fetchedAt: number };
const ROSTER_TTL = 5 * 60_000;
const SCHEDULE_TTL = 60_000;
const STALE_SERVE_MS = 5 * 60_000;
const MAX_DATES = 14;
type State = {
  roster?: Roster;
  rosterPending?: Promise<Roster>;
  snapshots: Map<string, WorkforceSnapshot>;
  pending: Map<string, Promise<WorkforceSnapshot>>;
  retryAfter: Map<string, number>;
};
const scope = globalThis as typeof globalThis & { afssWorkforceNoDatacomState?: State };
const state: State = scope.afssWorkforceNoDatacomState ??= { snapshots: new Map(), pending: new Map(), retryAfter: new Map() };
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const sectionCache = new Map<string, { rows: Row[]; expires: number }>();
// A job section's cost centres almost never change, so keep lookups for hours
// (an explicit Sync now still bypasses this cache).
const SECTION_TTL = 6 * 60 * 60_000;
const sectionInflight = new Map<string, Promise<Row[]>>();

async function simproGet(path: string): Promise<unknown> {
  const base = process.env.SIMPRO_BASE_URL;
  const token = process.env.SIMPRO_TOKEN?.replace(/^\uFEFF/, "").trim();
  if (!base || !token) throw new Error("Simpro credentials are not configured");
  for (let attempt = 0; attempt < 4; attempt++) {
    const response = await fetch(`${base}${path}`, {
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      cache: "no-store", signal: AbortSignal.timeout(30_000),
    });
    if ((response.status === 429 || response.status >= 500) && attempt < 3) {
      const retry = Number(response.headers.get("Retry-After"));
      await sleep(Number.isFinite(retry) && retry > 0 ? Math.min(retry * 1000, 30_000) : 1000 * 2 ** attempt);
      continue;
    }
    if (!response.ok) throw new Error(`Simpro returned HTTP ${response.status} for ${path.split("?")[0]}`);
    return response.json();
  }
  throw new Error("Simpro is temporarily unavailable");
}

export async function listWorkforcePages(path: string): Promise<Row[]> {
  const all: Row[] = [];
  for (let page = 1; page <= 100; page++) {
    const data = await simproGet(`${path}${path.includes("?") ? "&" : "?"}pageSize=250&page=${page}`);
    const rows = Array.isArray(data) ? data : (data as { Result?: unknown })?.Result;
    if (!Array.isArray(rows)) throw new Error("Simpro returned an invalid list response");
    all.push(...rows);
    if (rows.length < 250) return all;
  }
  throw new Error("Simpro pagination exceeded the safety limit; the incomplete result was discarded");
}

async function limitedMap<T, R>(items: T[], action: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  // Bound load across companies. Each company paginates sequentially.
  for (let index = 0; index < items.length; index += 3) {
    results.push(...await Promise.all(items.slice(index, index + 3).map(action)));
  }
  return results;
}

// Run async work with a fixed number in flight at once. Any failure rejects.
async function runPool<T>(items: T[], size: number, action: (item: T) => Promise<unknown>): Promise<void> {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) await action(items[next++]);
  }));
}

async function fetchRoster(): Promise<Roster> {
  const companies = (await listWorkforcePages("/api/v1.0/companies/?columns=ID,Name"))
    .map(row => ({ id: Number(row.ID), name: String(row.Name ?? row.ID) }));
  if (companies.some(company => !Number.isInteger(company.id))) throw new Error("Invalid Simpro company ID");
  const people = new Map<string, WorkforcePerson>();
  const activities: Record<string, string> = {};
  await limitedMap(companies, async company => {
    const base = `/api/v1.0/companies/${company.id}`;
    const staff = await listWorkforcePages(`${base}/staff/?columns=ID,Name,Type,TypeId`);
    const employees = await listWorkforcePages(`${base}/employees/?Archived=false&columns=ID,Name,Archived,Availability,Position`);
    const contractors = await listWorkforcePages(`${base}/contractors/?Archived=false&columns=ID,Name,Archived,Availability`);
    const records = new Map<string, Row>([...employees.map(row => [`employee:${row.ID}`, row] as const), ...contractors.map(row => [`contractor:${row.ID}`, row] as const)]);
    for (const member of staff) {
      const type = String(member.Type).toLowerCase();
      if (type !== "employee" && type !== "contractor") continue; // plant is not workforce capacity
      const id = Number(member.TypeId ?? member.ID);
      if (!isDashboardTechnician({ id, type })) continue;
      const key = `${type}:${id}`;
      const record = records.get(key);
      if (!record || record.Archived === true) continue;
      let person = people.get(key);
      if (!person) {
        person = { key, id, name: String(record.Name ?? member.Name), type, position: String(record.Position ?? ""), companies: [], staffIds: {}, availability: {} };
        people.set(key, person);
      }
      person.companies.push(company.id);
      person.staffIds[company.id] = Number(member.ID);
      person.availability[company.id] = Array.isArray(record.Availability) ? record.Availability as AvailabilityRule[] : null;
    }
    for (const activity of await listWorkforcePages(`${base}/setup/activities/?columns=ID,Name`)) {
      activities[`${company.id}:${activity.ID}`] = String(activity.Name);
    }
  });
  return { companies, people: [...people.values()].sort((a, b) => a.name.localeCompare(b.name)), activities, fetchedAt: Date.now() };
}

export async function getWorkforceRoster(force = false): Promise<Roster> {
  if (!force && state.roster && Date.now() - state.roster.fetchedAt < ROSTER_TTL) return state.roster;
  if (!state.rosterPending) state.rosterPending = fetchRoster().then(roster => state.roster = roster).finally(() => { state.rosterPending = undefined; });
  return state.rosterPending;
}

async function fetchDay(date: string, force = false, month?: string): Promise<WorkforceSnapshot> {
  const dates = month ? monthDates(month) : [date];
  const roster = await getWorkforceRoster(force);
  const people = new Map(roster.people.filter(isDashboardTechnician).map(person => [person.key, structuredClone(person)]));
  const allocations = new Map<string, Allocation>();
  const warnings: string[] = [];
  const excluded = new Set<string>();
  const previous = new Date(`${dates[0]}T12:00:00Z`);
  previous.setUTCDate(previous.getUTCDate() - 1);
  const previousDate = previous.toISOString().slice(0, 10);
  await limitedMap(roster.companies, async company => {
    const base = `/api/v1.0/companies/${company.id}`;
    // Include previous-day rows for shifts crossing midnight. Do not use the
    // unsupported DateFrom/DateTo schedule filter. Simpro now rejects
    // expand=CostCenter on this endpoint ("Invalid expand found"); the
    // isDatacomSchedule fallback resolves the cost centre per job/section instead.
    const current = await listWorkforcePages(`${base}/schedules/?Date=${month ? `between(${previousDate},${dates[dates.length - 1]})` : date}`);
    const preceding = month ? [] : await listWorkforcePages(`${base}/schedules/?Date=${previousDate}`);
    const costCentres = new Map<string, Row[]>();
    const local: Allocation[] = [];
    const scheduleRows = [...current, ...preceding];
    // Resolve every needed cost-centre lookup up front, several at a time,
    // instead of one booking after another.
    const datacomByRow = new Map<Row, boolean>();
    await runPool(scheduleRows.filter(row => {
      const staff = row.Staff as Row | undefined;
      const type = String(staff?.Type ?? "").toLowerCase();
      const id = Number(staff?.TypeId ?? staff?.ID);
      return (type === "employee" || type === "contractor") && Number.isInteger(id) && isDashboardTechnician({ id, type });
    }), 5, async row => { datacomByRow.set(row, await isDatacomSchedule(row, company.id, costCentres, force)); });
    for (const row of scheduleRows) {
      if (month && (String(row.Date) < previousDate || String(row.Date) > dates[dates.length - 1])) throw new Error("Simpro returned a schedule outside the requested month range");
      const staff = row.Staff as Row | undefined;
      const type = String(staff?.Type ?? "").toLowerCase();
      if (type !== "employee" && type !== "contractor") continue;
      const id = Number(staff?.TypeId ?? staff?.ID);
      if (!Number.isInteger(id)) throw new Error("A schedule row is missing its staff ID");
      const key = `${type}:${id}`;
      if (!isDashboardTechnician({ id, type })) continue;
      const datacom = datacomByRow.get(row) ?? false;
      for (const allocationDate of dates) {
        const allocation = normalizeAllocation(row, company.id, allocationDate, key);
        if (allocation && month) allocation.key += `:${allocationDate}`;
        if (!allocation) continue;
        if (datacom) { excluded.add(allocation.key); continue; }
        // Keep booked people visible even if they were archived, added after the
        // last roster scan, or absent from the schedulable staff list.
        if (!people.has(key)) people.set(key, { key, id, name: String(staff?.Name ?? id), type, position: "Scheduled staff", companies: [company.id], staffIds: { [company.id]: Number(staff?.ID) }, availability: { [company.id]: null } });
        else if (!people.get(key)!.companies.includes(company.id)) {
          const person = people.get(key)!;
          person.companies.push(company.id);
          person.staffIds[company.id] = Number(staff?.ID);
          person.availability[company.id] = null;
        }
        if (allocation.type === "activity") allocation.title = roster.activities[`${company.id}:${allocation.reference}`] ?? `Activity ${allocation.reference}`;
        if (!allocations.has(allocation.key)) { allocations.set(allocation.key, allocation); local.push(allocation); }
      }
    }
    const ids = [...new Set(local.map(allocation => allocation.jobId).filter((id): id is number => id !== null))];
    try {
      for (let i = 0; i < ids.length; i += 100) {
        const jobs = await listWorkforcePages(`${base}/jobs/?ID=in(${ids.slice(i, i + 100).join(",")})&columns=ID,Name,Stage,Customer,Site`);
        const byId = new Map(jobs.map(job => [Number(job.ID), job]));
        for (const allocation of local) {
          const job = byId.get(allocation.jobId ?? -1);
          if (!job) continue;
          allocation.title = String(job.Name || `Job #${job.ID}`);
          allocation.stage = String(job.Stage ?? "");
          const customer = job.Customer as Row | undefined, site = job.Site as Row | undefined;
          allocation.customer = String(customer?.CompanyName ?? customer?.Name ?? "");
          allocation.site = String(site?.Name ?? "");
        }
      }
    } catch { warnings.push(`Job descriptions could not be refreshed for ${company.name}. Schedule references and hours are still shown.`); }
  });
  const byPerson = new Map<string, Allocation[]>();
  for (const allocation of allocations.values()) {
    const list = byPerson.get(allocation.personKey) ?? [];
    list.push(allocation);
    byPerson.set(allocation.personKey, list);
  }
  return {
    filterVersion: WORKFORCE_FILTER_VERSION, excludedDatacomAllocations: excluded.size,
    date, ...(month ? { month, workingDays: dates.filter(day => { const weekday = new Date(`${day}T12:00:00Z`).getUTCDay(); return weekday !== 0 && weekday !== 6; }).length } : {}), timezone: process.env.SIMPRO_TIME_ZONE ?? "Australia/Sydney",
    fetchedAt: Date.now(), rosterFetchedAt: roster.fetchedAt, stale: false,
    companies: roster.companies, warnings,
    people: [...people.values()].map(person => month ? summarizeMonth(person, month, byPerson.get(person.key) ?? []) : summarizePerson(person, date, byPerson.get(person.key) ?? [])).sort((a, b) => a.name.localeCompare(b.name)),
    refreshSeconds: SCHEDULE_TTL / 1000, rosterRefreshSeconds: ROSTER_TTL / 1000,
  };
}

export async function isDatacomSchedule(row: Row, company: number, sections = new Map<string, Row[]>(), force = false): Promise<boolean> {
  if (String(row.Type).toLowerCase() !== "job") return false;
  const project = row.Project as Row | undefined;
  const ccId = Number(project?.CostCenterID ?? String(row.Reference ?? "").split("-")[1]);
  if (company === 1 && ccId === 366467) return true;
  const embedded = (row.CostCenter ?? project?.CostCenter) as Row | undefined;
  let name = String(embedded?.Name ?? "").trim();
  if (!name) {
    const jobId = Number(project?.ProjectID ?? String(row.Reference ?? "").split("-")[0]);
    const sectionId = Number(project?.SectionID);
    if (!jobId || !sectionId || !ccId) throw new Error("A job booking cannot be checked for DATACOM");
    const sectionKey = `${company}:${jobId}:${sectionId}`;
    let centres = sections.get(sectionKey);
    if (!centres) {
      const cached = sectionCache.get(sectionKey);
      if (!force && cached && cached.expires > Date.now()) centres = cached.rows;
      else {
        let pending = sectionInflight.get(sectionKey);
        if (!pending) {
          pending = listWorkforcePages(`/api/v1.0/companies/${company}/jobs/${jobId}/sections/${sectionId}/costCenters/`).finally(() => sectionInflight.delete(sectionKey));
          sectionInflight.set(sectionKey, pending);
        }
        centres = await pending;
      }
      if (sectionCache.size >= 2000) sectionCache.delete(sectionCache.keys().next().value!);
      sectionCache.set(sectionKey, { rows: centres, expires: Date.now() + SECTION_TTL });
      sections.set(sectionKey, centres);
    }
    // Match the job cost-centre ID, not the first cost centre in a section.
    const centre = centres.find(item => Number(item.ID) === ccId);
    name = String((centre?.CostCenter as Row | undefined)?.Name ?? centre?.Name ?? "").trim();
    if (!name) throw new Error("A job cost centre could not be checked for DATACOM");
  }
  return name.toLowerCase().startsWith("datacom");
}

export async function getWorkforceDay(date: string, force = false): Promise<WorkforceSnapshot> {
  return getWorkforcePeriod(date, force);
}

export async function getWorkforceMonth(month: string, force = false): Promise<WorkforceSnapshot> {
  monthDates(month);
  return getWorkforcePeriod(month, force, month);
}

async function getWorkforcePeriod(date: string, force = false, month?: string): Promise<WorkforceSnapshot> {
  let previous = state.snapshots.get(date);
  const historyWarnings: string[] = [];
  if (month && !previous) {
    try { previous = await readSavedMonth(month); }
    catch { historyWarnings.push("Saved history could not be read. Existing files have been preserved."); }
  }
  const sydneyDate = (at: number | Date) => new Intl.DateTimeFormat("en-CA", { timeZone: process.env.SIMPRO_TIME_ZONE ?? "Australia/Sydney", year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
  const today = sydneyDate(new Date());
  const currentMonth = today.slice(0, 7);
  // Past months are locked to the app's saved copy, so later edits or
  // deletions in Simpro never change them (Sync now included). The one
  // exception is a single closing copy: if the saved copy was taken while the
  // month was still running, it is refreshed once in the first three days
  // after the month ends so the last bookings are included.
  if (month && month < currentMonth && previous?.savedAt) {
    const takenDuringMonth = sydneyDate(previous.fetchedAt).slice(0, 7) <= month;
    const [y, m] = month.split("-").map(Number);
    const closeBy = new Date(Date.UTC(y, m, 3)).toISOString().slice(0, 10); // 3rd of the next month
    const closing = takenDuringMonth && today <= closeBy && !state.pending.has(date) && (state.retryAfter.get(date) ?? 0) <= Date.now();
    if (closing) getFreshPeriod(date, true, month, previous, historyWarnings).catch(() => {}); // background; served on the next poll
    return { ...previous, archived: true, savedMonths: await listSavedMonths().catch(() => []) };
  }
  return getFreshPeriod(date, force, month, previous, historyWarnings);
}

async function getFreshPeriod(date: string, force: boolean, month: string | undefined, previous: WorkforceSnapshot | undefined, historyWarnings: string[]): Promise<WorkforceSnapshot> {
  if (!force && (state.retryAfter.get(date) ?? 0) > Date.now()) {
    if (previous) return { ...previous, stale: true, error: "Simpro refresh failed. Retrying automatically." };
    throw new Error("Simpro is temporarily unavailable. Retrying automatically.");
  }
  if (!force && previous && Date.now() - previous.fetchedAt < SCHEDULE_TTL) return previous;
  // A complete snapshot up to five minutes old is served at once while a
  // fresh one loads in the background (the page polls again within a minute),
  // so opening Capacity does not wait on Simpro.
  const servePrevious = !force && !!previous && !previous.stale && !previous.archived && Date.now() - previous.fetchedAt < STALE_SERVE_MS;
  let pending = state.pending.get(date);
  if (!pending) {
    pending = fetchDay(month ? `${month}-01` : date, force, month).then(async snapshot => {
      snapshot.warnings.push(...historyWarnings);
      if (month) {
        try { snapshot = await saveMonth(snapshot); }
        catch { snapshot.warnings.push("This refresh could not be saved to monthly history. Earlier saved records are preserved."); }
        snapshot.savedMonths = await listSavedMonths().catch(() => []);
      }
      state.snapshots.delete(date);
      state.snapshots.set(date, snapshot);
      while (state.snapshots.size > MAX_DATES) state.snapshots.delete(state.snapshots.keys().next().value!);
      state.retryAfter.delete(date);
      return snapshot;
    }).catch(error => {
      state.retryAfter.set(date, Date.now() + SCHEDULE_TTL);
      if (previous) return { ...previous, stale: true, error: "Simpro refresh failed. Showing the last complete snapshot." };
      throw error;
    }).finally(() => state.pending.delete(date));
    state.pending.set(date, pending);
  }
  if (servePrevious) { pending.catch(() => {}); return previous!; }
  return pending;
}
