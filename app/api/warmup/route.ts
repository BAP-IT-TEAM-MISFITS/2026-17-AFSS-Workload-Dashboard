import { NextResponse } from "next/server";
import { warmAll } from "../../lib/simpro";
import { warmLeave } from "../leave/core";
import { warmTechSupport } from "../tech-support/core";
import { warmAfacProspect } from "../afac-prospect/core";
import { getWorkforceMonth } from "../../lib/workforceSource";
import { addMonths } from "../../lib/calendarMath";

export const maxDuration = 300;

export async function GET() {
  const [results] = await Promise.all([
    warmAll(),
    warmLeave(),
    warmTechSupport(),
    warmAfacProspect(),
    // Keeps the app's own monthly capacity copy saved even when nobody opens
    // the page; last month is included so its closing copy is taken.
    (async () => {
      const month = new Intl.DateTimeFormat("en-CA", { timeZone: process.env.SIMPRO_TIME_ZONE ?? "Australia/Sydney", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()).slice(0, 7);
      await getWorkforceMonth(month);
      await getWorkforceMonth(addMonths(month, -1));
    })().catch(error => console.error("[warmup] capacity:", error instanceof Error ? error.message : error)),
  ]);
  return NextResponse.json(
    { ok: true, results },
    { headers: { "Cache-Control": "no-store" } }
  );
}
