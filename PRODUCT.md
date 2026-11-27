# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Operations managers and coordinators across the Red Men / Adair group (RED ADAIR / TECHNICAL). They check the dashboard at a desk on a desktop, laptop or external monitor, and on a phone when away from the desk. Job: see how much audit and technical work is waiting, what it is worth, who is booked when, and whether supply covers demand, then act in Simpro.

## Product Purpose

AFSS Control Desk: a read-only operations dashboard over live Simpro data for three companies (REDMEN OPERATION, ADAIR OPERATIONS / AE Evac, CHUBB/AFAC). Success: managers trust the numbers at a glance and can plan auditor capacity, leave and workload without opening Simpro reports.

## Positioning

It joins three companies' Simpro data into one fire-protection operations view, applying the business's own rules (A CFSP jobs, AE Progress meaning, DATACOM exclusion, $100/h technical rate) that Simpro's own reports do not.

## Operating Context

Pages: Jobs (backlog table, Pending / Progress / Complete per company, raw views, CSV export, Job # links to Simpro), Overview, Workload, Financials, Auditor capacity (monthly schedule + auditor leave-planning calendar), Support work, Demand vs supply. Data refreshes every five minutes with a visible countdown. Google sign-in.

## Capabilities and Constraints

- Every number, table, page, filter and behaviour must stay exactly as is; design changes are visual only.
- Local-only testing copy: no commits, pushes, deploys or Simpro writes.
- Next.js app; styles in app/globals.css and app/workspace.css plus Tailwind classes in components.
- The user may reject a redesign; the previous look must remain restorable.

## Brand Commitments

- Fire-related identity with ember / spark animations is required (user-confirmed, repeatedly).
- Neutral group identity, not Red Men or Adair specific, but fire-related; must sit with the Red Men (red/white) and Adair (purple with red/orange) logos shown in the header.
- Rejected: navy/teal palettes; the soft pink / rose / maroon "girly" rendering of fire. Wanted: a corporate, company look that is still creative and unique.
- Terminology: "Auditor" (not technician) for the three capacity people: Josh Roger, Muhammad Soban, Ryan Gordon.

## Evidence on Hand

Logos: public/logo-redmen.png, public/logo-fire-audits.png, public/logo-evacuation.png; app/icon.svg (flame mark). All figures come live from Simpro; nothing may be invented.

## Product Principles

1. Numbers first: the figure a manager came for is the largest, clearest thing on the page.
2. Same truth everywhere: one total is never shown two different ways.
3. Explain the rule, not just the number (A CFSP only, DATACOM excluded, 8 h allowance).
4. Calm under load: live refresh never shifts or hides data mid-read.
