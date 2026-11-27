import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import puppeteer from 'puppeteer';

const stem = 'artifacts/AFSS-Dashboard-Technical-Review-2026-11-18';
const css = readFileSync('artifacts/AFSS-Dashboard-Guide-2026-11-17.html', 'utf8').match(/<style>([\s\S]*?)<\/style>/)[1];
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>AFSS Dashboard — Technical Review Report</title><style>${css}</style></head><body>
<section class="page"><div class="kicker">Red Adair · Technical review · 18 November 2026</div>
<h1>AFSS Dashboard<br>Technical Review Report</h1>
<p class="lead">SimPRO integration, hard-coded business rules, data accuracy, refresh reliability, and corrective actions.</p>
<p><strong>Latest report — updated 18 November 2026.</strong> Code changes covered by this report were made from last week through yesterday, <strong>17 November 2026</strong>. This updated edition supersedes the earlier version of this technical review report.</p>
<h3>Executive assessment</h3>
<p>The AFSS Dashboard uses the SimPRO API to retrieve jobs, schedules, staff, and related records. However, the API results were not handled correctly in several parts of the application. Hard-coded validation rules could override valid API responses, while embedded assumptions and fallback values influenced the figures shown to users.</p>
<div class="note"><strong>Report finding:</strong> The SimPRO API was being used, but its returned data was not consistently respected or represented accurately. The implementation contains numerous hard-coded business rules and defaults. It has not been established that most of the code is hard-coded, or that every embedded constant is incorrect.</div>
<p>The clearest production example was AFAC Progress: the dashboard retained five jobs worth $1,960 from 27 October 2026 even though a direct SimPRO API check on 17 November returned zero jobs. Application code explicitly rejected a zero-job result and retained the previous snapshot.</p>
<p>The confirmed refresh defects were corrected and deployed on 17 November. Other calculation, labelling, and configuration issues remain and require business validation before every displayed figure can be regarded as independently verified.</p>
<h3>Purpose of the platform</h3>
<p>The platform compares outstanding audit and technical workload with available staff hours. It supports scheduling, client follow-up, staff allocation, intercompany planning, and forecasting of recurring AFAC demand.</p>
<h3>Review scope and evidence dates</h3>
<ul><li>Application source reviewed on 17–18 November 2026.</li><li>Direct production and SimPRO comparisons performed on 17 November 2026.</li><li>Deployment and validation evidence recorded in the project handoff and reconciliation output.</li><li>This report does not represent a fresh production audit on 18 November, an exhaustive line-by-line assessment, or independent validation of every schedule-derived or monetary total.</li></ul>
<p class="small">Application: <a href="https://technicalafss.redadair.com.au/">technicalafss.redadair.com.au</a><br>Scope: current AFSS application and the 17 November corrective release.</p></section>

<section class="page"><div class="kicker">01 · Integration and confirmed root causes</div><h2>How API data reached incorrect results</h2>
<p>The browser requests dashboard APIs. Those server routes read SimPRO records, enrich them with schedule and customer information, apply filters and calculations, and return figures to the browser. Cached snapshots reduce repeated calls.</p>
<div class="flow">SimPRO API → fetched records → application rules and snapshots<br>→ dashboard calculations → displayed figures</div>
<p>The confirmed failures were primarily in the application's handling of results, freshness, and calculations. The evidence does not establish that SimPRO itself supplied incorrect records.</p>
<table><thead><tr><th>Confirmed issue</th><th>Effect on users</th><th>Status</th></tr></thead><tbody>
<tr><td>Zero-result rejection</td><td>A valid empty list was replaced by the old nonempty snapshot. Completed or moved jobs could remain visible indefinitely.</td><td>Removed in the 17 November release</td></tr>
<tr><td>More-than-50% decrease rejection</td><td>A valid large reduction in job count could be discarded as suspicious. The rule used count changes as a substitute for completeness checks.</td><td>Removed in the release</td></tr>
<tr><td>Expired data returned before refresh completed</td><td>Some requests started background work but immediately returned old figures; another request was needed to see the result.</td><td>Main job, AFAC, and leave paths now await refresh</td></tr>
<tr><td>Leave force-refresh returned cached data</td><td>A user could request a refresh and still receive the previous bookings.</td><td>Corrected</td></tr>
<tr><td>Different freshness rules</td><td>Job warmup accepted snapshots up to four hours old; other sections used different windows.</td><td>Primary freshness windows aligned to five minutes</td></tr>
<tr><td>Accuracy fixes remained local</td><td>Production continued to use the previous implementation despite local corrections.</td><td>Local fixes included in deployed revision</td></tr>
</tbody></table>
<h3>Why the zero-result rule was wrong</h3>
<p>Zero jobs can be the correct outcome after work is completed, reassigned, or moved to another stage. The application should check HTTP success, response structure, and pagination completeness. A complete valid response must replace the previous snapshot even when the new count is zero.</p>
<p>The deployed code rejects failed or incomplete fetches and retains available snapshots as stale fallbacks. It no longer assumes a decrease in workload proves an API failure.</p></section>

<section class="page"><div class="kicker">02 · Hard-coded rules and values</div><h2>What is embedded in the application</h2>
<p>Hard coding means keeping a value or decision directly in source code rather than deriving it from current data or maintaining it through approved configuration. Some constants are legitimate identifiers or agreed business rules. They become a reliability concern when they are undocumented, outdated, or presented as actual SimPRO values.</p>
<table><thead><tr><th>Embedded value or rule</th><th>Evidence</th><th>Implication</th></tr></thead><tbody>
<tr><td>Company IDs 1, 8, 10; CFSP technician 1126</td><td>Dashboard company list; <code>app/lib/simpro.ts</code></td><td>Job scope is fixed in code. Organisational changes require deliberate maintenance.</td></tr>
<tr><td>Core staff IDs 1581, 15, 1753; assigned roles</td><td>Leave and technical-support core modules</td><td>Membership and role changes may not automatically update all calculations. Additional-member settings do not replace every core-team filter.</td></tr>
<tr><td>Two-hour fallback</td><td>Dashboard job-hour functions</td><td>A displayed hour value may be a planning assumption rather than a recorded estimate or booking.</td></tr>
<tr><td>$330 fallback</td><td>Dashboard <code>jobPrice()</code></td><td>RM/AE can display a positive amount when the source job value is zero or absent.</td></tr>
<tr><td>$100 hourly rate</td><td>Technical-support <code>RATE</code> and dashboard formulas</td><td>Several amounts are workload estimates, not amounts copied from invoices.</td></tr>
<tr><td>AFAC Audit cost-centre ID 382; fallback cost-centre lists</td><td>AFAC and technical-support core modules</td><td>Some mappings are fixed. Technical support also attempts live discovery; it is not entirely static.</td></tr>
<tr><td>Internal-customer name fragments</td><td>Technical-support <code>INTERNAL_CLIENTS</code></td><td>Classification depends on text such as REDMEN FIRE, AFAC, ADAIR OPERATION, and Z SAFE. Renaming can affect classification.</td></tr>
<tr><td>Company-specific stage classification</td><td><code>app/lib/jobStatus.ts</code></td><td>Progress is treated differently for RM/AFAC and AE.</td></tr>
<tr><td>Eight-hour days, five-day weeks; holiday adjustments</td><td>Dashboard formulas and leave core</td><td>Capacity is based on embedded planning assumptions rather than an individual roster model.</td></tr>
</tbody></table>
<div class="note"><strong>Assessment:</strong> The code contains significant embedded business logic. Its impact must be evaluated rule by rule. Replacing every constant with an API call would not, by itself, correct stale snapshots, inconsistent labels, or unapproved assumptions.</div></section>

<section class="page"><div class="kicker">03 · Remaining accuracy and interpretation issues</div><h2>Issues that remain open</h2>
<table><thead><tr><th>Finding</th><th>Current behaviour</th><th>Required action</th></tr></thead><tbody>
<tr><td>AE rate label and formula disagree</td><td>The label says “385 Per Hour”; the amount uses the generic job-value function with a $330 fallback rather than hours × $385.</td><td>Confirm the approved valuation rule, then align the formula, labels, and tests.</td></tr>
<tr><td>Completion row shows zeros</td><td>Completed-classified jobs are excluded from backlog and the displayed completion cells are forced to zero.</td><td>Decide whether to show actual completed counts or remove/rename the row. Zero must not imply no Progress records exist.</td></tr>
<tr><td>Mixed counting units</td><td>Main tables count jobs; support sections count schedule rows; AFAC Prospect counts report blocks.</td><td>Label units explicitly. Do not present a combined count as unique business-wide jobs without deduplication.</td></tr>
<tr><td>Mixed meaning of amounts and hours</td><td>Columns combine source values, booked/committed hours, estimates, and fallback assumptions.</td><td>Identify each figure's origin. Distinguish actual values from assumed and forecast values.</td></tr>
<tr><td>Reporting windows differ</td><td>Future-month views can be cumulative; AFAC forecast uses last year's corresponding period; AE “All” uses a limited booking window.</td><td>Display the actual date scope and use identical filters when reconciling against SimPRO.</td></tr>
<tr><td>Independent scheduled refresh absent</td><td>Cloud Scheduler API was disabled; webhook-driven updates were unconfigured in the checked deployment.</td><td>Define the required freshness target and implement monitoring and approved scheduling/event updates accordingly.</td></tr>
</tbody></table>
<h3>Operational impact</h3>
<p>These issues can overstate or understate workload, misrepresent available capacity, make monetary totals appear more authoritative than their inputs support, and create differences between dashboard summaries and SimPRO reports.</p>
<p>Freshness and calculation accuracy must be tested separately. A current snapshot can still produce an incorrect result when its transformation rule is wrong. Conversely, a valid formula applied to an old snapshot remains out of date.</p>
<h3>Live status</h3>
<p>The platform was verified as deployed and responding on 17 November. It uses live SimPRO connections with periodic synchronization: browser checks every 90 seconds, primary five-minute cache windows, and a manual Refresh all data action. These intervals are not a guarantee of instantaneous updates; upstream errors, rate limits, and computation time can delay results.</p></section>

</body></html>`;
writeFileSync(`${stem}.html`, html);
const browser = await puppeteer.launch({ headless: true });
try {
  const page = await browser.newPage();
  await page.goto(pathToFileURL(resolve(`${stem}.html`)).href);
  await page.emulateMediaType('print');
  await page.pdf({ path: `${stem}.pdf`, format: 'A4', printBackground: true, preferCSSPageSize: true,
    displayHeaderFooter: true, headerTemplate: '<span></span>',
    footerTemplate: '<div style="font-size:8px;color:#65717d;width:100%;padding:0 17mm;display:flex;justify-content:space-between"><span>AFSS Dashboard · Technical Review · 18 November 2026</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>' });
  console.log(JSON.stringify({ pdf: `${stem}.pdf`, sections: 4 }));
} finally { await browser.close(); }
