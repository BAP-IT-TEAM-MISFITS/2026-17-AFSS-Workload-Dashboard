import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import puppeteer from 'puppeteer';
import nextEnv from '@next/env';
import jwt from 'next-auth/jwt';

// Local browser review only. All business API calls use fixtures, including writes.
// No changes are sent to Simpro, GCS, or the application's persisted settings.
nextEnv.loadEnvConfig(process.cwd());
const origin = 'http://localhost:3000';
const output = 'artifacts/local-ui-review';
mkdirSync(output, { recursive: true });
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
const page = await browser.newPage();
const errors = [];
page.on('pageerror', error => errors.push(error.message));
await page.setViewport({ width: 1440, height: 1080, deviceScaleFactor: 1 });
const token = await jwt.encode({ secret: process.env.NEXTAUTH_SECRET, token: { name: 'Local review', email: 'review@localhost' }, maxAge: 3600 });
await browser.setCookie({ name: 'next-auth.session-token', value: token, url: origin, httpOnly: true, sameSite: 'Lax' });
const now = new Date();
const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-28`;
const requests = [];
let slowSources = false;
await page.setRequestInterception(true);
page.on('request', request => {
  const url = new URL(request.url());
  if (!url.pathname.startsWith('/api/')) return request.continue();
  requests.push({ path: url.pathname, method: request.method(), query: url.search });
  let body = [];
  if (url.pathname === '/api/auth/session') body = { user: { name: 'Local review', email: 'review@localhost' }, expires: new Date(Date.now() + 3600000).toISOString() };
  if (url.pathname === '/api/data') {
    const company = Number(url.searchParams.get('company'));
    const stage = url.searchParams.get('stage');
    body = Array.from({ length: stage === 'Pending' ? 12 : 4 }, (_, i) => ({ ID: company * 1000 + i + (stage === 'Progress' ? 100 : 0), Stage: stage, Name: 'Local review fixture', Status: { Name: stage === 'Progress' ? 'Attendance complete' : i % 3 === 0 ? 'Awaiting Client Info' : 'Scheduled', Color: '#449977' }, Total: { ExTax: 660 }, Totals: { ResourcesCost: { LaborHours: { Estimate: 4, Committed: 4 } } }, _scheduledHours: 4, _scheduledDate: date, DueDate: date, DateIssued: date, Customer: { CompanyName: 'Review customer' }, Site: { Name: 'Review site' }, Technicians: [{ ID: 1126, Name: 'Review technician' }] }));
  }
  if (url.pathname === '/api/leave') body = { team: [{ id: 1581, name: 'Review technician A', role: 'Primary APFS', monthlyHours: 64, leave: [] }, { id: 15, name: 'Review technician B', role: 'Technical Support', monthlyHours: 64, leave: [] }], publicHolidays: [] };
  if (url.pathname === '/api/intercompany') body = { hrs: '0', rmHrs: '2', aeHrs: '3', fiaHrs: '1' };
  if (url.pathname === '/api/afac-exclusions') body = { dates: [] };
  if (url.pathname === '/api/afac-prospect') body = { jobs: 6, hours: 24, dateFrom: date, dateTo: date, costCentreFiltered: true };
  if (url.pathname === '/api/tech-support') body = { otherBillable: { jobs: 8, hours: 32, amount: 3200 }, investedTime: { jobs: 3, hours: 12, amount: 1200 }, qualityAssurance: { jobs: 2, hours: 8, amount: 800 } };
  if (url.pathname === '/api/workforce') body = {
    month: url.searchParams.get('month'), date: url.searchParams.get('month') + '-01', workingDays: 21, savedAt: Date.now(), excludedDatacomAllocations: 2, savedMonths: [url.searchParams.get('month'), '2026-10', '2026-09', '2026-08', '2026-07', '2026-06', '2026-05'], timezone: 'Australia/Sydney', fetchedAt: Date.now(), rosterFetchedAt: Date.now(), stale: false,
    warnings: [], refreshSeconds: 60, rosterRefreshSeconds: 300, companies: [{ id: 1, name: 'Review company' }],
    people: Array.from({ length: 3 }, (_, index) => ({ key: `employee:${index}`, id: [1581, 15, 1753][index], name: ["Muhammad Soban", "Ryan Gordon", "Josh Roger"][index], type: 'employee', position: 'Technician', companies: [1], staffIds: { 1: index }, availability: {}, workingHours: 168, remainingHours: 166, overbookedHours: 0, availableHours: index === 0 ? null : 8, allocatedHours: 2, jobHours: 2, activityHours: 0, freeHours: index === 0 ? null : 6, outsideAvailabilityHours: null, overlappingHours: 0, availabilityIntervals: index === 0 ? [] : [[480, 960]], issues: index === 0 ? ['Availability not configured or unsupported in Simpro'] : [], allocations: [{ date: url.searchParams.get('month') + '-05', key: `1:${index}`, personKey: `employee:${index}`, company: 1, type: 'job', reference: '100-200', jobId: 100, title: 'Review job allocation', customer: 'Review customer', site: 'Review site', stage: 'Progress', intervals: [[540, 660]], timesComplete: true, hours: 2 }] })),
  };
  const respond = () => request.respond({ status: 200, contentType: 'application/json', headers: { 'X-AFSS-Stale': '0', 'X-AFSS-Snapshot-At': String(Date.now()) }, body: JSON.stringify(body) });
  if (slowSources && !url.pathname.startsWith('/api/auth/')) { setTimeout(() => void respond().catch(() => {}), 4000); return; }
  return respond();
});

try {
  await page.goto(origin + '/jobs', { waitUntil: 'networkidle0' });
  for (const width of [1440, 1024]) {
    await page.setViewport({ width, height: 900 });
    const sizes = [];
    for (const [label, src] of [['REDMEN', 'redmen'], ['ADAIR OPERATIONS', 'evacuation'], ['AFAC', 'fire-audits']]) {
      await page.click('.backlog-nav > div.relative > button');
      const option = await page.evaluateHandle(text => [...document.querySelectorAll('.backlog-nav button')].find(button => button.textContent.trim().toUpperCase().startsWith(text) && button.closest('.absolute')), label);
      if (!option.asElement()) throw new Error('Missing company option: ' + label);
      await option.asElement().click();
      await page.waitForFunction(name => document.querySelector('.masthead-logos img')?.getAttribute('src')?.includes(name), {}, src);
      sizes.push(await page.$eval('.masthead-logos img', img => ({ width: img.getBoundingClientRect().width, height: img.getBoundingClientRect().height })));
      await page.screenshot({ path: `${output}/logo-${src}-${width}.png` });
    }
    assert.ok(sizes.every(size => Math.abs(size.height - sizes[0].height) < 1), 'All brands have matching height');
    console.log(JSON.stringify({ viewport: width, sizes }));
  }
} finally { await browser.close(); }
