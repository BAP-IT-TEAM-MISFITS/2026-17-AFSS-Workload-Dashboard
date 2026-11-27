import puppeteer from 'puppeteer';
import { writeFileSync } from 'node:fs';
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>AFSS Application Guide</title><style>
@page{size:A4;margin:18mm}*{box-sizing:border-box}body{font:10pt/1.45 Arial,sans-serif;color:#263344;margin:0}h1{font-size:28pt;line-height:1.15;margin:10px 0 18px}h2{font-size:16pt;margin:22px 0 9px;color:#9f2933}p{margin:8px 0 12px}.tag{font-size:9pt;letter-spacing:2px;text-transform:uppercase;color:#9f2933}.page{break-after:page}.page:last-child{break-after:auto}table{border-collapse:collapse;width:100%;font-size:9pt}th,td{text-align:left;vertical-align:top;padding:8px;border-bottom:1px solid #d8dee6}th{background:#263344;color:white}.note{background:#f1f4f7;padding:13px 16px;margin:18px 0}.small{font-size:9pt;color:#647082}li{margin:7px 0}.flow{padding:15px;background:#f9eee9;font-weight:bold;text-align:center}footer{margin-top:22px;border-top:1px solid #d8dee6;padding-top:9px;font-size:9pt;color:#647082}</style></head><body>
<section class="page"><div class="tag">Red Adair | Application guide</div><h1>Understanding the AFSS Workload Dashboard</h1>
<p>The AFSS Workload Dashboard, also called the AFSS Backlog Tracker, brings audit jobs and team workload information together so staff can see what needs attention and plan available time.</p>
<p>It reads job and scheduling information from SimPRO and presents both detailed job lists and management summaries. The application supports the Redmen, AFAC and Adair evacuation audit work streams.</p>
<h2>What the app helps you answer</h2><ul><li>Which jobs are pending or in progress?</li><li>Which jobs have scheduled dates, and which still need scheduling?</li><li>How much work is expected for the reporting period?</li><li>How much team capacity remains after leave and public holidays?</li><li>What other technical support work competes for the team's time?</li></ul>
<h2>The main screens</h2><table><thead><tr><th>Screen</th><th>What it is used for</th></tr></thead><tbody>
<tr><td><strong>Backlog</strong></td><td>Review individual jobs by operation and stage. Depending on the view, the table includes customer, site, due date, scheduled date, technicians, hours and pricing. Download CSV exports for further review.</td></tr>
<tr><td><strong>Dashboard</strong></td><td>Review audit demand, team supply, technical support work and planning inputs for the selected month.</td></tr>
<tr><td><strong>Dashboard (NO DATACOM)</strong></td><td>Use the alternative reporting view that excludes DATACOM work. Keep the reporting scope consistent when comparing totals.</td></tr>
<tr><td><strong>Source detail views</strong></td><td>Inspect the records behind AFAC prospect demand and the Other Billable, Invested Time and Quality Assurance figures.</td></tr></tbody></table>
<div class="note"><strong>Operation names:</strong> Backlog uses REDMEN OPERATION, ADAIR OPERATIONS and AFAC. The dashboard uses RM AFSS, AE Evac Procedure Audits and CHUBB/AFAC AFSS for the corresponding work streams.</div>
<footer>Prepared 2 October 2026 | Plain-language guide based on the current local application source</footer></section>
<section class="page"><div class="tag">Using the application</div><h1>From job review to a work plan</h1>
<div class="flow">Sign in → Review jobs → Compare demand and capacity → Update work → Check results</div>
<ol><li><strong>Sign in with Google.</strong> Access is limited to accounts in the approved Technical AFSS Google group. Ask your administrator for access if your account is not approved.</li>
<li><strong>Select an operation and stage.</strong> Open Backlog and choose Pending or Progress. Check due dates, scheduled dates and assigned technicians to identify jobs needing attention.</li>
<li><strong>Select the reporting month.</strong> Open the appropriate dashboard and use a consistent month and reporting scope for your review.</li>
<li><strong>Compare work with available time.</strong> Review audit demand, technical support work, team availability, leave and public holidays. Consider historical AFAC demand and intercompany work where relevant.</li>
<li><strong>Agree the next actions.</strong> Confirm priorities and staffing. Update operational job details, schedules and leave in SimPRO. Maintain the app's planning inputs through its dashboard controls.</li>
<li><strong>Verify the result.</strong> Allow the app to finish loading or refreshing, then check the affected jobs and totals. Export a CSV if you need a record of the job list.</li></ol>
<h2>Understanding the figures</h2><table><thead><tr><th>Term</th><th>Meaning</th></tr></thead><tbody>
<tr><td>Technical Team Supply</td><td>The app's calculation of team hours for the reporting period, accounting for working days, leave and public holidays.</td></tr>
<tr><td>Other Billable</td><td>Technical support work classified as work for external customers.</td></tr>
<tr><td>Invested Time</td><td>Technical support work classified as internal work.</td></tr>
<tr><td>Quality Assurance</td><td>The QA workload tracked by the application.</td></tr>
<tr><td>AFAC Prospect Demand</td><td>A planning estimate based on historical scheduling data. It represents possible demand, not a confirmed future booking.</td></tr>
<tr><td>Intercompany hours</td><td>Manually entered planning hours for work across the relevant operations.</td></tr></tbody></table>
<footer>Example: if demand exceeds available hours, review priorities and resource availability before committing additional work in SimPRO.</footer></section>
<section class="page"><div class="tag">Data and interpretation</div><h1>Where the information comes from</h1>
<p><strong>SimPRO supplies operational records:</strong> jobs, schedules, technicians and leave. The application combines these with public holiday information and dashboard planning inputs, then calculates the displayed summaries.</p>
<p><strong>The dashboard holds planning inputs:</strong> intercompany hours, AFAC exclusion dates and additional team members can be maintained through the application. These planning edits do not replace updates to job and schedule records in SimPRO.</p>
<h2>How to read job status</h2><ul><li><strong>Scheduled Awaiting to be Done:</strong> review booked work and any overdue demand grouped into the row for the selected period.</li><li><strong>Tentative Awaiting Scheduling:</strong> normally indicates work without a scheduled date; the selected reporting period can affect grouping.</li><li><strong>Attendance Complete/Results To Be Released:</strong> for RM and AFAC, Progress jobs are treated as attendance complete. The remaining-hours calculation excludes completed attendance.</li><li><strong>AE Evac has a different rule:</strong> Progress means booked or scheduled, not automatically completed attendance. A scheduled date determines whether the job is classified as scheduled or tentative.</li></ul>
<div class="note"><strong>Current limitation:</strong> the Awaiting Client Info row is displayed, but the current status classifier does not assign jobs to it. Check source job records for missing information even when this row is empty.</div>
<h2>Why figures can take time to change</h2>
<p>The app caches data to reduce repeated requests to SimPRO. Standard Backlog lists poll every 60 seconds; raw source detail views do not use that polling. Dashboard sections have their own refresh behavior, so the screens may not all reflect a source change at exactly the same moment.</p>
<p>When comparing results, first check that the operation, stage, reporting month and DATACOM scope match. Allow background loading to finish. If an error appears, record the screen, reporting period and message for the administrator.</p>
<h2>Access and saved information</h2>
<p>Google group membership is checked at sign-in. Planning records are stored in local files and use Google Cloud Storage when configured. Reopen a planning view after saving to confirm the expected values are retained.</p>
<p class="small">This guide describes the application source reviewed locally. Production configuration and live SimPRO data were not tested. It is intended for staff learning the app, rather than as a deployment or system administration manual.</p>
<footer>AFSS Workload Dashboard | Application explanation | End of guide</footer></section></body></html>`;
const browser = await puppeteer.launch({headless:true});
try {
 const page = await browser.newPage();
 await page.setContent(html, {waitUntil:'load'});
 await page.emulateMediaType('print');
 console.log(await page.evaluate(() => ({title:document.title,sections:document.querySelectorAll('section').length,sectionHeights:[...document.querySelectorAll('section')].map(s=>Math.round(s.getBoundingClientRect().height))})));
 await page.pdf({path:'docs/AFSS-App-Explanation.pdf',format:'A4',printBackground:true,preferCSSPageSize:true});
 writeFileSync('docs/AFSS-App-Explanation.html',html);
} finally {await browser.close();}

