// Simpro web app (same host for every company; job numbers are unique across
// companies, so one link format works for RM, AE and AFAC). Verified
// 2026-11-26: Simpro switches the session to the job's company on open.
export const SIMPRO_WEB_URL = "https://redmen.simprosuite.com";

// Link for a Job # cell, or null when the cell is not a plain job number.
export function simproJobUrl(value: unknown): string | null {
  const id = typeof value === "number" ? String(value) : typeof value === "string" ? value.trim() : "";
  if (!/^[1-9]\d*$/.test(id)) return null;
  return `${SIMPRO_WEB_URL}/staff/editProject.php?jobID=${id}`;
}
