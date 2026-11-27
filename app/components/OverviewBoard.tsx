import Link from "next/link";

export type OverviewRow = { key: string; label: string; group: "Job backlog" | "Support and demand"; jobs: number; hrs: number; amt: number; href: string };
type Props = { rows: OverviewRow[]; ready: boolean; stale: boolean; period: string };

const money = (amount: number) => amount.toLocaleString("en-AU", { style: "currency", currency: "AUD", maximumFractionDigits: 0 });
const num = (value: number, digits = 1) => value.toLocaleString("en-AU", { maximumFractionDigits: digits });
// Heat ramp, hottest (largest share) first: white-hot to deep red.
const SHADES = ["#ffe0a3", "#ffb347", "#ff8a2a", "#f2611d", "#d62b1f", "#a51d14", "#6e1510"];

const Arrow = () => <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4" /></svg>;

export default function OverviewBoard({ rows, ready, stale, period }: Props) {
  const ranked = [...rows].sort((a, b) => b.hrs - a.hrs);
  const totalHrs = ranked.reduce((s, r) => s + r.hrs, 0);
  const totalJobs = ranked.reduce((s, r) => s + r.jobs, 0);
  const totalAmt = ranked.reduce((s, r) => s + r.amt, 0);
  const share = (hrs: number) => (totalHrs > 0 ? hrs / totalHrs * 100 : 0);
  const top = ranked[0];
  const status = !ready ? "Waiting for source data" : stale ? "Some source data may be outdated" : "Latest available snapshots";

  return <div className="ov">
    <section className="ov-hero" aria-label="Total estimated demand">
      <div className="ov-sparks" aria-hidden="true">{Array.from({ length: 14 }, (_, i) => <span key={i} />)}</div>
      <div className="ov-hero-top">
        <div className="ov-total">
          <p className="ov-total-label">Estimated demand · {period}</p>
          <p className="ov-total-value" aria-live="polite">{ready ? num(totalHrs) : "—"}<small> hours</small></p>
          <p className="ov-total-note">{ready && top ? `${top.label} is the largest share at ${num(share(top.hrs), 0)}%.` : "Collecting the latest numbers from each source."}</p>
        </div>
        <dl className="ov-facts">
          <div><dt>Work items</dt><dd>{ready ? num(totalJobs, 0) : "—"}</dd></div>
          <div><dt>Workload value</dt><dd>{ready ? money(totalAmt) : "—"}</dd></div>
          <div><dt>Data status</dt><dd className={stale ? "ov-warn" : ""}>{status}</dd></div>
        </dl>
      </div>
      <div className="ov-share" role="img" aria-label={ready ? `Share of estimated hours: ${ranked.map(r => `${r.label} ${num(share(r.hrs), 0)}%`).join(", ")}` : "Loading"}>
        {ready && ranked.filter(r => r.hrs > 0).map((r, i) => <span key={r.key} style={{ flexGrow: r.hrs, background: SHADES[i % SHADES.length] }} title={`${r.label}: ${num(r.hrs)} h`} />)}
      </div>
      <ul className="ov-legend">
        {ranked.map((r, i) => <li key={r.key}><i style={{ background: SHADES[i % SHADES.length] }} aria-hidden="true" />{r.label}</li>)}
      </ul>
    </section>

    <section className="ov-ledger" aria-label="Demand by source, largest first">
      <div className="ov-ledger-head"><h2>Where the work sits</h2><p>Ranked by estimated hours</p></div>
      <div className="ov-table" role="table">
        <div className="ov-row ov-row-head" role="row"><span role="columnheader">Source</span><span role="columnheader" className="r">Items</span><span role="columnheader" className="r">Hours</span><span role="columnheader" className="r">Value</span><span role="columnheader">Share of hours</span><span aria-hidden="true" /></div>
        {ranked.map((r, i) => <Link href={r.href} className="ov-row" role="row" key={r.key}>
          <span className="ov-name" role="cell"><i style={{ background: SHADES[i % SHADES.length] }} aria-hidden="true" /><b>{r.label}</b><small>{r.group}</small></span>
          <span className="r" role="cell" data-label="Items">{ready ? num(r.jobs, 0) : "—"}</span>
          <span className="r" role="cell" data-label="Hours">{ready ? num(r.hrs) : "—"}</span>
          <span className="r" role="cell" data-label="Value">{ready ? money(r.amt) : "—"}</span>
          <span className="ov-bar" role="cell"><em><u style={{ width: ready ? `${share(r.hrs)}%` : "0%", background: SHADES[i % SHADES.length] }} /></em><b>{ready ? `${num(share(r.hrs), 0)}%` : "—"}</b></span>
          <span className="ov-go" aria-hidden="true"><Arrow /></span>
        </Link>)}
      </div>
    </section>

    <nav className="ov-next" aria-label="Go to">
      <Link href="/jobs"><span>Review the job queue</span><Arrow /></Link>
      <Link href="/capacity"><span>Plan auditor capacity</span><Arrow /></Link>
      <Link href="/support"><span>Explore support work</span><Arrow /></Link>
    </nav>
    <p className="ov-note">Figures use the existing dashboard calculations and filters. Workload value includes estimates and is not a measure of payments received. The same job can appear in more than one work category.</p>
  </div>;
}
