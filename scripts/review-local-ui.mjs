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
  const results = [];
  for (const route of ['/overview', '/workload', '/financials', '/capacity', '/support', '/jobs']) {
    const response = await page.goto(origin + route, { waitUntil: 'networkidle0', timeout: 120000 });
    assert.equal(response.status(), 200, route);
    await page.waitForSelector('h1', { timeout: 30000 });
    const result = await page.evaluate(() => ({ heading: document.querySelector('h1')?.textContent, activeNav: document.querySelector('.application-sidebar [aria-current="page"]')?.textContent, overflow: document.documentElement.scrollWidth > innerWidth }));
    assert.equal(await page.$$eval('a[href="/dashboard2"], option[value="/dashboard2"]', elements => elements.length), 0, 'Removed duplicate dashboard navigation');
    assert.ok(result.activeNav, `Active navigation for ${route}`);
    if (result.overflow) console.log(await page.evaluate(() => [...document.querySelectorAll('body, .application-shell, .application-content, .dashboard-workspace, .app-masthead')].map(element => ({ tag: element.className, width: element.getBoundingClientRect().width, scroll: element.scrollWidth, overflow: getComputedStyle(element).overflowX }))));
    assert.equal(result.overflow, false, `Desktop overflow for ${route}`);
    results.push({ route, ...result });
    if (route === '/overview' || route === '/capacity') await page.screenshot({ path: `${output}/${route.slice(1)}-desktop.png`, fullPage: true });
  }
  await page.goto(origin + '/overview', { waitUntil: 'networkidle0' });
  await page.waitForFunction(() => document.querySelector('.metric-card strong')?.textContent !== '—');
  const navigationTimings = [];
  const beforeNavigation = requests.length;
  for (const route of ['/financials', '/workload', '/support', '/overview']) {
    const started = performance.now();
    await page.click('.application-sidebar a[href="' + route + '"]');
    await page.waitForFunction(path => location.pathname === path && document.querySelector('.application-sidebar [aria-current="page"]')?.getAttribute('href') === path, {}, route);
    await page.waitForSelector('h1');
    navigationTimings.push({ route, milliseconds: Math.round(performance.now() - started) });
  }
  assert.equal(requests.slice(beforeNavigation).filter(r => r.query.includes('force=1')).length, 0, 'Navigation never forces Simpro refreshes');
  console.log('Client navigation timings:', JSON.stringify(navigationTimings));
  const overviewMetrics = await page.$$eval('.metric-card strong', elements => elements.map(element => element.textContent));
  await page.goto(origin + '/dashboard', { waitUntil: 'networkidle0' });
  const totalCells = await page.$$eval('.analytics-table-frame tbody tr:first-child td', cells => cells.slice(1, 4).map(cell => cell.textContent));
  assert.equal(Number(overviewMetrics[0].replace(/,/g, '')), Number(totalCells[0].replace(/,/g, '')), 'Overview and existing report use identical workload counts');
  assert.equal(parseFloat(overviewMetrics[1].replace(/,/g, '')), parseFloat(totalCells[1].replace(/,/g, '')), 'Overview and existing report use identical demand hours');
  await page.goto(origin + '/overview', { waitUntil: 'networkidle0' });
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
  await page.screenshot({ path: `${output}/overview-mobile.png`, fullPage: true });
  await page.click('.mobile-navigation button');
  assert.equal(await page.$eval('.mobile-navigation button', button => button.getAttribute('aria-expanded')), 'true');
  await page.click('.application-sidebar a[href="/capacity"]');
  await page.waitForFunction(() => location.pathname === '/capacity');
  await page.waitForFunction(() => document.querySelector('h1')?.textContent === 'Monthly auditor capacity');
  assert.equal(await page.$eval('.mobile-navigation button', button => button.getAttribute('aria-expanded')), 'false');
  for (const route of ['/overview', '/workload', '/financials', '/capacity', '/support', '/jobs']) {
    await page.goto(origin + route, { waitUntil: 'networkidle0' });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `Mobile overflow for ${route}`);
  }
  await page.goto(origin + '/capacity', { waitUntil: 'networkidle0' });
  await page.waitForSelector('.person-toggle');
  assert.ok(await page.$('input[type=month]'), 'Capacity selects a month');
  assert.ok(await page.$('select[aria-label="Saved months"]'), 'Saved history is accessible');
  assert.match(await page.$eval('.workforce-workspace', element => element.textContent), /DATACOM excluded: 2/);
  assert.equal(await page.$eval('.masthead-sparks', element => getComputedStyle(element).display), 'block');
  assert.ok(await page.$('.sidebar-flame'));
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  assert.equal(await page.$eval('.sidebar-flame', element => getComputedStyle(element).animationName), 'none');
  await page.emulateMediaFeatures([]);
  assert.ok(requests.filter(request => request.path === '/api/workforce').every(request => request.query.includes('month=')), 'Capacity requests a full month');
  assert.equal(await page.$$eval('.person-toggle', people => people.length), 3);
  await page.screenshot({ path: `${output}/capacity-mobile.png`, fullPage: true });
  await page.$eval('.workforce-metrics', element => element.scrollIntoView());
  await page.screenshot({ path: `${output}/capacity-mobile-schedule.png` });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.setViewport({ width: 1024, height: 900 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'Tablet capacity has no page overflow');
  await page.screenshot({ path: `${output}/capacity-tablet.png`, fullPage: true });
  await page.setViewport({ width: 390, height: 844 });
  await page.type('.workforce-search input', 'Muhammad');
  assert.equal(await page.$$eval('.person-toggle', people => people.length), 1);
  await page.click('.person-toggle');
  assert.ok(await page.$('.allocation-detail'));
  assert.match(await page.$eval('.allocation-detail', element => element.textContent), /Review job allocation/);
  assert.match(await page.$eval('.workforce-table', element => element.textContent), /166 h/);
  const sync = await page.evaluateHandle(() => [...document.querySelectorAll('button')].find(button => button.textContent === 'Sync now'));
  await sync.asElement().click();
  await page.waitForFunction(() => [...document.querySelectorAll('button')].some(button => button.textContent === 'Sync now' && !button.disabled));
  assert.ok(requests.some(request => request.path === '/api/workforce' && request.query.includes('force=1')), 'Sync now requests fresh Simpro data');
  assert.equal(await page.$$eval('.workforce-table input', inputs => inputs.length), 0, 'Workforce hours are read-only');
  assert.equal(requests.filter(request => ['/api/leave', '/api/extra-team', '/api/intercompany'].includes(request.path)).length, 0, 'Pages do not retrieve manually maintained capacity');
  await page.setViewport({ width: 1440, height: 1080 });
  slowSources = true;
  await page.goto(origin + '/overview', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.application-sidebar a[href="/capacity"]');
  const delayedStart = performance.now();
  await page.click('.application-sidebar a[href="/capacity"]');
  await page.waitForFunction(() => location.pathname === '/capacity' && document.querySelector('h1')?.textContent === 'Monthly auditor capacity');
  const delayedSourceNavigationMs = Math.round(performance.now() - delayedStart);
  assert.ok(delayedSourceNavigationMs < 3000, 'Navigation completes before four-second source responses');
  console.log('Navigation with delayed sources:', delayedSourceNavigationMs, 'ms');
  await page.waitForSelector('.person-toggle', { timeout: 15000 });
  assert.deepEqual(errors, [], 'No browser runtime errors');
  writeFileSync(`${output}/results.json`, JSON.stringify({ results, navigationTimings, delayedSourceNavigationMs, overviewMetrics, reportTotalCells: totalCells, browserErrors: errors, apiRequestCount: requests.length, note: 'Synthetic fixtures only; live data accuracy was not tested.' }, null, 2));
  console.log('Passed: all 7 navigation routes, desktop/mobile overflow, mobile navigation, summary/report parity, and browser runtime checks.');
} finally {
  await browser.close();
}
