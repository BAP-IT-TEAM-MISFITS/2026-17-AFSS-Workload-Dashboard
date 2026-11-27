export const REFRESH_WINDOW_MS = 5 * 60_000; // source caches refresh every five minutes

// What the refresh countdown shows for a snapshot time (ms) at a given moment.
export function countdownState(snapshotAt: number | null, now: number, windowMs = REFRESH_WINDOW_MS) {
  const left = snapshotAt === null ? null : snapshotAt + windowMs - now;
  const label = left === null ? "Waiting for data"
    : left > 0 ? `Next refresh in ${Math.floor(left / 60_000)}:${String(Math.floor((left % 60_000) / 1000)).padStart(2, "0")}`
    : "Refreshing…";
  const progress = left === null ? 0 : Math.min(1, Math.max(0, left / windowMs));
  return { left, label, progress, due: left !== null && left <= 0 };
}
