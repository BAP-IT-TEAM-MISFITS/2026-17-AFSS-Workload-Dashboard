export default function Loading() {
  return <div className="route-loading" role="status" aria-label="Loading page">
    <div className="skeleton skeleton-title" />
    <p>Opening workspace…</p>
    <div className="metric-grid">{[1, 2, 3].map(i => <div className="skeleton skeleton-card" key={i} />)}</div>
    <div className="skeleton skeleton-panel" />
  </div>;
}
