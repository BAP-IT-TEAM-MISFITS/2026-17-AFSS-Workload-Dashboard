import { NextResponse } from "next/server";
import { getWorkforceDay, getWorkforceMonth } from "../../lib/workforceSource";
import { validDate, monthDates } from "../../lib/workforceMath";

export const maxDuration = 300;
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const month = params.get("month");
  if (month !== null) {
    try { monthDates(month); } catch { return NextResponse.json({ error: "Use a valid month in YYYY-MM format." }, { status: 400 }); }
  }
  const date = params.get("date") ?? new Intl.DateTimeFormat("en-CA", { timeZone: process.env.SIMPRO_TIME_ZONE ?? "Australia/Sydney", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  if (!validDate(date)) return NextResponse.json({ error: "Use a valid date in YYYY-MM-DD format." }, { status: 400 });
  try {
    const force = params.get("force") === "1";
    const snapshot = month !== null ? await getWorkforceMonth(month, force) : await getWorkforceDay(date, force);
    return NextResponse.json(snapshot, { headers: { "Cache-Control": "no-store", "X-AFSS-Stale": snapshot.stale ? "1" : "0", "X-AFSS-Snapshot-At": String(snapshot.fetchedAt) } });
  } catch (error) {
    console.error("[workforce]", error instanceof Error ? error.message : "Refresh failed");
    return NextResponse.json({ error: "The complete Simpro workforce could not be retrieved. No partial totals are shown. The dashboard will retry automatically." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
