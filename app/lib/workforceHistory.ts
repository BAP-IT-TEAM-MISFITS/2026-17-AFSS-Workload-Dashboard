import { promises as fs } from "node:fs";
import * as path from "node:path";
import { randomUUID } from "node:crypto";
import { monthDates } from "./workforceMath";
import type { WorkforceSnapshot } from "./workforceTypes";

export const WORKFORCE_FILTER_VERSION = "monthly-no-datacom-v1";
function root() {
  return path.join(process.env.AFSS_WORKFORCE_HISTORY_DIR ?? path.resolve("data/workforce-history"), WORKFORCE_FILTER_VERSION);
}
export async function listSavedMonths(): Promise<string[]> {
  try {
    const entries = await fs.readdir(root(), { withFileTypes: true });
    return entries.filter(entry => entry.isDirectory() && /^\d{4}-(0[1-9]|1[0-2])$/.test(entry.name)).map(entry => entry.name).sort().reverse();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}
export async function readSavedMonth(month: string): Promise<WorkforceSnapshot | undefined> {
  monthDates(month);
  const directory = path.join(root(), month);
  let names: string[];
  try { names = await fs.readdir(directory); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined; throw error; }
  const name = names.filter(name => /^\d+-[\w-]+\.json$/.test(name)).sort().at(-1);
  if (!name) return undefined;
  const saved = JSON.parse(await fs.readFile(path.join(directory, name), "utf8")) as WorkforceSnapshot;
  if (saved.month !== month || saved.filterVersion !== WORKFORCE_FILTER_VERSION || saved.stale || !saved.savedAt || !Array.isArray(saved.people)) {
    throw new Error("Saved month failed validation");
  }
  return saved;
}
export async function saveMonth(snapshot: WorkforceSnapshot): Promise<WorkforceSnapshot> {
  if (!snapshot.month || snapshot.stale || snapshot.filterVersion !== WORKFORCE_FILTER_VERSION) throw new Error("Only complete DATACOM-excluded months can be saved");
  monthDates(snapshot.month);
  const previous = await readSavedMonth(snapshot.month);
  const content = (value: WorkforceSnapshot) => JSON.stringify([value.people, value.companies, value.workingDays, value.excludedDatacomAllocations]);
  if (previous && content(previous) === content(snapshot)) return { ...snapshot, savedAt: previous.savedAt, archived: false };
  const directory = path.join(root(), snapshot.month);
  await fs.mkdir(directory, { recursive: true });
  // Every refresh is a new revision. Atomic rename keeps incomplete files out
  // of history; old successful records are never overwritten or pruned.
  const saved = { ...snapshot, savedAt: Math.max(Date.now(), (previous?.savedAt ?? 0) + 1), archived: false };
  const name = `${saved.savedAt}-${randomUUID()}`;
  const temporary = path.join(directory, `${name}.tmp`);
  await fs.writeFile(temporary, JSON.stringify(saved), { encoding: "utf8", flag: "wx" });
  await fs.rename(temporary, path.join(directory, `${name}.json`));
  return saved;
}
