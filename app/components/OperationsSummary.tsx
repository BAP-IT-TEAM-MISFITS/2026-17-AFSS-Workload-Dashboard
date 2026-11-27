import Link from "next/link";
import Sparks from "./Sparks";

export type SummaryStats = { count: number; hrs: number; amt: number };
export type CompanySummary = SummaryStats & { id: number; label: string };
type Props = {
  view: "overview" | "financials";
  companies: CompanySummary[];
  total: SummaryStats;
  sources: { label: string; amount: number | null; href: string }[];
  ready: boolean;
  stale: boolean;
  period: string;
};
const money = (amount: number) => amount.toLocaleString("en-AU", { style: "currency", currency: "AUD", maximumFractionDigits: 0 });
const number = (value: number) => value.toLocaleString("en-AU", { maximumFractionDigits: 1 });

export default function OperationsSummary({ view, companies, total, sources, ready, stale, period }: Props) {
  const financial = view === "financials";
  const largest = Math.max(1, ...companies.map(company => company.amt));
  return <div className="summary-content">
    <div className="summary-context"><span>{period}</span><span>{!ready ? "Waiting for source data" : stale ? "Some source data may be outdated" : "Latest available snapshots"}</span></div>
    <div className="metric-grid">
      {[
        { label: "Workload items", value: number(total.count), detail: "Combined backlog and support counts", href: "/workload" },
        { label: "Estimated demand", value: `${number(total.hrs)} h`, detail: "Hours in the existing workload model", href: "/capacity" },
        { label: "Workload value", value: money(total.amt), detail: "Existing amounts and rate-based estimates", href: "/financials" },
      ].map((metric, index) => <Link href={metric.href} className={`metric-card metric-${index}`} key={metric.label}>{index === 2 && <Sparks count={8} />}<div className="metric-label">{metric.label}<span aria-hidden="true"><svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 11l6-6M6 5h5v5" /></svg></span></div><strong>{ready ? metric.value : "—"}</strong><p>{metric.detail}</p></Link>)}
    </div>
    <div className="overview-panels">
      <section className="application-panel">
        <div className="panel-heading"><div><h2>{financial ? "Audit value by company" : "Workload by company"}</h2></div><Link href="/workload" className="inline-flex items-center gap-1.5">View breakdown <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4" /></svg></Link></div>
        <div className="company-list">
          {companies.map((company, index) => <div className="company-summary" key={company.id}>
            <div className={`company-avatar company-${index}`} aria-hidden="true">{["RM", "AF", "AE"][index]}</div>
            <div className="company-summary-body"><div className="company-line"><h3>{company.label.split("\n")[0]}</h3><strong>{ready ? (financial ? money(company.amt) : `${number(company.count)} jobs`) : "—"}</strong></div>
              <p>{ready ? `${number(company.hrs)} estimated hours · ${money(company.amt)} workload value` : "Loading company totals…"}</p>
              <div className="value-track" aria-hidden="true"><span style={{ width: ready ? `${Math.max(0, company.amt / largest * 100)}%` : "0%" }} /></div>
            </div>
          </div>)}
        </div>
      </section>
      <section className="application-panel">
        <div className="panel-heading"><div><h2>{financial ? "Other value sources" : "Go to your next task"}</h2></div></div>
        {financial ? <div className="source-list">{sources.map(source => <Link href={source.href} key={source.label}><span>{source.label}</span><strong>{source.amount === null ? "—" : money(source.amount)}</strong></Link>)}</div> : <div className="task-list">
          {[{ href: "/jobs", title: "Review the job queue", text: "Inspect job details and export records." }, { href: "/capacity", title: "Plan auditor capacity", text: "Review availability, leave and demand." }, { href: "/support", title: "Explore support work", text: "See billable work, invested time and QA." }].map(task => <Link href={task.href} key={task.href}><div><h3>{task.title}</h3><p>{task.text}</p></div><span aria-hidden="true"><svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4" /></svg></span></Link>)}
        </div>}
      </section>
    </div>
    <div className="report-note"><span aria-hidden="true" className="shrink-0 mt-0.5"><svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><circle cx="8" cy="8" r="6.2" /><path d="M8 7.2v4M8 4.9v.1" /></svg></span><p>These views use the existing dashboard calculations and filters. Workload value includes estimates and is not a measure of payments received. Combined workload counts can include the same job in more than one work category.</p></div>
  </div>;
}
