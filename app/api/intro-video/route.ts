import { NextResponse, type NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";
import { promises as fs } from "fs";
import { join } from "path";
import { gcsRead } from "../../lib/gcsCache";
import { persistJson } from "../../lib/persistJson";

// Who has already seen the introduction video, by signed-in email:
// { "person@redadair.com.au": "2026-11-27T01:23:45.000Z" }.
// Anyone not listed gets the video once, automatically, on their next visit.
const DATA_FILE = join(process.cwd(), "data", "intro-video-seen.json");
const GCS_KEY   = "data-intro-video-seen.json";

type Seen = Record<string, string>;

async function readSeen(): Promise<Seen> {
  if (process.env.GCS_BUCKET && process.env.AFSS_LOCAL_ONLY !== "1") {
    // Live: Cloud Storage only. A local file baked into the image must never
    // mark people as having seen the video.
    const remote = await gcsRead(GCS_KEY);
    try { return remote ? JSON.parse(remote) as Seen : {}; } catch { return {}; }
  }
  try { return JSON.parse(await fs.readFile(DATA_FILE, "utf-8")) as Seen; } catch { return {}; }
}

async function email(req: NextRequest): Promise<string | null> {
  const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
  return typeof token?.email === "string" && token.email ? token.email.toLowerCase() : null;
}

export async function GET(req: NextRequest) {
  const who = await email(req);
  if (!who) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const seen = await readSeen();
  return NextResponse.json({ seen: who in seen }, { headers: { "Cache-Control": "no-store" } });
}

// Saves are queued so two people finishing at the same moment don't overwrite each other.
let queue: Promise<unknown> = Promise.resolve();

export async function POST(req: NextRequest) {
  const who = await email(req);
  if (!who) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const save = queue.then(async () => {
    const seen = await readSeen();
    if (who in seen) return;
    seen[who] = new Date().toISOString();
    await persistJson(DATA_FILE, GCS_KEY, JSON.stringify(seen, null, 2));
  });
  queue = save.catch(() => {});
  try {
    await save;
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[intro-video] could not save:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Could not save" }, { status: 503 });
  }
}
