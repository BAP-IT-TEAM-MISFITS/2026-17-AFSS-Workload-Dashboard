"use client";

import { useEffect, useRef, useState } from "react";
import { countdownState, REFRESH_WINDOW_MS } from "../lib/countdown";

// Counts down to when the current Simpro snapshot reaches the refresh window
// (five minutes by default),
// then asks the page to fetch once and restarts from the new snapshot time.
export default function RefreshCountdown({ snapshotAt, onDue, windowMs = REFRESH_WINDOW_MS }: { snapshotAt: Date | null; onDue: () => void; windowMs?: number }) {
  const [now, setNow] = useState(() => Date.now());
  const firedFor = useRef<number | null>(null);
  const onDueRef = useRef(onDue);
  useEffect(() => { onDueRef.current = onDue; });

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const at = snapshotAt?.getTime() ?? null;
  const { label, progress, due } = countdownState(at, now, windowMs);

  useEffect(() => {
    if (at === null || !due || firedFor.current === at) return;
    firedFor.current = at;
    onDueRef.current();
  }, [at, due]);

  return <span className="refresh-countdown" role="timer" aria-live="off" title={`Simpro data is refreshed every ${windowMs >= 120_000 ? `${Math.round(windowMs / 60_000)} minutes` : windowMs >= 60_000 ? "minute" : `${Math.round(windowMs / 1000)} seconds`}`}>
    <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
      <circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" strokeOpacity=".22" strokeWidth="2.2" />
      <circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"
        strokeDasharray={`${progress * 50.27} 50.27`} transform="rotate(-90 10 10)" />
    </svg>
    <span>{label}</span>
  </span>;
}
