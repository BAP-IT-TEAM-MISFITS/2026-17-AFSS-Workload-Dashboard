// Pure helpers for the auditor leave-planning calendar on /capacity.
import type { Allocation } from "./workforceTypes";

export const DAY_ALLOWANCE = 8; // user-confirmed hours per auditor per weekday

// "2026-11" plus the following `count - 1` months, e.g. Nov, Dec, Jan, Feb.
export function monthsFrom(start: string, count: number): string[] {
  const [y, m] = start.split("-").map(Number);
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 + i, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  });
}

// "2026-12" moved by `delta` months, e.g. addMonths("2027-01", -1) = "2026-12".
export function addMonths(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

// Sunday-first weeks for a month; days outside the month are null.
export function calendarWeeks(month: string): (string | null)[][] {
  const [y, m] = month.split("-").map(Number);
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const lead = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(); // Sun=0
  const cells: (string | null)[] = Array(lead).fill(null);
  for (let d = 1; d <= days; d++) cells.push(`${month}-${String(d).padStart(2, "0")}`);
  while (cells.length % 7) cells.push(null);
  const weeks: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

export function isWeekend(date: string): boolean {
  const [y, m, d] = date.split("-").map(Number);
  const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return day === 0 || day === 6;
}

export type DayStatus = "weekend" | "holiday" | "free" | "partial" | "full" | "over";

export type DaySummary = {
  date: string;
  hours: number;          // all booked hours (jobs + activities)
  jobHours: number;
  activityHours: number;
  unknownHours: boolean;  // a booking without hours: never call the day free
  items: Allocation[];
  status: DayStatus;
};

export function summarizeDay(date: string, allocations: Allocation[], holidays: Set<string>): DaySummary {
  const items = allocations.filter(a => a.date === date)
    .sort((a, b) => (a.intervals[0]?.[0] ?? 0) - (b.intervals[0]?.[0] ?? 0));
  const round = (n: number) => Math.round(n * 100) / 100;
  const jobHours = round(items.filter(a => a.type === "job").reduce((s, a) => s + (a.hours ?? 0), 0));
  const activityHours = round(items.filter(a => a.type !== "job").reduce((s, a) => s + (a.hours ?? 0), 0));
  const hours = round(jobHours + activityHours);
  const unknownHours = items.some(a => a.hours == null);
  let status: DayStatus;
  if (isWeekend(date)) status = "weekend";
  else if (holidays.has(date) && !items.length) status = "holiday";
  else if (hours === 0 && !unknownHours) status = "free";
  else if (hours > DAY_ALLOWANCE) status = "over";
  else if (hours === DAY_ALLOWANCE) status = "full";
  else status = "partial";
  return { date, hours, jobHours, activityHours, unknownHours, items, status };
}

// Weekdays in the month with no bookings and no public holiday: candidate leave days.
export function freeWeekdays(month: string, allocations: Allocation[], holidays: Set<string>): string[] {
  return calendarWeeks(month).flat().filter((d): d is string => !!d)
    .filter(d => summarizeDay(d, allocations, holidays).status === "free");
}
