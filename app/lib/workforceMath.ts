import type { Allocation, AvailabilityRule, Interval, WorkforcePerson, WorkforceRow } from "./workforceTypes";

const weekdays = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
export function validDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
}
export function timeMinutes(value: unknown): number | null {
  if (typeof value !== "string" || !/^(?:[01]\d|2[0-3]):[0-5]\d$|^24:00$/.test(value)) return null;
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}
export function mergeIntervals(intervals: Interval[]): Interval[] {
  const merged: Interval[] = [];
  for (const [start, end] of [...intervals].filter(([start, end]) => end > start).sort((a, b) => a[0] - b[0])) {
    const last = merged[merged.length - 1];
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else merged.push([start, end]);
  }
  return merged;
}
export function intervalMinutes(intervals: Interval[]): number {
  return mergeIntervals(intervals).reduce((sum, [start, end]) => sum + end - start, 0);
}
function intersectionMinutes(left: Interval[], right: Interval[]): number {
  const result: Interval[] = [];
  for (const a of mergeIntervals(left)) for (const b of mergeIntervals(right)) {
    if (Math.min(a[1], b[1]) > Math.max(a[0], b[0])) result.push([Math.max(a[0], b[0]), Math.min(a[1], b[1])]);
  }
  return intervalMinutes(result);
}
// Availability is a weekly range in Simpro, not an assumed eight-hour shift.
export function availabilityForDate(rules: AvailabilityRule[] | null, date: string): Interval[] | null {
  if (!rules?.length) return null;
  const day = new Date(`${date}T12:00:00Z`).getUTCDay();
  const result: Interval[] = [];
  for (const rule of rules) {
    const firstDay = weekdays.indexOf(String(rule.StartDate).toLowerCase());
    const lastDay = weekdays.indexOf(String(rule.EndDate).toLowerCase());
    const start = timeMinutes(rule.StartTime), end = timeMinutes(rule.EndTime);
    if (firstDay < 0 || lastDay < 0 || start === null || end === null) return null;
    const from = firstDay * 1440 + start;
    let to = lastDay * 1440 + end;
    if (to < from) to += firstDay === lastDay ? 1440 : 7 * 1440;
    for (const offset of [-7 * 1440, 0, 7 * 1440]) {
      const a = Math.max(0, from + offset - day * 1440);
      const b = Math.min(1440, to + offset - day * 1440);
      if (b > a) result.push([a, b]);
    }
  }
  return mergeIntervals(result);
}
function round(value: number): number { return Math.round(value * 100) / 100; }

export function monthDates(month: string): string[] {
  if (!/^\d{4}-\d{2}$/.test(month) || !validDate(`${month}-01`)) throw new Error("Use a valid month in YYYY-MM format.");
  const dates: string[] = [];
  const cursor = new Date(`${month}-01T12:00:00Z`);
  while (cursor.toISOString().startsWith(month)) {
    dates.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return dates;
}

export function summarizeMonth(person: WorkforcePerson, month: string, allocations: Allocation[]): WorkforceRow {
  const days = monthDates(month).map(date => summarizePerson(person, date, allocations.filter(item => item.date === date)));
  const sum = (field: "workingHours" | "allocatedHours" | "jobHours" | "activityHours" | "availableHours" | "freeHours" | "outsideAvailabilityHours") =>
    days.some(day => day[field] === null) ? null : round(days.reduce((total, day) => total + (day[field] ?? 0), 0));
  const workingHours = sum("workingHours"), allocatedHours = sum("allocatedHours");
  return {
    ...person, allocations: [...allocations].sort((a, b) => (a.date ?? "").localeCompare(b.date ?? "") || (a.intervals[0]?.[0] ?? 0) - (b.intervals[0]?.[0] ?? 0)),
    workingHours, allocatedHours, jobHours: sum("jobHours"), activityHours: sum("activityHours"),
    remainingHours: workingHours === null || allocatedHours === null ? null : round(Math.max(0, workingHours - allocatedHours)),
    overbookedHours: workingHours === null || allocatedHours === null ? null : round(Math.max(0, allocatedHours - workingHours)),
    availableHours: sum("availableHours"), freeHours: sum("freeHours"), outsideAvailabilityHours: sum("outsideAvailabilityHours"),
    overlappingHours: round(days.reduce((total, day) => total + day.overlappingHours, 0)),
    availabilityIntervals: [], issues: [...new Set(days.flatMap(day => day.issues))],
  };
}

export function summarizePerson(person: WorkforcePerson, date: string, allocations: Allocation[]): WorkforceRow {
  const issues: string[] = [];
  const configured = person.companies.map(company => availabilityForDate(person.availability[company] ?? null, date));
  const known = configured.filter((value): value is Interval[] => value !== null);
  const fingerprints = new Set(known.map(value => JSON.stringify(value)));
  const availabilityKnown = known.length === configured.length && fingerprints.size === 1;
  if (known.length !== configured.length) issues.push("Simpro working windows are unavailable; the confirmed daily working-hours allowance is used.");
  if (fingerprints.size > 1) issues.push("Availability differs between companies");
  const availability = availabilityKnown ? known[0] : [];
  const occupied = allocations.flatMap(allocation => allocation.intervals);
  const missingHours = allocations.some(allocation => allocation.hours === null);
  const missingTimes = allocations.some(allocation => !allocation.timesComplete);
  if (missingHours) issues.push("Some allocation hours are missing");
  if (missingTimes) issues.push("Some allocation times are missing");
  const rawMinutes = allocations.reduce((sum, allocation) => sum + intervalMinutes(allocation.intervals), 0);
  const uniqueMinutes = intervalMinutes(occupied);
  const overlap = round((rawMinutes - uniqueMinutes) / 60);
  if (overlap > 0) issues.push("Overlapping allocations");
  const availableMinutes = intervalMinutes(availability);
  const covered = intersectionMinutes(availability, occupied);
  const sumHours = (items: Allocation[]) => items.some(item => item.hours === null) ? null : round(items.reduce((sum, item) => sum + (item.hours ?? 0), 0));
  // User-confirmed auditor allowance. Simpro Availability is a scheduling window
  // (Ryan's is 06:00–18:00), not the contracted eight-hour working day.
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  const workingHours = isDashboardTechnician(person) ? (weekday === 0 || weekday === 6 ? 0 : 8) : null;
  const bookedHours = sumHours(allocations);
  const remainingHours = workingHours !== null && bookedHours !== null ? round(Math.max(0, workingHours - bookedHours)) : null;
  const overbookedHours = workingHours !== null && bookedHours !== null ? round(Math.max(0, bookedHours - workingHours)) : null;
  return {
    ...person,
    allocations,
    workingHours, remainingHours, overbookedHours,
    availableHours: availabilityKnown ? round(availableMinutes / 60) : null,
    allocatedHours: sumHours(allocations),
    jobHours: sumHours(allocations.filter(item => item.type === "job")),
    activityHours: sumHours(allocations.filter(item => item.type !== "job")),
    freeHours: availabilityKnown && !missingTimes ? round((availableMinutes - covered) / 60) : null,
    outsideAvailabilityHours: availabilityKnown && !missingTimes ? round((uniqueMinutes - covered) / 60) : null,
    overlappingHours: overlap,
    availabilityIntervals: availability,
    issues,
  };
}

export function normalizeAllocation(block: Record<string, unknown>, company: number, date: string, personKey: string): Allocation | null {
  const blockDate = String(block.Date ?? "");
  if (!validDate(blockDate)) throw new Error("Schedule date is missing or invalid");
  const dayOffset = (Date.parse(`${blockDate}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / 60000;
  const intervals: Interval[] = [];
  const blocks = Array.isArray(block.Blocks) ? block.Blocks as Record<string, unknown>[] : [];
  let clippedHours = 0;
  let hoursKnown = blocks.length > 0;
  for (const part of blocks) {
    const start = timeMinutes(part.StartTime), end = timeMinutes(part.EndTime);
    if (start === null || end === null) { hoursKnown = false; continue; }
    const finish = end < start ? end + 1440 : end;
    const from = Math.max(0, start + dayOffset), to = Math.min(1440, finish + dayOffset);
    if (to <= from) continue;
    intervals.push([from, to]);
    const hours = part.Hrs == null ? NaN : Number(part.Hrs);
    if (!Number.isFinite(hours) || hours < 0 || finish === start) hoursKnown = false;
    else clippedHours += hours * (to - from) / (finish - start);
  }
  if (dayOffset !== 0 && !intervals.length) return null;
  const total = block.TotalHours == null ? NaN : Number(block.TotalHours);
  // Prefer the API's daily total when the complete row falls on this day.
  const completeDay = dayOffset === 0 && blocks.every(part => {
    const start = timeMinutes(part.StartTime), end = timeMinutes(part.EndTime);
    return start !== null && end !== null && end >= start;
  });
  const hours = completeDay && Number.isFinite(total) && total >= 0 ? total : hoursKnown ? round(clippedHours) : null;
  const project = block.Project && typeof block.Project === "object" ? block.Project as Record<string, unknown> : {};
  const type = String(block.Type ?? "unknown").toLowerCase();
  const reference = String(block.Reference ?? "");
  const jobId = type === "job" ? Number(project.ProjectID ?? reference.split("-")[0]) || null : null;
  return {
    key: `${company}:${String(block.ID)}`,
    date,
    personKey, company, type, reference, jobId,
    title: jobId ? `Job #${jobId}` : `${type} ${reference}`,
    customer: "", site: "", stage: "", intervals: mergeIntervals(intervals), hours,
    timesComplete: blocks.length > 0 && blocks.every(part => timeMinutes(part.StartTime) !== null && timeMinutes(part.EndTime) !== null),
  };
}

// Scope requested by the user; names, working hours and allocations still come from Simpro.
export function isDashboardTechnician(person: { id: number; type: string }): boolean {
  return person.type === "employee" && [1581, 15, 1753].includes(person.id);
}
