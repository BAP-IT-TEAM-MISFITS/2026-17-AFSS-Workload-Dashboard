export default function Sparks({ count = 8 }: { count?: number }) {
  return <div className="ov-sparks" aria-hidden="true">{Array.from({ length: count }, (_, i) => <span key={i} />)}</div>;
}
