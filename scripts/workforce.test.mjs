import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import { createRequire } from 'node:module';
import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import { tmpdir } from 'node:os';

function load(file, context = {}) {
  const source = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  vm.runInNewContext(compiled, { exports, ...context });
  return exports;
}
const math = load('app/lib/workforceMath.ts');
const plain = value => JSON.parse(JSON.stringify(value));
const date = '2026-11-20'; // Friday
const rules = [{ StartDate: 'Friday', StartTime: '08:00', EndDate: 'Friday', EndTime: '17:00' }];
const person = { key: 'employee:7', id: 7, name: 'Technician', type: 'employee', position: '', companies: [1], staffIds: { 1: 7 }, availability: { 1: rules } };
const allocation = (start, end, overrides = {}) => ({ key: `${start}:${end}`, personKey: person.key, company: 1, type: 'job', reference: '10-20', jobId: 10, title: '', customer: '', site: '', stage: '', intervals: [[start, end]], hours: (end - start) / 60, timesComplete: true, ...overrides });

test('auditor remaining hours use the confirmed eight-hour day, not missing or twelve-hour API windows', () => {
  const auditor = { ...person, id: 1581, availability: { 1: [] } };
  const row = math.summarizePerson(auditor, date, [allocation(480, 870)]);
  assert.equal(row.workingHours, 8);
  assert.equal(row.allocatedHours, 6.5);
  assert.equal(row.remainingHours, 1.5);
  assert.equal(row.freeHours, null, 'Unknown working windows remain separate from the allowance');
  const ryan = math.summarizePerson({ ...auditor, id: 15, availability: { 1: [{ ...rules[0], StartTime: '06:00', EndTime: '18:00' }] } }, date, [allocation(480, 975)]);
  assert.equal(ryan.availableHours, 12);
  assert.equal(ryan.workingHours, 8);
  assert.equal(ryan.remainingHours, 0);
  assert.equal(ryan.overbookedHours, 0.25);
  assert.equal(math.summarizePerson({ ...auditor, id: 1753 }, date, []).remainingHours, 8);
  assert.equal(math.summarizePerson(auditor, '2026-11-21', []).workingHours, 0);
  assert.equal(math.summarizePerson(auditor, date, [allocation(480, 540, { hours: null })]).remainingHours, null);
  assert.equal(math.summarizePerson(auditor, date, [allocation(480, 960, { type: 'activity' })]).remainingHours, 0);
});

test('missing availability is unknown, never eight hours or zero capacity', () => {
  const row = math.summarizePerson({ ...person, availability: { 1: [] } }, date, []);
  assert.equal(row.availableHours, null);
  assert.equal(row.freeHours, null);
  assert.equal(row.allocatedHours, 0);
});

test('jobs outside working hours do not consume unbooked working windows', () => {
  const row = math.summarizePerson(person, date, [allocation(420, 480), allocation(540, 600)]);
  assert.equal(row.allocatedHours, 2);
  assert.equal(row.freeHours, 8);
  assert.equal(row.outsideAvailabilityHours, 1);
});
test('partial-day leave occupies its exact time, not the entire day', () => {
  const row = math.summarizePerson(person, date, [allocation(540, 600, { type: 'activity', jobId: null })]);
  assert.equal(row.availableHours, 9);
  assert.equal(row.activityHours, 1);
  assert.equal(row.freeHours, 8);
});
test('overlapping jobs retain booked hours but subtract occupied time once', () => {
  const row = math.summarizePerson(person, date, [allocation(480, 600), allocation(540, 660)]);
  assert.equal(row.jobHours, 4);
  assert.equal(row.freeHours, 6);
  assert.equal(row.overlappingHours, 1);
});
test('shared staff availability is not multiplied across companies', () => {
  const row = math.summarizePerson({ ...person, companies: [1, 8], availability: { 1: rules, 8: rules } }, date, [allocation(480, 540), allocation(600, 660, { company: 8 })]);
  assert.equal(row.availableHours, 9);
  assert.equal(row.freeHours, 7);
});
test('conflicting company availability is flagged instead of guessed', () => {
  const row = math.summarizePerson({ ...person, companies: [1, 8], availability: { 1: rules, 8: [{ ...rules[0], EndTime: '12:00' }] } }, date, []);
  assert.equal(row.availableHours, null);
  assert.ok(row.issues.includes('Availability differs between companies'));
});
test('configured non-working day has zero availability and outside-hours booking', () => {
  const row = math.summarizePerson(person, '2026-11-21', [allocation(480, 540)]);
  assert.equal(row.availableHours, 0);
  assert.equal(row.freeHours, 0);
  assert.equal(row.outsideAvailabilityHours, 1);
});
test('overnight weekly availability spans two days correctly', () => {
  const overnight = [{ StartDate: 'Friday', StartTime: '22:00', EndDate: 'Friday', EndTime: '02:00' }];
  assert.deepEqual(plain(math.availabilityForDate(overnight, date)), [[1320, 1440]]);
  assert.deepEqual(plain(math.availabilityForDate(overnight, '2026-11-21')), [[0, 120]]);
  assert.deepEqual(plain(math.availabilityForDate(overnight, '2026-11-22')), []);
});
test('previous-day overnight allocations are clipped to the selected day', () => {
  const row = { ID: 99, Date: '2026-11-19', Type: 'job', CostCenter: { Name: 'AFSS' }, Reference: '10-20', TotalHours: 4, Blocks: [{ StartTime: '22:00', EndTime: '02:00', Hrs: 4 }] };
  const normalized = math.normalizeAllocation(row, 1, date, person.key);
  assert.deepEqual(plain(normalized.intervals), [[0, 120]]);
  assert.equal(normalized.hours, 2);
});
test('missing block times cannot produce a free-capacity figure', () => {
  const normalized = math.normalizeAllocation({ ID: 1, Date: date, Type: 'job', CostCenter: { Name: 'AFSS' }, TotalHours: 2, Blocks: [{ StartTime: '08:00', EndTime: '09:00', Hrs: 1 }, { Hrs: 1 }] }, 1, date, person.key);
  const row = math.summarizePerson(person, date, [normalized]);
  assert.equal(row.freeHours, null);
  assert.ok(row.issues.includes('Some allocation times are missing'));
});
test('zero hours stays zero and impossible dates are rejected', () => {
  assert.equal(math.normalizeAllocation({ ID: 1, Date: date, Type: 'job', CostCenter: { Name: 'AFSS' }, TotalHours: 0, Blocks: [] }, 1, date, person.key).hours, 0);
  assert.equal(math.validDate('2026-02-30'), false);
  assert.equal(math.validDate('2026-11-20'), true);
});

function sourceWith(fetch, clock = Date, history = { WORKFORCE_FILTER_VERSION: 'monthly-no-datacom-v1', readSavedMonth: async () => undefined, listSavedMonths: async () => [], saveMonth: async snapshot => snapshot }) {
  return load('app/lib/workforceSource.ts', {
    require: name => name === './workforceHistory' ? history : math, Date: clock, structuredClone, URL, AbortSignal,
    process: { env: { SIMPRO_BASE_URL: 'https://simpro.test', SIMPRO_TOKEN: 'fixture' } },
    setTimeout: callback => callback(), fetch,
  });
}
const response = (data, status = 200) => ({ ok: status === 200, status, headers: { get: () => null }, json: async () => data });
test('DATACOM classification matches the specific cost centre and fails closed if unresolved', async () => {
  const source = sourceWith(async () => response([{ ID: 11, Name: 'DATACOM: Contracts' }, { ID: 12, CostCenter: { Name: 'AFSS' } }]));
  assert.equal(await source.isDatacomSchedule({ Type: 'job', CostCenter: { Name: ' DATACOM - Door works ' } }, 1), true);
  assert.equal(await source.isDatacomSchedule({ Type: 'job', Project: { CostCenterID: 366467 } }, 1), true);
  assert.equal(await source.isDatacomSchedule({ Type: 'job', Project: { ProjectID: 1, SectionID: 2, CostCenterID: 12 } }, 1), false);
  assert.equal(await source.isDatacomSchedule({ Type: 'activity' }, 1), false);
  await assert.rejects(source.isDatacomSchedule({ Type: 'job', Project: { ProjectID: 1, SectionID: 2, CostCenterID: 99 } }, 1), /could not be checked/);
});

test('DATACOM bookings are removed before totals, counts, overlaps and history are calculated', async () => {
  let saved;
  const history = { WORKFORCE_FILTER_VERSION: 'monthly-no-datacom-v1', readSavedMonth: async () => saved, listSavedMonths: async () => saved ? ['2020-11'] : [], saveMonth: async snapshot => saved = { ...snapshot, savedAt: 12345 } };
  const source = sourceWith(async url => {
    const pathname = new URL(url).pathname;
    if (pathname === '/api/v1.0/companies/') return response([{ ID: 1, Name: 'One' }]);
    if (pathname.endsWith('/staff/')) return response([{ ID: 15, TypeId: 15, Type: 'employee' }]);
    if (pathname.endsWith('/employees/')) return response([{ ID: 15, Name: 'Ryan', Availability: [] }]);
    if (pathname.endsWith('/schedules/')) return response(['DATACOM: Contracts', 'AFSS'].map((name, index) => ({ ID: index + 1, Date: '2020-11-02', Type: 'job', CostCenter: { Name: name }, Staff: { ID: 15, TypeId: 15, Type: 'employee' }, TotalHours: 2, Blocks: [{ StartTime: '08:00', EndTime: '10:00', Hrs: 2 }] })));
    return response([]);
  }, Date, history);
  const result = await source.getWorkforceMonth('2020-11');
  assert.equal(result.excludedDatacomAllocations, 1);
  assert.equal(result.people[0].allocatedHours, 2);
  assert.equal(result.people[0].allocations.length, 1);
  assert.equal(result.people[0].overlappingHours, 0);
  assert.equal(saved.people[0].remainingHours, 166);
  const restarted = sourceWith(async () => { throw new Error('Simpro unavailable'); }, Date, history);
  const archived = await restarted.getWorkforceMonth('2020-11');
  assert.equal(archived.archived, true);
  assert.equal(archived.people[0].remainingHours, 166);
  const forced = await restarted.getWorkforceMonth('2020-11', true);
  assert.equal(forced.archived, true, 'Sync now on a past month keeps the saved copy');
  assert.equal(forced.people[0].remainingHours, 166);
  assert.equal(saved.people[0].remainingHours, 166, 'A past month is never re-read from Simpro');
});

test('monthly history survives reload, retains revisions, skips identical content and rejects stale saves', async () => {
  const directory = await fs.mkdtemp(path.join(tmpdir(), 'afss-history-test-'));
  const require = createRequire(import.meta.url);
  const gcsOff = { gcsEnabled: () => false, gcsList: async () => [], gcsReadStrict: async () => null, gcsWrite: async () => false };
  const history = () => load('app/lib/workforceHistory.ts', { require: name => name === './workforceMath' ? math : name === './gcsCache' ? gcsOff : require(name), process: { env: { AFSS_WORKFORCE_HISTORY_DIR: directory } } });
  try {
    const store = history();
    const snapshot = { month: '2020-11', date: '2020-11-01', filterVersion: store.WORKFORCE_FILTER_VERSION, stale: false, fetchedAt: 1, people: [], companies: [], workingDays: 21 };
    await store.saveMonth(snapshot);
    await store.saveMonth({ ...snapshot, fetchedAt: 2 });
    let files = await fs.readdir(path.join(directory, store.WORKFORCE_FILTER_VERSION, '2020-11'));
    assert.equal(files.length, 1, 'Unchanged polling does not create duplicate revisions');
    await store.saveMonth({ ...snapshot, workingDays: 22 });
    files = await fs.readdir(path.join(directory, store.WORKFORCE_FILTER_VERSION, '2020-11'));
    assert.equal(files.length, 2);
    assert.equal((await history().readSavedMonth('2020-11')).workingDays, 22);
    assert.deepEqual(plain(await history().listSavedMonths()), ['2020-11']);
    await assert.rejects(store.saveMonth({ ...snapshot, stale: true }), /Only complete/);
    await assert.rejects(store.readSavedMonth('../outside'), /valid month/);
  } finally {
    assert.ok(path.resolve(directory).startsWith(path.resolve(tmpdir()) + path.sep));
    await fs.rm(directory, { recursive: true, force: true });
  }
});
test('a past month keeps the app copy after Simpro deletes its schedules', async () => {
  // Saved on 30 Nov 2020 with one booking; Simpro later returns nothing.
  const saved = { month: '2020-11', date: '2020-11-01', filterVersion: 'monthly-no-datacom-v1', stale: false, fetchedAt: Date.parse('2020-11-30T01:00:00Z'), savedAt: 1, warnings: [], companies: [], people: [{ key: 'p', name: 'Ryan', allocations: [{ key: 'a' }], remainingHours: 150 }] };
  let simproCalls = 0;
  const history = { WORKFORCE_FILTER_VERSION: 'monthly-no-datacom-v1', readSavedMonth: async () => saved, listSavedMonths: async () => ['2020-11'], saveMonth: async () => { throw new Error('must not save'); } };
  const lateClock = class extends Date { constructor(...a) { super(...(a.length ? a : [Date.parse('2020-12-20T01:00:00Z')])); } static now() { return Date.parse('2020-12-20T01:00:00Z'); } };
  const source = sourceWith(async () => { simproCalls++; return response([]); }, lateClock, history);
  for (const force of [false, true]) {
    const result = await source.getWorkforceMonth('2020-11', force);
    assert.equal(result.archived, true);
    assert.equal(result.people[0].allocations.length, 1, 'saved booking still shown');
  }
  assert.equal(simproCalls, 0, 'Simpro is not asked about a closed month');
});

test('a closing copy is taken once, in the background, just after the month ends', async () => {
  const saved = { month: '2020-11', date: '2020-11-01', filterVersion: 'monthly-no-datacom-v1', stale: false, fetchedAt: Date.parse('2020-11-29T01:00:00Z'), savedAt: 1, warnings: [], companies: [], people: [{ key: 'p', name: 'Ryan', allocations: [], remainingHours: 150 }] };
  let simproCalls = 0;
  const history = { WORKFORCE_FILTER_VERSION: 'monthly-no-datacom-v1', readSavedMonth: async () => saved, listSavedMonths: async () => ['2020-11'], saveMonth: async snapshot => ({ ...snapshot, savedAt: 2 }) };
  const at = Date.parse('2020-12-01T01:00:00Z'); // 1 Dec, Sydney
  const clock = class extends Date { constructor(...a) { super(...(a.length ? a : [at])); } static now() { return at; } };
  const source = sourceWith(async () => { simproCalls++; return response([]); }, clock, history);
  const first = await source.getWorkforceMonth('2020-11');
  assert.equal(first.archived, true);
  assert.equal(first.savedAt, 1, 'saved copy served straight away');
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(simproCalls > 0, 'closing copy requested');
});

test('monthly allowance counts weekdays including leap years and subtracts bookings before clamping', () => {
  assert.equal(math.monthDates('2028-02').length, 29);
  assert.throws(() => math.monthDates('2026-13'));
  const auditor = { ...person, id: 1581 };
  const entries = [allocation(480, 1080, { date: '2026-11-02', hours: 10 }), allocation(480, 960, { date: '2026-11-03', type: 'activity', hours: 8 })];
  const row = math.summarizeMonth(auditor, '2026-11', entries);
  assert.equal(row.workingHours, 168);
  assert.equal(row.allocatedHours, 18);
  assert.equal(row.remainingHours, 150, 'Subtract the monthly total, not a sum of clamped daily remaining values');
  assert.equal(row.overlappingHours, 0, 'Bookings on different days do not overlap');
  assert.equal(row.activityHours, 8);
  assert.equal(math.summarizeMonth(auditor, '2026-11', [allocation(480, 540, { date, hours: null })]).remainingHours, null);
});

test('monthly sync paginates the full range, clips overnight boundaries, isolates caches and retains stale totals', async () => {
  let fail = false;
  const block = (id, day, start, end, hrs, type = 'job') => ({ ID: id, Date: day, Type: type, CostCenter: { Name: 'AFSS' }, Staff: { ID: 15, TypeId: 15, Type: 'employee' }, TotalHours: hrs, Blocks: [{ StartTime: start, EndTime: end, Hrs: hrs }] });
  const source = sourceWith(async url => {
    const parsed = new URL(url), path = parsed.pathname;
    if (path === '/api/v1.0/companies/') return response([{ ID: 1, Name: 'One' }]);
    if (path.endsWith('/staff/')) return response([{ ID: 15, TypeId: 15, Type: 'employee' }]);
    if (path.endsWith('/employees/')) return response([{ ID: 15, Name: 'Ryan', Availability: [] }]);
    if (path.endsWith('/schedules/')) {
      if (!parsed.searchParams.get('Date').startsWith('between')) return response([]);
      assert.equal(parsed.searchParams.get('Date'), 'between(2026-10-31,2026-11-30)');
      if (parsed.searchParams.get('page') === '1') return response(Array.from({ length: 250 }, (_, i) => ({ ...block(i, '2026-11-02', '08:00', '09:00', 1), Staff: { ID: 9999, TypeId: 9999, Type: 'employee' } })));
      if (fail) return response([], 503);
      return response([block(500, '2026-10-31', '22:00', '02:00', 4), block(501, '2026-11-30', '22:00', '02:00', 4), block(502, '2026-11-05', '08:00', '16:00', 8, 'activity')]);
    }
    return response([]);
  });
  const month = await source.getWorkforceMonth('2026-11');
  assert.equal(month.month, '2026-11');
  assert.equal(month.workingDays, 21);
  assert.equal(month.people.length, 1);
  assert.equal(month.people[0].allocatedHours, 12);
  assert.equal(month.people[0].remainingHours, 156);
  assert.deepEqual(plain(month.people[0].allocations.map(a => a.date)), ['2026-11-01', '2026-11-05', '2026-11-30']);
  const day = await source.getWorkforceDay('2026-11-05');
  assert.equal(day.people[0].allocatedHours, 0, 'Daily and monthly caches are separate');
  fail = true;
  const stale = await source.getWorkforceMonth('2026-11', true);
  assert.equal(stale.stale, true);
  assert.equal(stale.people[0].remainingHours, 156);
});
test('explicit sync refreshes both working hours and bookings, deduplicates and recovers after failure', async () => {
  let end = '17:00', booked = false, fail = false, rosterReads = 0;
  const source = sourceWith(async url => {
    const parsed = new URL(url), path = parsed.pathname;
    if (path === '/api/v1.0/companies/') { rosterReads++; return response([{ ID: 1, Name: 'One' }]); }
    if (path.endsWith('/staff/')) return response([{ ID: 15, TypeId: 15, Type: 'employee', Name: 'Ryan Gordon' }]);
    if (path.endsWith('/employees/')) return response([{ ID: 15, Name: 'Ryan Gordon', Archived: false, Availability: [{ ...rules[0], EndTime: end }] }]);
    if (path.endsWith('/schedules/')) {
      if (fail) return response([], 503);
      return response(booked && parsed.searchParams.get('Date') === date ? [{ ID: 1, Type: 'job', CostCenter: { Name: 'AFSS' }, Date: date, TotalHours: 2, Staff: { ID: 15, TypeId: 15, Type: 'employee' }, Blocks: [{ StartTime: '08:00', EndTime: '10:00', Hrs: 2 }] }] : []);
    }
    return response([]);
  });
  const first = await source.getWorkforceDay(date);
  assert.equal(first.people[0].freeHours, 9);
  end = '16:00'; booked = true;
  assert.equal(await source.getWorkforceDay(date), first);
  const [updated, shared] = await Promise.all([source.getWorkforceDay(date, true), source.getWorkforceDay(date, true)]);
  assert.equal(updated, shared);
  assert.equal(rosterReads, 2);
  assert.equal(updated.people[0].availableHours, 8);
  assert.equal(updated.people[0].allocatedHours, 2);
  assert.equal(updated.people[0].freeHours, 6);
  fail = true;
  const stale = await source.getWorkforceDay(date, true);
  assert.equal(stale.stale, true);
  assert.equal(stale.people[0].freeHours, 6);
  assert.equal((await source.getWorkforceDay(date)).stale, true, 'A failed explicit sync stays marked stale on ordinary reads');
  fail = false; end = '15:00';
  const recovered = await source.getWorkforceDay(date, true);
  assert.equal(recovered.stale, false);
  assert.equal(recovered.people[0].freeHours, 5);
});
test('roster pagination includes people beyond the first 250 records', async () => {
  const calls = [];
  const source = sourceWith(async url => {
    calls.push(url);
    return response(new URL(url).searchParams.get('page') === '1' ? Array.from({ length: 250 }, (_, ID) => ({ ID })) : [{ ID: 999 }]);
  });
  const rows = await source.listWorkforcePages('/staff/');
  assert.equal(rows.length, 251);
  assert.equal(rows[250].ID, 999);
  assert.equal(calls.length, 2);
});
test('a failed later page never returns a partial roster', async () => {
  const source = sourceWith(async url => response(new URL(url).searchParams.get('page') === '1' ? Array.from({ length: 250 }, (_, ID) => ({ ID })) : [], new URL(url).searchParams.get('page') === '1' ? 200 : 503));
  await assert.rejects(source.listWorkforcePages('/staff/'), /HTTP 503/);
});
test('snapshots discover all companies, deduplicate staff, retain unscheduled people and flag refresh failure', async () => {
  let now = 1_000_000, fail = false, staffCount = 2, calls = 0;
  class Clock extends Date { static now() { return now; } }
  const source = sourceWith(async url => {
    calls++;
    const path = new URL(url).pathname;
    if (fail && path.includes('/schedules/')) return response([], 503);
    if (path.endsWith('/schedules/')) return response([{ ID: 999, Type: 'job', CostCenter: { Name: 'AFSS' }, Reference: '55-66', Date: date, TotalHours: 1, Staff: { ID: 9999, TypeId: 9999, Type: 'employee', Name: 'Outside team' }, Blocks: [{ StartTime: '08:00', EndTime: '09:00', Hrs: 1 }] }]);
    if (path === '/api/v1.0/companies/') return response([{ ID: 1, Name: 'One' }, { ID: 8, Name: 'Eight' }]);
    if (path.endsWith('/staff/')) return response(Array.from({ length: staffCount }, (_, i) => ({ ID: [15, 1581, 1753, 9999][i], Name: `Person ${i}`, Type: 'employee', TypeId: [15, 1581, 1753, 9999][i] })));
    if (path.endsWith('/employees/')) return response(Array.from({ length: staffCount }, (_, i) => ({ ID: [15, 1581, 1753, 9999][i], Name: `Person ${i}`, Archived: false, Availability: rules })));
    return response([]);
  }, Clock);
  const [first, shared] = await Promise.all([source.getWorkforceDay(date), source.getWorkforceDay(date)]);
  assert.equal(first.people.length, 2);
  assert.equal(first, shared);
  assert.deepEqual(plain(first.people[0].companies), [1, 8]);
  assert.equal(first.people[0].freeHours, 9);
  const before = calls;
  await source.getWorkforceDay(date);
  assert.equal(calls, before);
  now += 301_000; staffCount = 4;
  assert.equal((await source.getWorkforceDay(date)).people.length, 3, 'Original team appears on refresh; unrelated technicians are excluded');
  now += 61_000; fail = true;
  // A complete snapshot under five minutes old is served at once while the
  // refresh runs in the background; the failure is flagged on the next read.
  const served = await source.getWorkforceDay(date);
  assert.equal(served.stale, false);
  assert.equal(served.people.length, 3);
  await new Promise(resolve => setTimeout(resolve, 50));
  const stale = await source.getWorkforceDay(date);
  assert.equal(stale.stale, true);
  assert.equal(stale.people.length, 3);
});
