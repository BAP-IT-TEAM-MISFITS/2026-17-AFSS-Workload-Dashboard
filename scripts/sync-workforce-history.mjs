import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';
import nextEnv from '@next/env';

// Read-only Simpro backfill. Store records in the project, never in .next.
nextEnv.loadEnvConfig(process.cwd(), false, { info() {}, error() {} });
process.env.AFSS_LOCAL_ONLY = '1';
process.env.AFSS_WORKFORCE_HISTORY_DIR = resolve('data/workforce-history');
const require = createRequire(import.meta.url);
const modules = new Map();
function load(name) {
  if (modules.has(name)) return modules.get(name);
  const exports = {};
  modules.set(name, exports);
  const source = readFileSync(resolve('app/lib', `${name}.ts`), 'utf8');
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, {
    exports, require: dependency => dependency.startsWith('./') ? load(dependency.slice(2)) : require(dependency),
    process, fetch, URL, AbortSignal, structuredClone, setTimeout, Intl,
  });
  return exports;
}
const math = load('workforceMath');
const source = load('workforceSource');
const history = load('workforceHistory');
const month = process.argv[2] ?? new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()).slice(0, 7);
math.monthDates(month);
const priorMonths = Number(process.argv[3] ?? 6);
if (!Number.isInteger(priorMonths) || priorMonths < 0 || priorMonths > 120) throw new Error('Prior months must be between 0 and 120');
for (let offset = 0; offset <= priorMonths; offset++) {
  const cursor = new Date(`${month}-01T12:00:00Z`);
  cursor.setUTCMonth(cursor.getUTCMonth() - offset);
  const selected = cursor.toISOString().slice(0, 7);
  console.log(`Syncing ${selected} (DATACOM excluded)...`);
  try {
    const snapshot = await source.getWorkforceMonth(selected);
    if (snapshot.stale || !snapshot.savedAt) throw new Error(snapshot.error ?? snapshot.warnings.join(' ') ?? 'Month was not saved');
    console.log(JSON.stringify({ month: selected, savedAt: snapshot.savedAt, excluded: snapshot.excludedDatacomAllocations, people: snapshot.people.map(person => ({ name: person.name, booked: person.allocatedHours, remaining: person.remainingHours, overbooked: person.overbookedHours })) }));
  } catch (error) {
    console.error(`${selected}: ${error.message}`);
    process.exitCode = 1;
  }
}
console.log('Saved months:', (await history.listSavedMonths()).join(', '));
