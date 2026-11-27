import nextEnv from '@next/env';
import jwt from 'next-auth/jwt';
import { writeFileSync } from 'node:fs';
nextEnv.loadEnvConfig(process.cwd());
const month = process.argv[2] ?? new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()).slice(0, 7);
const token = await jwt.encode({ secret: process.env.NEXTAUTH_SECRET, token: { name: 'Local verification', email: 'review@localhost' }, maxAge: 3600 });
const response = await fetch(`http://localhost:3000/api/workforce?month=${month}&force=1`, { headers: { Cookie: `next-auth.session-token=${token}` }, signal: AbortSignal.timeout(300000) });
if (!response.ok) throw new Error(`Dashboard HTTP ${response.status}`);
const snapshot = await response.json();
if (snapshot.stale) throw new Error('Dashboard did not refresh successfully');
console.log('Fresh dashboard snapshot received; checking individual Simpro days.');
const dates = [];
for (let d = new Date(`${month}-01T12:00:00Z`); d.toISOString().startsWith(month); d.setUTCDate(d.getUTCDate() + 1)) dates.push(d.toISOString().slice(0, 10));
const prior = new Date(`${month}-01T12:00:00Z`); prior.setUTCDate(prior.getUTCDate() - 1);
const workdays = dates.filter(day => ![0, 6].includes(new Date(day + 'T12:00:00Z').getUTCDay())).length;
const round = n => Math.round(n * 100) / 100;
async function list(path) {
  const rows = [];
  for (let page = 1; page <= 100; page++) {
    let res;
    for (let attempt = 0; attempt < 4; attempt++) {
      res = await fetch(`${process.env.SIMPRO_BASE_URL}${path}${path.includes('?') ? '&' : '?'}pageSize=250&page=${page}`, { headers: { Authorization: `Bearer ${process.env.SIMPRO_TOKEN.replace(/^\uFEFF/, '').trim()}` }, signal: AbortSignal.timeout(30000) });
      if (res.status !== 429 && res.status < 500) break;
      await new Promise(resolve => setTimeout(resolve, 1000 * 2 ** attempt));
    }
    if (!res.ok) throw new Error(`Simpro HTTP ${res.status}`);
    const body = await res.json(); const items = Array.isArray(body) ? body : body.Result;
    if (!Array.isArray(items)) throw new Error('Invalid list');
    rows.push(...items); if (items.length < 250) return rows;
  }
  throw new Error('Pagination incomplete');
}
const ids = new Set([15, 1581, 1753]);
const raw = new Map();
const tasks = snapshot.companies.flatMap(company => [prior.toISOString().slice(0,10), ...dates].map(date => ({ company: company.id, date })));
for (let i = 0; i < tasks.length; i += 3) {
  await Promise.all(tasks.slice(i, i+3).map(async ({ company, date }) => {
    for (const row of await list(`/api/v1.0/companies/${company}/schedules/?Date=${date}`)) {
      if (row.Date !== date) throw new Error('Day filter was not respected');
      if (row.Staff?.Type?.toLowerCase() === 'employee' && ids.has(Number(row.Staff.TypeId ?? row.Staff.ID))) raw.set(`${company}:${row.ID}`, { company, row });
    }
  }));
}
console.log(`Retrieved ${raw.size} auditor schedule rows from ${tasks.length} individual day queries.`);
const centres = new Map(); const allocations = []; const excluded = []; const problems = [];
const mins = value => { const [h,m] = String(value).split(':').map(Number); return h*60+m; };
for (const [key, { company, row }] of raw) {
  let name = row.CostCenter?.Name ?? row.Project?.CostCenter?.Name;
  if (String(row.Type).toLowerCase() === 'job' && !name) {
    const p = row.Project;
    const path = `/api/v1.0/companies/${company}/jobs/${p.ProjectID}/sections/${p.SectionID}/costCenters/`;
    if (!centres.has(path)) centres.set(path, await list(path));
    const cc = centres.get(path).find(cc => Number(cc.ID) === Number(p.CostCenterID));
    name = cc?.CostCenter?.Name ?? cc?.Name;
    if (!name) throw new Error(`Unresolved cost centre for ${key}`);
  }
  const datacom = String(row.Type).toLowerCase() === 'job' && /^datacom/i.test(String(name).trim());
  for (const date of dates) {
    const offset = (Date.parse(row.Date) - Date.parse(date)) / 60000;
    const intervals = [];
    let partialHours = 0;
    for (const block of row.Blocks ?? []) {
      const start = mins(block.StartTime), end = mins(block.EndTime);
      const finish = end < start ? end + 1440 : end;
      const a = Math.max(0, start + offset), b = Math.min(1440, finish + offset);
      if (b > a) { intervals.push([a,b]); partialHours += Number(block.Hrs) * (b-a)/(finish-start); }
    }
    if (date !== row.Date && !intervals.length) continue;
    const normal = date === row.Date && (row.Blocks ?? []).every(block => mins(block.EndTime) >= mins(block.StartTime));
    const hours = normal ? Number(row.TotalHours) : round(partialHours);
    if (!Number.isFinite(hours)) problems.push(`Unknown hours: ${key}:${date}`);
    const item = { key: `${key}:${date}`, id: Number(row.Staff.TypeId ?? row.Staff.ID), date, type: row.Type.toLowerCase(), hours, intervals };
    (datacom ? excluded : allocations).push(item);
  }
}
const results = snapshot.people.map(person => {
  const items = allocations.filter(item => item.id === person.id);
  const booked = round(items.reduce((n,item) => n+item.hours,0));
  const jobs = round(items.filter(item => item.type === 'job').reduce((n,item) => n+item.hours,0));
  const expected = { workingHours: workdays*8, allocatedHours: booked, jobHours: jobs, activityHours: round(booked-jobs), remainingHours: round(Math.max(0, workdays*8-booked)), overbookedHours: round(Math.max(0,booked-workdays*8)) };
  const discrepancies = Object.entries(expected).filter(([field,value]) => Math.abs(person[field]-value) > .01).map(([field,value]) => ({field, expected:value, displayed:person[field]}));
  const displayed = new Map(person.allocations.map(a => [a.key,a]));
  for (const item of items) if (!displayed.has(item.key) || Math.abs(displayed.get(item.key).hours-item.hours) > .01) discrepancies.push({allocation:item.key});
  for (const item of person.allocations) if (!items.some(raw => raw.key === item.key)) discrepancies.push({unexpected:item.key});
  return { id:person.id, name:person.name, ...expected, allocations:items.length, excludedBookings:excluded.filter(item=>item.id===person.id).length, overlappingHours:person.overlappingHours, issues:person.issues, discrepancies };
});
if (excluded.length !== snapshot.excludedDatacomAllocations) problems.push('Excluded allocation count mismatch');
const result = { month, checkedAt:new Date().toISOString(), fetchedAt:snapshot.fetchedAt, workdays, companies:snapshot.companies.map(c=>c.id), dayQueries:tasks.length, rawRows:raw.size, excluded:excluded.length, problems, results };
writeFileSync('artifacts/technician-hours-audit.json', JSON.stringify(result,null,2));
console.log(JSON.stringify(result,null,2));
if (problems.length || results.some(r=>r.discrepancies.length)) process.exitCode=1;
