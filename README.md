# AFSS Backlog Tracker

> This copy is for localhost testing only. Do not commit, push, publish, or deploy it. Deployment information below is historical reference.

Internal tool for Red Adair that pulls job data from SimPRO, enriches it with site and schedule details, and presents it across two views: a per-company backlog table and an aggregate analytics dashboard.

**Live site:** https://technicalafss.redadair.com.au
**Last updated:** November 17, 2026

---

The technician dashboard is scoped to the original team: Muhammad Soban (1581), Ryan Gordon (15), and Josh Roger (1753). Simpro still supplies their records, schedules, and hours automatically. This supersedes the earlier all-workforce scope documented below.

## Auditor monthly remaining hours

Select a month on `/capacity`. Each of the three auditors receives 8 hours per Monday-Friday in the full selected month. Remaining hours = monthly working allowance minus all Simpro scheduled job and activity hours for that month. Excess is shown as overbooked; missing schedule hours remain unknown. Leave, breaks and holidays count when recorded as Simpro activities. This is a full-month balance, including past dates, not capacity from today onward. Expand an auditor to see dated bookings. DATACOM cost-centre bookings are excluded before totals, counts and overlap checks. **Sync now** refreshes the month immediately; automatic polling continues for current months. Past months load the saved record until explicitly refreshed.

The app keeps its own copy of every month so past months stay viewable after Simpro edits or deletes schedules. On Cloud Run the copy is in cloud storage (`gs://$GCS_BUCKET/workforce-history/monthly-no-datacom-v1/<month>/`), because the container disk is wiped on restart and redeploy; the live server saves the current month every 15 minutes. Past months are locked to the saved copy (Sync now is disabled); one closing copy is taken in the first three days after a month ends. Locally, monthly records live in `data/workforce-history/monthly-no-datacom-v1/`, outside the build output. Successful changes create a new revision; identical refreshes do not duplicate records. Earlier revisions are retained. Use the Saved months selector to reopen history. To load the current month and six prior months, run `node scripts/sync-workforce-history.mjs YYYY-MM 6`. The local preview passes the absolute project history path so records survive rebuilds and restarts.

## Fast localhost preview

Run `npm run build` once, then `npm run preview:local` and open http://localhost:3000/overview. The preview binds to 127.0.0.1, retains authentication, and disables cloud persistence and startup warmup. Rebuild after source changes. Use `npm run dev -- --hostname 127.0.0.1` when actively editing; development compiles routes on demand and is slower.

Report navigation shares successful GET responses for 30 seconds and deduplicates in-flight requests. Automatic loads respect server freshness instead of forcing full Simpro scans. Expired complete report snapshots are returned with stale indicators while a background refresh runs; explicit refresh still waits for fresh data. A first sync without a snapshot still depends on Simpro. Workforce snapshots are retained in tab memory by date. The jobs table initially renders 100 records; Show 100 more reveals additional rows, and CSV exports retain the full dataset.

The fire-themed design uses ember red/orange accents, a charcoal sidebar, restored masthead sparks and a subtle flame flicker, with reduced-motion support. The shared visual design is in `app/workspace.css`; loading skeletons and navigation indicators keep page transitions visible. Local system fonts avoid a build-time Google Fonts download.

## Table of Contents

1. [Overview](#overview)
2. [Tech Stack](#tech-stack)
3. [Project Structure](#project-structure)
4. [Environment Variables](#environment-variables)
5. [Local Development](#local-development)
6. [Pages](#pages)
7. [API Routes](#api-routes)
8. [SimPRO Integration](#simpro-integration)
9. [Caching Strategy](#caching-strategy)
10. [Business Logic](#business-logic)
11. [Deployment](#deployment)

---

## Overview

The app tracks CFSP (fire safety) jobs across three SimPRO companies:

| Company ID | Label |
|---|---|
| 1 | RM AFSS (Red Men) |
| 8 | CHUBB/AFAC AFSS |
| 10 | AE Evac Procedure Audits |

Jobs are filtered to those assigned to technician **A CFSP ONLY** (ID `1126`) for companies 1 and 10. Company 8 shows all jobs without a technician filter.

All times use **AEST (UTC+10)**.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 16 (App Router) |
| UI | React 19 + TypeScript 5 |
| Styling | Tailwind CSS v4 |
| Runtime | Node.js 20 |
| Hosting | Google Cloud Run (australia-southeast1) |
| Source data | SimPRO REST API v1.0 |
| Public holidays | date.nager.at API (NSW) |

---

## Project Structure

```
app/
  page.tsx                    # Home: redirects to /overview
  jobs/page.tsx               # Jobs queue (/jobs)
  overview/page.tsx           # Operations overview (/overview)
  workload/page.tsx           # Workload by company and status (/workload)
  financials/page.tsx         # Workload value (/financials)
  capacity/page.tsx           # Auditor capacity (/capacity)
  support/page.tsx            # Technical support work (/support)
  demand/page.tsx             # Demand vs supply (/demand)
  globals.css                 # Tailwind base styles
  layout.tsx                  # Root HTML layout
  lib/
    simpro.ts                 # SimPRO API client, pooled fetching, disk cache
    gcsCache.ts               # Persistent GCS snapshots and dashboard settings
  api/
    data/route.ts             # AFSS Audits job data endpoint
    leave/route.ts            # Team leave schedule + public holidays
    tech-support/route.ts     # Technical Support Works (OB, IT, QA)
    afac-prospect/route.ts    # AFAC Prospect Demand
    intercompany/route.ts     # Intercompany work (manual entry)
    afac-exclusions/route.ts  # AFAC excluded dates (manual entry)
    extra-team/route.ts       # Extra team members
    warmup/route.ts           # Cache pre-warming
    webhook/simpro/route.ts   # SimPRO webhook handler
data/
  intercompany.json           # Persisted intercompany hours (sync before deploy)
  afac-exclusions.json        # Persisted AFAC excluded dates (sync before deploy)
instrumentation.ts            # Background startup warmup
Dockerfile                    # Multi-stage Docker build
```

---

## Environment Variables

Create `.env.local` in the project root:

```env
SIMPRO_BASE_URL=https://redmen.simprosuite.com
SIMPRO_TOKEN=<bearer token>
```

Both variables are server-side only.

---

## Local Development

```bash
yarn install
yarn dev
```

Open http://localhost:3000.

---

## Pages

### Operations workspace

Start at [Operations overview](http://localhost:3000/overview). The sidebar provides dedicated pages for:

- `/overview`: summary cards and company workload.
- `/`: opens Overview.
- `/jobs`: the job queue, company/stage controls, raw detail views, CSV export and a five-minute refresh countdown.
- `/workload`: audit status breakdowns by company.
- `/financials`: workload value and its sources, using the existing calculation rules.
- `/capacity`: automatic Simpro Day View for the complete schedulable workforce, availability, jobs, activities, and free capacity.
- `/support`: other billable work, invested time, and quality assurance.

The former all-in-one `/dashboard` and `/dashboard2` reports have been removed; their content lives on the dedicated pages above (including `/demand` for supply vs demand). Financial values include estimates and should not be interpreted as payments received. Completed-job lifecycle reporting remains separate from the daily workforce schedule.

### Automatic workforce integration

`GET /api/workforce?date=YYYY-MM-DD` discovers every accessible Simpro company, paginates staff, active employees and contractors, and reads date-filtered schedule records plus job descriptions and activity names. Plant is excluded. Shared employees are displayed once, with all company allocations included. Staff who have allocations remain visible even if absent from the active roster.

- Schedule snapshots refresh every 60 seconds while the page is visible; roster, availability and activity metadata refresh every five minutes. Returning to the tab also checks for updates. This localhost copy uses polling and does not need a public webhook.
- Availability comes from Simpro's configured weekly working windows. Missing, unsupported or conflicting company availability is shown as unknown, with no eight-hour default.
- Free capacity is configured availability minus the union of booked intervals. Partial-day activities and overnight shifts are included; overlapping allocations are flagged. Job/activity hour totals use Simpro's reported scheduled hours, not actual worked or paid time.
- A company filter selects people, while retaining their allocations across all companies. This avoids double-counting shared capacity or showing a person as free when allocated elsewhere.
- Failed or incomplete roster/schedule scans never become a new complete snapshot. The last successful snapshot is marked stale; cold failures show an error and retry automatically.
- Manual technician membership, manual intercompany hours and hidden-member settings no longer contribute to the displayed capacity or workload totals. Existing local data files are retained but are not used by the new workforce integration. Technical-support work now includes the active company-1 staff roster rather than three named technicians; its existing company/cost-centre/reporting-period rules remain in place.
- Dates default to `Australia/Sydney` (including daylight saving). `SIMPRO_TIME_ZONE` can override the API's display timezone. The integration makes read-only requests to Simpro and keeps its snapshots in memory.

The pure calculation and mocked integration tests run with `npm test`. They cover pagination, staff additions, shared staff, missing availability, partial-day leave, overnight work, overlapping schedules and stale-data handling.

For a local browser review with synthetic API fixtures, run `node scripts/review-local-ui.mjs` while the development server is running. This script uses Microsoft Edge and writes screenshots and results to `artifacts/local-ui-review/`; it does not update live records.

### `/jobs` — Backlog Table

Displays a scrollable job table for the selected company and stage (Pending or Progress).

### Dedicated pages

The analytics that used to live on `/dashboard` and `/dashboard2` are split across `/overview`, `/workload`, `/financials`, `/capacity`, `/support` and `/demand`. DATACOM is excluded from auditor capacity.

---

## API Routes

| Route | Purpose | TTL |
|---|---|---|
| `GET /api/data?company=N&stage=S` | AFSS Audits job list | 1 hour |
| `GET /api/leave` | Team leave + public holidays | 1 hour |
| `GET /api/tech-support` | OB + IT + QA stats | OB/IT: 5 min, QA: 1 hour |
| `GET /api/tech-support?force=1` | Force live rebuild | — |
| `GET /api/tech-support?debug=list&year=Y&month=M` | Full block list for debugging | No cache |
| `GET /api/afac-prospect` | AFAC Prospect Demand | 30 min |
| `GET /api/intercompany` | Intercompany hours | No cache |
| `POST /api/intercompany` | Save intercompany hours | — |
| `GET /api/afac-exclusions` | AFAC excluded dates | No cache |
| `POST /api/afac-exclusions` | Save excluded dates | — |
| `GET /api/warmup` | Warm all caches | — |

---

## SimPRO Integration

### Authentication

Every request sends:
```
Authorization: Bearer <SIMPRO_TOKEN>
Content-Type: application/json
```

### Rate Limiting

`simGet()` retries up to 6 times on HTTP 429 with exponential backoff (1s → 2s → 4s → 8s…). Heavy usage exhausts the SimPRO rate limit; recovery takes 1–8 minutes.

### Known API Quirks

| Issue | Workaround |
|---|---|
| `DateFrom`/`DateTo` silently ignored on schedules | Use `Date=YYYY-MM-DD` day-by-day |
| Cost centre endpoints return 404 | Use `expand=CostCenter` on schedule blocks |
| Stage field | Plain string ("Pending", "Progress") |

---

## Caching Strategy

| Cache | File | TTL |
|---|---|---|
| AFSS Audits (per company/stage) | `/tmp/afss-v4-{company}-{stage}-cache.json` | 1 hour |
| Leave + public holidays | `/tmp/afss-leave-cache-v2.json` | 1 hour |
| Tech Support OB/IT | `/tmp/afss-tech-support-v84-{year}-{month}.json` | 5 minutes |
| Tech Support QA | `/tmp/afss-qa-v1.json` | 1 hour |
| AFAC Prospect | `/tmp/afss-afac-prospect-{year}-{month}.json` | 30 minutes |
| Public Holidays | `/tmp/afss-public-holidays-nsw-{year}.json` | Never |

Startup warmup runs in the background. Expired job, leave, and AFAC demand requests wait for their refresh; upstream failures retain available snapshots with stale indicators. Dashboard polling runs every 90 seconds with five-minute caches. **Refresh all data** bypasses those caches for jobs, technical support, AFAC demand, and core-team leave. This is periodic synchronization, not instantaneous event streaming.

---

## Business Logic

### Technical Support Works

Mirrors SimPRO's Schedule Breakdown report exactly:

- **Staff:** Josh Roger (15), Muhammad Soban (1581), Ryan Gordon (1753) + Tentative-Muhammad + TENTATIVE-RYAN G
- **Date range:** Today (AEST) → end of month. Past months: full month.
- **Job Stage:** Pending or Progress
- **Cost Centre:** 38 AFSS cost centres (CC name from `expand=CostCenter`, with KNOWN CC IDs as fallback)
- **Customer split:** Internal (Redmen Fire, AFAC, Adair, Z SAFE) → Invested Time. External → Other Billable.

### Attendance Complete Row

Sum of Est. Hrs always shows **0** — work in this row is already complete.

### Public Holidays

Auto-fetched from date.nager.at, filtered to NSW (AU-NSW). NSW Bank Holiday (first Monday August) added programmatically.

---

## Deployment

### Before every deploy — sync persistent data

Run in PowerShell from the `afss-backlog\` folder:

```powershell
Invoke-WebRequest -Uri "https://technicalafss.redadair.com.au/api/intercompany" -OutFile "data\intercompany.json"
Invoke-WebRequest -Uri "https://technicalafss.redadair.com.au/api/afac-exclusions" -OutFile "data\afac-exclusions.json"
```

### Deploy command

```powershell
gcloud run deploy bryan-technical-afss --source <isolated-release-directory> --project technical-afss --region australia-southeast1 --timeout=300 --min-instances=1 --quiet
```

### After deploy

Wait **10-13 minutes** for startup warmup to complete, then reload the dashboard.
