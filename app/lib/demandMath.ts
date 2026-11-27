// Demand vs supply maths for the /demand page. Pure so it can be tested.

export const AUDITORS = 3;
export const HOURS_PER_DAY = 8;

// Monday-Friday days in a calendar month (month is 1-12).
export function weekdaysInMonth(year: number, month: number): number {
  let count = 0;
  for (let d = 1, last = new Date(year, month, 0).getDate(); d <= last; d++) {
    const day = new Date(year, month - 1, d).getDay();
    if (day !== 0 && day !== 6) count++;
  }
  return count;
}

export type DemandInputs = {
  year: number;
  month: number;
  backlogHours: number;      // audit backlog (Workload)
  afacProspectHours: number;
  otherBillableHours: number;
  investedHours: number;
  qaHours: number;
  technicalSupplyHours: number; // manually entered
};

export function computeDemand(i: DemandInputs) {
  const supplyAuditHours = AUDITORS * HOURS_PER_DAY * weekdaysInMonth(i.year, i.month);
  const demandAuditHours = i.backlogHours + i.afacProspectHours;
  const excessAuditHours = demandAuditHours - supplyAuditHours;
  const supplyTechHours = i.technicalSupplyHours;
  const demandTechHours = i.otherBillableHours + i.investedHours + i.qaHours;
  const excessTechHours = demandTechHours - supplyTechHours;
  const supplyOverallHours = supplyAuditHours + supplyTechHours;
  const demandOverallHours = demandAuditHours + demandTechHours;
  const varianceHours = demandOverallHours - supplyOverallHours;
  const varianceDays = varianceHours / HOURS_PER_DAY;
  return {
    supplyAuditHours, demandAuditHours, excessAuditHours, excessAuditDays: excessAuditHours / HOURS_PER_DAY,
    supplyTechHours, demandTechHours, excessTechHours, excessTechDays: excessTechHours / HOURS_PER_DAY,
    supplyOverallHours, demandOverallHours, varianceHours, varianceDays, varianceWeeks: varianceDays / 5,
  };
}
