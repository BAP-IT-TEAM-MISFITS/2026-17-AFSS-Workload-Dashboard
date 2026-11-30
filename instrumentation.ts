export async function register() {
  if (process.env.AFSS_LOCAL_ONLY !== "1" && process.env.NEXT_RUNTIME === "nodejs" && process.env.NODE_ENV !== "development") {
    const { warmAll } = await import("./app/lib/simpro");
    const { warmLeave } = await import("./app/api/leave/core");
    const { warmTechSupport } = await import("./app/api/tech-support/core");
    const { warmAfacProspect } = await import("./app/api/afac-prospect/core");

    // Run warmup entirely in the background so the server becomes ready immediately
    // and Cloud Run health checks pass. warmAll() reads from GCS (fast) so no
    // rate-limit delay is needed before warmLeave/warmTechSupport/warmAfacProspect.
    (async () => {
      await warmAll();
      await Promise.allSettled([warmLeave(), warmTechSupport(), warmAfacProspect()]);
    })().catch(e => console.error("[warmup] failed:", e));

    // Live has no scheduler, so save the app's copy of this month's (and last
    // month's closing) auditor capacity every 15 minutes, even when nobody has
    // the Capacity page open. Best effort: Cloud Run may pause idle CPU.
    const { getWorkforceMonth } = await import("./app/lib/workforceSource");
    const { addMonths } = await import("./app/lib/calendarMath");
    const sydneyMonth = () => new Intl.DateTimeFormat("en-CA", { timeZone: process.env.SIMPRO_TIME_ZONE ?? "Australia/Sydney", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()).slice(0, 7);
    let saving = false;
    const saveCapacity = async () => {
      if (saving) return;
      saving = true;
      try { await getWorkforceMonth(sydneyMonth()); await getWorkforceMonth(addMonths(sydneyMonth(), -1)); }
      catch (error) { console.error("[capacity-history]", error instanceof Error ? error.message : error); }
      finally { saving = false; }
    };
    setTimeout(saveCapacity, 60_000).unref();
    setInterval(saveCapacity, 15 * 60_000).unref();
  }

  // Local preview: there is no Cloud Scheduler, so keep the five-minute source
  // caches refreshed from a timer. Pages then open on current data instead of
  // the first visitor after expiry waiting on Simpro (Auditor capacity included).
  // Read-only GET requests,
  // one run at a time, every four minutes.
  if (process.env.AFSS_LOCAL_ONLY === "1" && process.env.NEXT_RUNTIME === "nodejs") {
    const scope = globalThis as typeof globalThis & { afssKeepWarmStarted?: boolean };
    if (scope.afssKeepWarmStarted) return;
    scope.afssKeepWarmStarted = true;
    const { warmAll } = await import("./app/lib/simpro");
    const { warmTechSupport } = await import("./app/api/tech-support/core");
    const { warmAfacProspect } = await import("./app/api/afac-prospect/core");
    const { getWorkforceMonth } = await import("./app/lib/workforceSource");
    const sydneyMonth = () => new Intl.DateTimeFormat("en-CA", { timeZone: process.env.SIMPRO_TIME_ZONE ?? "Australia/Sydney", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()).slice(0, 7);
    let running = false;
    const run = async () => {
      if (running) return;
      running = true;
      try {
        await warmAll();
        // AFAC entries are refreshed once older than three minutes so they
        // never reach the five-minute expiry between runs.
        await Promise.allSettled([warmTechSupport(), warmAfacProspect(3 * 60_000)]);
        // Auditor capacity for the current month, so the page opens on a
        // snapshot under five minutes old (served while it refreshes).
        await getWorkforceMonth(sydneyMonth()).catch(error => console.error("[keep-warm] capacity:", error instanceof Error ? error.message : error));
        // Last month: the saved copy (and its one-off closing copy after month end).
        const [y, m] = sydneyMonth().split("-").map(Number);
        const last = new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
        await getWorkforceMonth(last).catch(error => console.error("[keep-warm] last month:", error instanceof Error ? error.message : error));
      } catch (error) {
        console.error("[keep-warm] refresh failed:", error instanceof Error ? error.message : error);
      } finally { running = false; }
    };
    setTimeout(run, 5_000).unref();
    setInterval(run, 4 * 60_000).unref();
  }
}
