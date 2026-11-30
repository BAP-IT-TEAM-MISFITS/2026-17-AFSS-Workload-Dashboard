import { promises as fs } from "node:fs";
import * as path from "node:path";
import { randomUUID } from "node:crypto";
import { monthDates } from "./workforceMath";
import { gcsEnabled, gcsList, gcsReadStrict, gcsWrite } from "./gcsCache";
import type { WorkforceSnapshot } from "./workforceTypes";

// The app keeps its own copy of every month, so a month stays viewable even
// after Simpro changes or deletes the underlying schedules. On Cloud Run the
// copy lives in cloud storage (the container disk is wiped on every restart
// and redeploy); the local preview keeps it in data/workforce-history.
export const WORKFORCE_FILTER_VERSION = "monthly-no-datacom-v1";
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const REVISION = /^\d+-[\w-]+\.json$/;
const gcsPrefix = () => `workforce-history/${WORKFORCE_FILTER_VERSION}/`;
function root() {
  return path.join(process.env.AFSS_WORKFORCE_HISTORY_DIR ?? path.resolve("data/workforce-history"), WORKFORCE_FILTER_VERSION);
}
// Latest saved revision per month, so minute-by-minute polling does not
// re-download it before comparing.
const latest = new Map<string, WorkforceSnapshot>();

export async function listSavedMonths(): Promise<string[]> {
  if (gcsEnabled()) {
    const months = new Set((await gcsList(gcsPrefix())).map(name => name.slice(gcsPrefix().length).split("/")[0]).filter(month => MONTH.test(month)));
    return [...months].sort().reverse();
  }
  try {
    const entries = await fs.readdir(root(), { withFileTypes: true });
    return entries.filter(entry => entry.isDirectory() && MONTH.test(entry.name)).map(entry => entry.name).sort().reverse();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

export async function readSavedMonth(month: string): Promise<WorkforceSnapshot | undefined> {
  monthDates(month);
  const cached = latest.get(month);
  if (cached) return cached;
  let raw: string | null;
  if (gcsEnabled()) {
    const name = (await gcsList(`${gcsPrefix()}${month}/`)).map(key => key.split("/").at(-1)!).filter(name => REVISION.test(name)).sort().at(-1);
    if (!name) return undefined;
    raw = await gcsReadStrict(`${gcsPrefix()}${month}/${name}`);
    if (raw === null) return undefined;
  } else {
    const directory = path.join(root(), month);
    let names: string[];
    try { names = await fs.readdir(directory); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined; throw error; }
    const name = names.filter(name => REVISION.test(name)).sort().at(-1);
    if (!name) return undefined;
    raw = await fs.readFile(path.join(directory, name), "utf8");
  }
  const saved = JSON.parse(raw) as WorkforceSnapshot;
  if (saved.month !== month || saved.filterVersion !== WORKFORCE_FILTER_VERSION || saved.stale || !saved.savedAt || !Array.isArray(saved.people)) {
    throw new Error("Saved month failed validation");
  }
  latest.set(month, saved);
  return saved;
}

export async function saveMonth(snapshot: WorkforceSnapshot): Promise<WorkforceSnapshot> {
  if (!snapshot.month || snapshot.stale || snapshot.filterVersion !== WORKFORCE_FILTER_VERSION) throw new Error("Only complete DATACOM-excluded months can be saved");
  monthDates(snapshot.month);
  const previous = await readSavedMonth(snapshot.month);
  const content = (value: WorkforceSnapshot) => JSON.stringify([value.people, value.companies, value.workingDays, value.excludedDatacomAllocations]);
  if (previous && content(previous) === content(snapshot)) return { ...snapshot, savedAt: previous.savedAt, archived: false };
  // Every change is a new revision; old successful records are never
  // overwritten or pruned.
  const saved = { ...snapshot, savedAt: Math.max(Date.now(), (previous?.savedAt ?? 0) + 1), archived: false };
  const name = `${saved.savedAt}-${randomUUID()}`;
  const json = JSON.stringify(saved);
  if (gcsEnabled()) {
    if (!await gcsWrite(`${gcsPrefix()}${snapshot.month}/${name}.json`, json)) throw new Error("Cloud storage save failed");
  } else {
    const directory = path.join(root(), snapshot.month);
    await fs.mkdir(directory, { recursive: true });
    // Atomic rename keeps incomplete files out of history.
    const temporary = path.join(directory, `${name}.tmp`);
    await fs.writeFile(temporary, json, { encoding: "utf8", flag: "wx" });
    await fs.rename(temporary, path.join(directory, `${name}.json`));
  }
  latest.set(snapshot.month, saved);
  return saved;
}
