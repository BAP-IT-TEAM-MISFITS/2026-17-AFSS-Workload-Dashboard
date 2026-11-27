import { NextResponse } from "next/server";
import { promises as fs } from "fs";
import { join } from "path";
import { gcsRead } from "../../lib/gcsCache";
import { persistJson } from "../../lib/persistJson";

const DATA_FILE = join(process.cwd(), "data", "technical-supply.json");
const GCS_KEY   = "data-technical-supply.json";

async function read(): Promise<number> {
  // GCS is the source of truth — a stale copy of DATA_FILE is baked into every
  // container image, so it must never shadow saved edits.
  try {
    const remote = await gcsRead(GCS_KEY);
    if (remote) {
      const data = JSON.parse(remote) as { hours: number };
      fs.writeFile(DATA_FILE, remote, "utf-8").catch(() => {});
      return Number(data.hours) || 0;
    }
  } catch {}
  // Fall back to local file (dev without GCS_BUCKET, or GCS outage)
  try {
    const data = JSON.parse(await fs.readFile(DATA_FILE, "utf-8")) as { hours: number };
    return Number(data.hours) || 0;
  } catch {}
  return 0;
}

export async function GET() {
  return NextResponse.json({ hours: await read() }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request) {
  try {
    const body = await req.json() as { hours: unknown };
    // Number(null) and Number("") are 0 — a blank entry must not wipe the saved figure.
    const raw = body?.hours;
    const hours = typeof raw === "number" || (typeof raw === "string" && raw.trim() !== "") ? Number(raw) : NaN;
    if (!Number.isFinite(hours) || hours < 0) return NextResponse.json({ error: "Hours must be a non-negative number" }, { status: 400 });
    const json = JSON.stringify({ hours }, null, 2);
    await persistJson(DATA_FILE, GCS_KEY, json);
    return NextResponse.json({ ok: true, hours });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 503 });
  }
}
