// Feature tests for the dashboard's recent features: Job # links, Jobs page
// company/stage rules, Demand vs supply maths, refresh countdown, and manual
// saves (technical supply, local-only persistence). No network, no Simpro.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

function load(file, context = {}) {
  const source = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  vm.runInNewContext(compiled, { exports, URL, AbortSignal, setTimeout, clearTimeout, console, ...context });
  return exports;
}

const nextServer = { NextResponse: { json: (data, options = {}) => ({ data, status: options.status ?? 200, headers: options.headers ?? {} }) } };

// ---------- Job # links to Simpro ----------
const links = load('app/lib/simproLinks.ts');

test('Job # links use the confirmed Simpro job address for every company', () => {
  assert.equal(links.simproJobUrl('454949'), 'https://redmen.simprosuite.com/staff/editProject.php?jobID=454949'); // RM
  assert.equal(links.simproJobUrl('454950'), 'https://redmen.simprosuite.com/staff/editProject.php?jobID=454950'); // AE
  assert.equal(links.simproJobUrl(12345), 'https://redmen.simprosuite.com/staff/editProject.php?jobID=12345');
  assert.equal(links.simproJobUrl(' 77 '), 'https://redmen.simprosuite.com/staff/editProject.php?jobID=77');
});

test('cells that are not a plain job number never become links', () => {
  for (const value of ['', '  ', null, undefined, '0', '-5', '12.5', '12a', 'abc', '1e5', '45 49', '454949&x=1', 'javascript:alert(1)', {}, [], NaN]) {
    assert.equal(links.simproJobUrl(value), null, `expected no link for ${JSON.stringify(value)}`);
  }
});

test('Jobs page renders the Job column through the link helper in a new tab', () => {
  const page = readFileSync(new URL('../app/jobs/page.tsx', import.meta.url), 'utf8');
  assert.match(page, /col === 0 && simproJobUrl\(val\)/);
  assert.match(page, /target="_blank"/);
  assert.match(page, /rel="noopener noreferrer"/);
  // Job is the first column of every header set, so col 0 is always the job number.
  for (const [, body] of page.matchAll(/const (?:HEADERS\w*|RAW_HEADERS)[^=]*=\s*([\s\S]*?);\n/g)) {
    for (const [, first] of body.matchAll(/\[\s*"([^"]+)"/g)) assert.equal(first, 'Job');
  }
});

// ---------- Jobs page: company and stage rules ----------
function simproWithJobs(jobs) {
  const urls = [];
  const simpro = load('app/lib/simpro.ts', {
    process: { env: {} },
    fetch: async url => { urls.push(String(url)); return { ok: true, status: 200, headers: { get: () => null }, json: async () => (String(url).includes('page=1') ? jobs : []) }; },
    require: name => {
      if (name === 'fs') return { promises: { writeFile: async () => {}, readFile: async () => { throw new Error('none'); } } };
      if (name === 'path') return { join: (...parts) => parts.join('/') };
      if (name === 'os') return { default: { tmpdir: () => '/tmp' } };
      return { gcsWrite: async () => true, gcsRead: async () => null };
    },
  });
  return { simpro, urls };
}
const CFSP = { ID: 1126, Name: 'A CFSP' };
const OTHER = { ID: 9, Name: 'Someone else' };
const sample = [{ ID: 1, Technicians: [CFSP] }, { ID: 2, Technicians: [OTHER] }, { ID: 3, Technicians: [OTHER, CFSP] }, { ID: 4 }];

for (const [company, name] of [[1, 'RM'], [10, 'AE']]) {
  test(`${name} Complete tab keeps A CFSP jobs only`, async () => {
    const { simpro, urls } = simproWithJobs(sample);
    const jobs = await simpro.fetchCFSPJobs(company, 'Complete');
    assert.deepEqual(jobs.map(j => j.ID), [1, 3]);
    assert.match(urls[0], new RegExp(`/companies/${company}/jobs/.*Stage=Complete`));
  });
}

test('CHUBB/AFAC Complete tab keeps every job', async () => {
  const { simpro } = simproWithJobs(sample);
  assert.deepEqual((await simpro.fetchCFSPJobs(8, 'Complete')).map(j => j.ID), [1, 2, 3, 4]);
});

test('Complete is refreshed in the background for all three companies', () => {
  const { simpro } = simproWithJobs([]);
  const combos = JSON.parse(JSON.stringify(simpro.WARM_COMBOS));
  for (const company of [1, 8, 10]) for (const stage of ['Pending', 'Progress', 'Complete']) {
    assert.ok(combos.some(c => c.company === company && c.stage === stage), `${company}/${stage} missing`);
  }
});

test('job data API accepts only Pending, Progress and Complete', async () => {
  const route = load('app/api/data/route.ts', {
    require: name => name === 'next/server' ? nextServer : {
      CACHE_TTL: 300000,
      readCacheRaw: async () => ({ data: [{ ID: 1 }], ts: Date.now() }),
      fetchAndCacheDeduped: async () => [],
    },
  });
  for (const stage of ['Pending', 'Progress', 'Complete']) {
    assert.equal((await route.GET({ url: `https://app.test/api/data?company=1&stage=${stage}` })).status, 200, stage);
  }
  for (const stage of ['complete', 'Quote', 'Archived', 'Pending&x=1', '']) {
    assert.equal((await route.GET({ url: `https://app.test/api/data?company=1&stage=${encodeURIComponent(stage)}` })).status, 400, stage);
  }
});

// ---------- Workload status rules ----------
const { statusKey } = load('app/lib/jobStatus.ts');

test('Progress means attendance complete for RM and CHUBB, but a booked audit for AE', () => {
  assert.equal(statusKey({ Stage: 'Progress', _company: 1, _scheduledDate: '2026-11-30' }), 'complete');
  assert.equal(statusKey({ Stage: 'Progress', _company: 8 }), 'complete');
  assert.equal(statusKey({ Stage: 'Progress', _company: 10, _scheduledDate: '2026-11-30' }), 'scheduled');
  assert.equal(statusKey({ Stage: 'Progress', _company: 10 }), 'tentative');
});

test('Pending jobs split into scheduled, tentative and awaiting client info', () => {
  assert.equal(statusKey({ Stage: 'Pending', _company: 1, _scheduledDate: '2026-12-01' }), 'scheduled');
  assert.equal(statusKey({ Stage: 'Pending', _company: 1 }), 'tentative');
  assert.equal(statusKey({ Stage: 'Pending', _company: 1, Status: { Name: 'Awaiting Client Info' } }), 'awaiting');
});

// ---------- Demand vs supply ----------
const demand = load('app/lib/demandMath.ts');

test('weekdays per month match the calendar, including leap years', () => {
  assert.equal(demand.weekdaysInMonth(2026, 11), 21); // November 2026, user-confirmed
  assert.equal(demand.weekdaysInMonth(2026, 2), 20);
  assert.equal(demand.weekdaysInMonth(2028, 2), 21); // leap year: 29 Feb 2028 is a Tuesday
  assert.equal(demand.weekdaysInMonth(2026, 12), 23);
  let total = 0;
  for (let m = 1; m <= 12; m++) total += demand.weekdaysInMonth(2026, m);
  assert.equal(total, 261);
});

test('audit supply is 3 auditors x 8 hours x weekdays', () => {
  const r = demand.computeDemand({ year: 2026, month: 11, backlogHours: 0, afacProspectHours: 0, otherBillableHours: 0, investedHours: 0, qaHours: 0, technicalSupplyHours: 0 });
  assert.equal(r.supplyAuditHours, 504);
});

test('demand, excess and overall variance follow the report formulas', () => {
  const r = demand.computeDemand({ year: 2026, month: 11, backlogHours: 600, afacProspectHours: 41.25, otherBillableHours: 30, investedHours: 20, qaHours: 10, technicalSupplyHours: 40 });
  assert.equal(r.demandAuditHours, 641.25);
  assert.equal(r.excessAuditHours, 137.25);
  assert.equal(r.excessAuditDays, 137.25 / 8);
  assert.equal(r.demandTechHours, 60);
  assert.equal(r.excessTechHours, 20);
  assert.equal(r.excessTechDays, 2.5);
  assert.equal(r.supplyOverallHours, 544);
  assert.equal(r.demandOverallHours, 701.25);
  assert.equal(r.varianceHours, 157.25);
  assert.equal(r.varianceDays, 157.25 / 8);
  assert.equal(r.varianceWeeks, 157.25 / 40);
});

test('spare capacity shows as negative excess, never clamped', () => {
  const r = demand.computeDemand({ year: 2026, month: 11, backlogHours: 100, afacProspectHours: 0, otherBillableHours: 0, investedHours: 0, qaHours: 0, technicalSupplyHours: 16 });
  assert.equal(r.excessAuditHours, -404);
  assert.equal(r.excessTechHours, -16);
  assert.equal(r.varianceHours, -420);
});

// ---------- Refresh countdown ----------
const { countdownState, REFRESH_WINDOW_MS } = load('app/lib/countdown.ts');

test('countdown runs from snapshot time to five minutes later', () => {
  const at = Date.UTC(2026, 10, 26, 0, 0, 0);
  assert.equal(REFRESH_WINDOW_MS, 300000);
  assert.equal(countdownState(at, at).label, 'Next refresh in 5:00');
  assert.equal(countdownState(at, at).progress, 1);
  assert.equal(countdownState(at, at + 61_000).label, 'Next refresh in 3:59');
  assert.equal(countdownState(at, at + 299_001).label, 'Next refresh in 0:00');
  assert.equal(countdownState(at, at + 299_001).due, false);
  const due = countdownState(at, at + 300_000);
  assert.equal(due.due, true);
  assert.equal(due.label, 'Refreshing…');
  assert.equal(due.progress, 0);
});

test('countdown waits when there is no snapshot and caps a future snapshot', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(countdownState(null, Date.now()))), { left: null, label: 'Waiting for data', progress: 0, due: false });
  assert.equal(countdownState(1_000_000, 0).progress, 1);
});

// ---------- Manual saves ----------
function persist(env) {
  const writes = [];
  const mod = load('app/lib/persistJson.ts', {
    process: { env },
    require: name => name === 'fs'
      ? { promises: { writeFile: async (file, json) => { writes.push({ file, json }); } } }
      : { gcsWrite: async (key, json) => { writes.push({ key, json }); return env.GCS_OK !== '0'; } },
  });
  return { persistJson: mod.persistJson, writes };
}

test('local-only production preview saves to a local file', async () => {
  const { persistJson, writes } = persist({ NODE_ENV: 'production', AFSS_LOCAL_ONLY: '1' });
  await persistJson('data/x.json', 'x', '{"hours":5}');
  assert.deepEqual(writes, [{ file: 'data/x.json', json: '{"hours":5}' }]);
});

test('production without cloud storage refuses to pretend it saved', async () => {
  const { persistJson, writes } = persist({ NODE_ENV: 'production' });
  await assert.rejects(persistJson('data/x.json', 'x', '{}'), /Cloud storage is not configured/);
  assert.equal(writes.length, 0);
});

test('cloud save failure is reported, not swallowed', async () => {
  const { persistJson } = persist({ GCS_BUCKET: 'b', GCS_OK: '0' });
  await assert.rejects(persistJson('data/x.json', 'x', '{}'), /Cloud storage save failed/);
});

function technicalSupply(saved) {
  return load('app/api/technical-supply/route.ts', {
    process: { cwd: () => '/app' },
    require: name => {
      if (name === 'next/server') return nextServer;
      if (name === 'fs') return { promises: { writeFile: async () => {}, readFile: async () => { throw new Error('none'); } } };
      if (name === 'path') return { join: (...parts) => parts.join('/') };
      return { gcsRead: async () => null, persistJson: async (_f, _k, json) => { saved.push(JSON.parse(json)); } };
    },
  });
}

test('technical supply hours save valid numbers and reject bad input', async () => {
  const saved = [];
  const route = technicalSupply(saved);
  const post = hours => route.POST({ json: async () => ({ hours }) });
  assert.equal((await post(120)).status, 200);
  assert.equal((await post(0)).status, 200);
  assert.equal((await post('37.5')).status, 200);
  for (const bad of [-1, 'abc', null, undefined, '', '  ', true, Infinity, [5]]) assert.equal((await post(bad)).status, 400, String(bad));
  assert.deepEqual(saved, [{ hours: 120 }, { hours: 0 }, { hours: 37.5 }]);
});

test('technical supply reads 0 when nothing has been saved', async () => {
  const route = technicalSupply([]);
  assert.deepEqual(JSON.parse(JSON.stringify((await route.GET()).data)), { hours: 0 });
});

// ---------- Auditor calendar (leave planning) ----------
const cal = load('app/lib/calendarMath.ts');
const plainJson = v => JSON.parse(JSON.stringify(v));
const booking = (date, hours, type = 'job', start = 480) => ({ key: `${date}:${start}:${type}`, date, type, hours, intervals: hours == null ? [] : [[start, start + hours * 60]], jobId: type === 'job' ? 1 : null, title: '', customer: '', site: '', stage: '', company: 1, personKey: 'p', reference: '', timesComplete: true });

test('calendar shows this month and the next three, across the year end', () => {
  assert.deepEqual(plainJson(cal.monthsFrom('2026-11', 4)), ['2026-11', '2026-12', '2027-01', '2027-02']);
  assert.deepEqual(plainJson(cal.monthsFrom('2026-12', 4)), ['2026-12', '2027-01', '2027-02', '2027-03']);
});

test('previous month steps back across the year start', () => {
  assert.equal(cal.addMonths('2026-12', -1), '2026-11');
  assert.equal(cal.addMonths('2027-01', -1), '2026-12');
  assert.equal(cal.addMonths('2026-12', 1), '2027-01');
});

test('calendar weeks start on Sunday and hold every day of the month once', () => {
  const nov = cal.calendarWeeks('2026-11'); // 1 Nov 2026 is a Sunday
  assert.equal(nov[0][0], '2026-11-01');
  assert.equal(nov[0][6], '2026-11-07'); // Saturday ends the row
  for (const [month, days] of [['2026-11', 30], ['2026-12', 31], ['2027-02', 28], ['2028-02', 29]]) {
    const weeks = cal.calendarWeeks(month);
    assert.ok(weeks.every(w => w.length === 7));
    const flat = weeks.flat().filter(Boolean);
    assert.equal(flat.length, days, month);
    assert.equal(new Set(flat).size, days);
  }
  assert.equal(cal.calendarWeeks('2027-02')[0][0], null); // 1 Feb 2027 is a Monday
  assert.equal(cal.calendarWeeks('2027-02')[0][1], '2027-02-01');
});

test('day status: free, part booked, full, overbooked, weekend, holiday', () => {
  const none = new Set();
  assert.equal(cal.summarizeDay('2026-12-01', [], none).status, 'free');
  assert.equal(cal.summarizeDay('2026-12-01', [booking('2026-12-01', 3.5)], none).status, 'partial');
  assert.equal(cal.summarizeDay('2026-12-01', [booking('2026-12-01', 6), booking('2026-12-01', 2, 'activity', 900)], none).status, 'full');
  assert.equal(cal.summarizeDay('2026-12-01', [booking('2026-12-01', 8.5)], none).status, 'over');
  assert.equal(cal.summarizeDay('2026-12-05', [], none).status, 'weekend');
  assert.equal(cal.summarizeDay('2026-12-25', [], new Set(['2026-12-25'])).status, 'holiday');
  assert.equal(cal.summarizeDay('2026-12-25', [booking('2026-12-25', 4)], new Set(['2026-12-25'])).status, 'partial', 'work booked on a holiday still shows');
});

test('day totals split jobs and activities, only count that day, and sort by time', () => {
  const list = [booking('2026-12-02', 2, 'activity', 780), booking('2026-12-02', 4.25, 'job', 480), booking('2026-12-03', 8)];
  const day = cal.summarizeDay('2026-12-02', list, new Set());
  assert.equal(day.hours, 6.25);
  assert.equal(day.jobHours, 4.25);
  assert.equal(day.activityHours, 2);
  assert.deepEqual(day.items.map(i => i.intervals[0][0]), [480, 780]);
});

test('a booking with unknown hours never makes a day look free', () => {
  const day = cal.summarizeDay('2026-12-02', [booking('2026-12-02', null)], new Set());
  assert.equal(day.unknownHours, true);
  assert.notEqual(day.status, 'free');
});

test('free weekdays exclude weekends, holidays and booked days', () => {
  const free = cal.freeWeekdays('2026-12', [booking('2026-12-01', 1), booking('2026-12-02', 8)], new Set(['2026-12-25', '2026-12-28']));
  assert.equal(free.includes('2026-12-01'), false);
  assert.equal(free.includes('2026-12-02'), false);
  assert.equal(free.includes('2026-12-05'), false); // Saturday
  assert.equal(free.includes('2026-12-25'), false);
  assert.equal(free.length, 23 - 2 - 2);
});
