// Live checks against the running local preview (npm run preview:local).
// Read-only: GET requests only, plus one blank technical-supply save that the
// server must reject (so nothing is written). Never forces a Simpro refresh.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import nextEnv from '@next/env';
import jwt from 'next-auth/jwt';

nextEnv.loadEnvConfig(process.cwd());
const BASE = process.env.AFSS_TEST_BASE ?? 'http://localhost:3000';
const token = await jwt.encode({ secret: process.env.NEXTAUTH_SECRET, token: { name: 'Local verification', email: 'review@localhost' }, maxAge: 3600 });
const AUTH = { Cookie: `next-auth.session-token=${token}` };
const CFSP_ID = 1126;

const get = (path, { auth = true, timeout = 60_000 } = {}) =>
  fetch(BASE + path, { headers: auth ? AUTH : {}, redirect: 'manual', signal: AbortSignal.timeout(timeout) });
const json = async (path, opts) => {
  const r = await get(path, opts);
  assert.equal(r.status, 200, `${path} -> HTTP ${r.status}`);
  return { body: await r.json(), headers: r.headers };
};
const num = (v, label) => assert.ok(typeof v === 'number' && Number.isFinite(v) && v >= 0, `${label} should be a non-negative number, got ${v}`);

test('signed-out visitors are sent to login and APIs refuse them', async () => {
  const page = await get('/overview', { auth: false });
  assert.ok([302, 307].includes(page.status), `expected redirect, got ${page.status}`);
  assert.match(page.headers.get('location') ?? '', /\/login/);
  for (const api of ['/api/data?company=1&stage=Pending', '/api/technical-supply', '/api/workforce']) {
    assert.equal((await get(api, { auth: false })).status, 401, api);
  }
  assert.equal((await get('/login', { auth: false })).status, 200);
});

test('browser tab icon is public and is an SVG', async () => {
  const r = await get('/icon.svg', { auth: false });
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type') ?? '', /svg/);
});

test('home page opens Overview', async () => {
  const r = await get('/');
  assert.ok([307, 308].includes(r.status), `expected redirect, got ${r.status}`);
  assert.match(r.headers.get('location') ?? '', /\/overview$/);
});

for (const path of ['/jobs', '/overview', '/workload', '/financials', '/support', '/demand', '/capacity']) {
  test(`page ${path} loads for a signed-in user`, async () => {
    const r = await get(path);
    assert.equal(r.status, 200);
    assert.match(await r.text(), /<html/i);
  });
}

test('retired dashboard routes stay removed', async () => {
  for (const path of ['/dashboard', '/dashboard2']) assert.equal((await get(path)).status, 404, path);
});

const COMPANIES = [[1, 'RM'], [10, 'AE'], [8, 'CHUBB/AFAC']];
for (const [company, name] of COMPANIES) {
  for (const stage of ['Pending', 'Progress', 'Complete']) {
    test(`${name} ${stage} jobs load with linkable job numbers and a snapshot time`, async () => {
      const { body, headers } = await json(`/api/data?company=${company}&stage=${stage}`);
      assert.ok(Array.isArray(body));
      assert.ok(Number(headers.get('x-afss-snapshot-at')) > 0, 'snapshot time header');
      assert.ok(['0', '1'].includes(headers.get('x-afss-stale')));
      const ids = new Set();
      for (const job of body) {
        assert.match(String(job.ID), /^[1-9]\d*$/, `job ID ${job.ID} must be a plain number to link to Simpro`);
        assert.ok(!ids.has(job.ID), `duplicate job ${job.ID}`);
        ids.add(job.ID);
        assert.equal(job.Stage, stage, `job ${job.ID} stage`);
        if (company !== 8) {
          assert.ok(job.Technicians?.some(t => Number(t.ID) === CFSP_ID), `${name} job ${job.ID} must have A CFSP`);
        }
      }
    });
  }
}

test('unknown job stages are rejected', async () => {
  assert.equal((await get('/api/data?company=1&stage=Quote')).status, 400);
});

test('support work totals are numbers', async () => {
  const { body } = await json('/api/tech-support');
  for (const key of ['otherBillable', 'investedTime', 'qualityAssurance']) {
    assert.equal(typeof body[key], 'object', key);
    for (const [field, value] of Object.entries(body[key])) if (typeof value === 'number') num(value, `${key}.${field}`);
  }
});

test('AFAC prospect demand has jobs, hours and a date range', async () => {
  const { body } = await json('/api/afac-prospect');
  num(body.jobs, 'jobs');
  num(body.hours, 'hours');
  assert.ok(body.dateFrom <= body.dateTo, `${body.dateFrom} <= ${body.dateTo}`);
});

test('AFAC excluded dates are a list of ISO dates', async () => {
  const { body } = await json('/api/afac-exclusions');
  assert.ok(Array.isArray(body));
  for (const d of body) assert.match(d, /^\d{4}-\d{2}-\d{2}$/);
});

test('technical supply reads a number and rejects a blank save', async () => {
  const before = (await json('/api/technical-supply')).body.hours;
  num(before, 'hours');
  const r = await fetch(BASE + '/api/technical-supply', { method: 'POST', headers: { ...AUTH, 'Content-Type': 'application/json' }, body: JSON.stringify({ hours: null }) });
  assert.equal(r.status, 400);
  assert.equal((await json('/api/technical-supply')).body.hours, before, 'saved figure unchanged');
});

test('auditor capacity returns people for the month', async () => {
  const { body } = await json('/api/workforce', { timeout: 180_000 });
  assert.ok(Array.isArray(body.people) && body.people.length > 0, 'people');
  assert.ok(Array.isArray(body.companies) && body.companies.length > 0, 'companies');
  assert.equal(typeof body.stale, 'boolean');
});

test('auditor calendar months (last month, this month + next three) return the three auditors', async () => {
  const start = new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney', year: 'numeric', month: '2-digit' }).format(new Date()).slice(0, 7);
  const [y, m] = start.split('-').map(Number);
  for (let i = -1; i < 4; i++) {
    const d = new Date(Date.UTC(y, m - 1 + i, 1));
    const month = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    const { body } = await json(`/api/workforce?month=${month}`, { timeout: 180_000 });
    assert.equal(body.month, month);
    assert.deepEqual(body.people.map(p => p.name).sort(), ['Josh Roger', 'Muhammad Soban', 'Ryan Gordon'], month);
    for (const p of body.people) for (const a of p.allocations) assert.ok(a.date?.startsWith(month), `${p.name} booking ${a.key} dated ${a.date} outside ${month}`);
  }
  const hol = await json(`/api/public-holidays?year=${y}&month=12`);
  assert.ok(Array.isArray(hol.body));
  for (const h of hol.body) assert.match(h.date, /^\d{4}-12-\d{2}$/);
});

test('intro video status is per signed-in person and needs sign-in', async () => {
  const { body } = await json('/api/intro-video');
  assert.equal(typeof body.seen, 'boolean');
  const r = await get('/api/intro-video', { auth: false });
  assert.equal(r.status, 401);
});
