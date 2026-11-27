---
name: AFSS Control Desk
description: Read-only fire-protection operations desk over live Simpro data, rendered as a stamped service record.
colors:
  ground: "#e9ebec"
  sheet: "#fcfcfb"
  steel-1: "#f3f4f5"
  steel-2: "#e2e5e7"
  steel-3: "#cfd4d7"
  rule: "#d8dcde"
  rule-strong: "#b3babf"
  ink: "#15171a"
  ink-2: "#3a3f45"
  ink-3: "#5c636a"
  char: "#131417"
  char-2: "#1b1d21"
  char-3: "#262a2f"
  char-line: "#353a40"
  on-char: "#f1f2f3"
  on-char-2: "#b4bbc1"
  fire: "#d62b1f"
  fire-deep: "#a51d14"
  ember: "#ff6b1a"
  ember-hot: "#ffb347"
  spark: "#ffe2b0"
  pass: "#2e7d4f"
  amber: "#9a6512"
typography:
  display:
    fontFamily: "Barlow Condensed, Arial Narrow, Segoe UI, sans-serif"
    fontSize: "clamp(84px, 11vw, 152px)"
    fontWeight: 800
    lineHeight: 0.9
    letterSpacing: "-0.01em"
  headline:
    fontFamily: "Barlow Condensed, Arial Narrow, Segoe UI, sans-serif"
    fontSize: "clamp(38px, 4.4vw, 62px)"
    fontWeight: 800
    lineHeight: 0.95
    letterSpacing: "0.005em"
  figure:
    fontFamily: "Barlow Condensed, Arial Narrow, Segoe UI, sans-serif"
    fontSize: "clamp(40px, 4vw, 58px)"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "0"
  title:
    fontFamily: "Barlow Condensed, Arial Narrow, Segoe UI, sans-serif"
    fontSize: "17px"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "0.07em"
  body:
    fontFamily: "Barlow, Segoe UI, Arial, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.6
  label:
    fontFamily: "Barlow Condensed, Arial Narrow, Segoe UI, sans-serif"
    fontSize: "13px"
    fontWeight: 700
    letterSpacing: "0.08em"
  note:
    fontFamily: "Barlow, Segoe UI, Arial, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.5
rounded:
  none: "0px"
  hair: "1px"
  sm: "2px"
spacing:
  xs: "10px"
  sm: "14px"
  md: "18px"
  lg: "22px"
  xl: "26px"
components:
  button-primary:
    backgroundColor: "{colors.char-2}"
    textColor: "{colors.on-char}"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    padding: "6px 14px"
    height: "36px"
  button-primary-hover:
    backgroundColor: "{colors.char-3}"
  button-fire:
    backgroundColor: "{colors.fire}"
    textColor: "{colors.on-char}"
    rounded: "{rounded.sm}"
    padding: "0 16px"
    height: "36px"
  button-fire-hover:
    backgroundColor: "{colors.fire-deep}"
  stage-tab:
    backgroundColor: "{colors.steel-1}"
    textColor: "{colors.ink-2}"
    rounded: "{rounded.sm}"
    padding: "0 20px"
    height: "40px"
  stage-tab-active:
    backgroundColor: "{colors.fire}"
    textColor: "{colors.on-char}"
  input-field:
    backgroundColor: "#ffffff"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.sm}"
    height: "36px"
  header-tab:
    backgroundColor: "{colors.char-2}"
    textColor: "{colors.on-char}"
    typography: "{typography.title}"
    rounded: "{rounded.sm}"
    padding: "5px 11px 4px"
  ledger-sheet:
    backgroundColor: "{colors.sheet}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
  service-tag:
    backgroundColor: "{colors.steel-1}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "22px"
  service-tag-hot:
    backgroundColor: "{colors.char-2}"
    textColor: "{colors.on-char}"
  nav-item:
    backgroundColor: "{colors.char-2}"
    textColor: "{colors.on-char-2}"
    rounded: "{rounded.sm}"
    height: "44px"
  nav-item-active:
    backgroundColor: "{colors.char-3}"
    textColor: "{colors.on-char}"
---

# Design System: AFSS Control Desk

## Overview

**Creative North Star: "The Service Record"**

The desk reads like the fire-equipment service record auditors sign every day: brushed-steel service tags carry the headline figures, ruled logbook sheets carry the tables, and the charcoal workshop board around them (masthead, sidebar, login) glows with embers where the load runs hot. Fire is the signal, not the wallpaper: signal red and ember orange mark action, overflow and the current place; the working surface stays cool concrete and off-white paper so numbers read first.

Density is operational. Tables are hairline-ruled with tabular numerals, labels and figures are stamped in condensed caps, and every corner is a near-square 2px. Depth comes from the material metaphor (steel gradient, a punched hole cut through the tag, a stamped charcoal header tab), not from floating cards. Motion is reserved for two moments: headline figures stamp in on load, and overbooked calendar days smoulder.

Confirmed rejections: navy/teal palettes; the soft rose/maroon "ember glow" rendering of fire; the generic white-card SaaS grid.

The system ships as `app/service-record.css`, loaded last and scoped entirely under `html.sr`, over two legacy layers (`app/globals.css`, `app/workspace.css`) it overrides. New work styles against the `--sr-*` tokens in the Service Record layer, never against the legacy layers. The pre-redesign look is restorable from `artifacts/ui-backup-before-redesign-20261126/`.

**Key Characteristics:**
- Charcoal workshop chrome with rising ember sparks; cool concrete ground, not cream.
- Steel service tags (chamfered top corners, punched hole) for headline figures only.
- Ruled logbook sheets with stamped charcoal header tabs and hairline rules.
- Barlow Condensed stamped caps for figures, tabs and headings; Barlow for UI text.
- 2px corners everywhere; bars and rules are square.
- Fire red for action and overflow, amber for caveats, pass-green for clear.

## Colors

A cool steel-and-charcoal neutral field heated by a single fire family; state colours are muted and mechanical, never pastel.

### Primary
- **Signal Fire Red** (fire): the action colour. Fire buttons, the active stage tab, the selected calendar day, the underline rule beneath page titles, the 2px rule under the masthead, hover bars on charcoal buttons, the logbook margin rule (at 45% opacity) after the record number.
- **Deep Fire** (fire-deep): fire as text and edge. Links (job numbers, "View breakdown", backlog link), overbooked values, totals rows, error text, and the border of fire-filled buttons.

### Secondary
- **Ember Orange** (ember): heat on charcoal. Focus outline, active nav icon, hover border on tags and calendar days, sync/loading text, the radial glow at the foot of the masthead, sidebar, hero and hot tags.
- **Hot Ember** (ember-hot): light ember for text and lamps on charcoal: the masthead subtitle, the active-page indicator lamp, warning figures on the hero, company-menu dots.
- **Spark** (spark): the core of every drifting spark particle; always paired with an ember-hot/ember glow.

### Tertiary
- **Pass Green** (pass): saved/clear confirmations. Free calendar days use a tint of the same hue.
- **Caveat Amber** (amber): stale data, capacity issues and other caveats. Never used for overbooked.

### Neutral
- **Concrete Ground** (ground): page background behind all sheets.
- **Logbook Paper** (sheet): sheets, toolbars, queue surface, badges.
- **Steel 1 / 2 / 3** (steel-1, steel-2, steel-3): sheet header bands and table heads; empty bar tracks; disabled fills.
- **Hairline Rule / Strong Rule** (rule, rule-strong): row dividers and sheet borders; input, tab and control borders.
- **Ink / Ink 2 / Ink 3** (ink, ink-2, ink-3): figures and primary text; labels and secondary text; notes and captions.
- **Workshop Charcoal 1 / 2 / 3** (char, char-2, char-3): masthead base and button borders; sidebar, header tabs, charcoal buttons, table head rows; hover and active fills.
- **Charcoal Line** (char-line): dividers and borders on charcoal.
- **On-Charcoal / On-Charcoal 2** (on-char, on-char-2): text on charcoal; secondary text on charcoal.

### Heat Ramp (data)
Ranked sources are coloured by a seven-step heat ramp, hottest at the end: #ffe0a3, ember-hot, #ff8a2a, #f2611d, fire, fire-deep, #6e1510. Used for share bars, legend chips and ledger bars on Overview.

### Named Rules
**The Hot-Means-Over Rule.** Overbooked is fire-deep red with fire-to-ember bars; caveats are amber. Never swap them, and never use fire for decoration on the paper surface.

**The Cool Ground Rule.** The working surface is cool concrete and off-white paper. Ember tints appear on paper only as hover washes (#fff3ea family) and selected states.

## Typography

**Display / Stamp Font:** Barlow Condensed (with Arial Narrow, Segoe UI)
**Body Font:** Barlow (with Segoe UI, Arial)

**Character:** Condensed caps read like figures and headings stamped into steel; the regular-width Barlow carries everything a manager reads as sentences. Both load via next/font as `--font-stamp` and `--font-ui`.

### Hierarchy
- **Display** (800, clamp(84px, 11vw, 152px), 0.9): the Overview total hours on the charcoal nameplate. One per page at most.
- **Headline** (800, clamp(38px, 4.4vw, 62px), 0.95, uppercase): page titles, with a 56px fire rule beneath.
- **Figure** (800, clamp(40px, 4vw, 58px), 1): headline figures on service tags; smaller stamped figures (17-34px, 700-800) in ledgers, stats, calendars and tables.
- **Title** (700, 17px, 0.07em, uppercase): text inside stamped header tabs.
- **Body** (400, 15px, 1.6; 14px under 700px): UI text and intros, max 68ch.
- **Label** (700, 13px, 0.08em, uppercase): column heads, control labels, buttons (14-17px), stage counts.
- **Note** (400, 13px, 1.5-1.65): captions, report notes, detail lines in ink-3.

### Named Rules
**The Stamped Figures Rule.** Every number a manager came for is set in Barlow Condensed 700-800 with tabular numerals. Sentences never are.

**The Caps Are Stamped Rule.** Uppercase is reserved for the condensed face. Barlow body text is never set in caps.

## Layout

A fixed charcoal masthead (84px; identity left, logo nameplate centre, account right) sits above a charcoal sidebar and a concrete workspace padded `30px clamp(18px, 2.6vw, 44px) 40px`. Content stacks as sheets and tag rows with gaps from a 10/14/18/22/26px rhythm; Overview uses a 24px gap between the nameplate and the ledger.

Breakpoints: at 1100px the sidebar narrows to 205px and the logo plate shrinks; at 900px the logo plate aligns start; at 700px the masthead collapses to a single 60px charcoal bar (identity and subtitle, shrink-to-fit logo plate, Sign out, Menu), the sidebar becomes the menu, page titles drop to 40px and the hero total to 84px, and Jobs margins tighten to 12px.

## Elevation & Depth

Hybrid and material-led. Sheets sit almost flat (a 1px hairline lip plus a long, soft drop at −22px spread). Steel tags read as stamped metal through a vertical steel gradient, an inner top highlight and the punched hole. Charcoal surfaces get depth from an ember radial glow rising from their lower edge, not from shadow. There are no hard offset shadows.

### Shadow Vocabulary
- **Sheet lip** (`box-shadow: 0 1px 0 rgba(20,22,26,.04), 0 12px 26px -22px rgba(20,22,26,.5)`): every ruled sheet and the queue surface.
- **Tag** (`box-shadow: inset 0 1px #fff, 0 1px 0 rgba(20,22,26,.06), 0 10px 22px -16px rgba(20,22,26,.45)`): steel service tags at rest.
- **Hot tag** (`box-shadow: inset 0 1px rgba(255,255,255,.08), 0 14px 28px -14px rgba(120,40,10,.55)`): charcoal tags and the nameplate.
- **Ember bar** (`box-shadow: inset 0 -2px|-3px var(--sr-fire)`): hover on charcoal buttons, active month tab, demand head.
- **Popover** (`box-shadow: 0 18px 40px -12px rgba(20,22,26,.45)`): company menu panel.

### Named Rules
**The Glow Rises Rule.** Light on charcoal comes from below, as an ember radial at the foot of the surface. Never glow from the top or sides.

## Shapes

Near-square: 2px on every control, sheet, tag, tab and badge; 0 on bars, tracks, rules and table rows; 1px on legend chips. Circles appear only for status lamps and dots. Service tags take a 6-vertex clip-path with 14px chamfers on both top corners, and a 6px hole masked clean through near the top-right corner; the logo nameplate is an 8-vertex chamfered plate. Bars carry a 1px ink edge (`inset 0 0 0 1px rgba(21,23,26,.6)`) so heat colours hold against paper.

## Components

### Buttons
Stamped and mechanical.
- **Shape:** 2px corners, 36px minimum height (44-46px for primary nav actions).
- **Charcoal (default):** char-2 fill, char border, white condensed caps 14px 0.07em.
- **Hover / Focus:** char-3 fill plus a fire bar along the bottom edge; focus is a 2px ember outline at 2px offset.
- **Fire:** fire fill, fire-deep border, darkens to fire-deep on hover; disabled drops to steel-2 with ink-3 text.

### Chips
- **Stage tabs:** steel-1 with rule-strong border, condensed caps 16px; active is solid fire with a soft red drop.
- **Stage counts:** small stamped badges; pending is an amber tint, progress a fire tint, complete a green tint, each with a 1px inset edge; raw views are charcoal.

### Cards / Containers
- **Ruled logbook sheet:** sheet paper, 1px rule border, 2px corners, sheet-lip shadow. Header band in steel-1 with a strong rule beneath, holding a stamped header tab: a charcoal 2px plate with white condensed caps.
- **Steel service tag:** for headline figures only. Steel gradient, chamfer and punched hole, 22px padding; hover lifts 2px with an ember border and ember bottom bar. The hot variant is charcoal with a rising ember glow and sparks.
- **Nameplate (Overview hero):** a charcoal tag holding the display total, a light stamped label tab, a fact row divided by char-line hairlines, and the heat-ramp share bar.

### Inputs / Fields
- **Style:** white fill, 1px rule-strong border, 2px corners, 36px high, Barlow 14px 500; caret and accent are fire.
- **Focus:** 2px ember outline at 2px offset.
- **Labels:** condensed caps 13px in ink-2.

### Navigation
- **Sidebar:** charcoal with an ember glow at its foot and drifting embers. Items are 44px, Barlow 15px; hover is char-3; the active page has a raised char-3 plate, an ember icon and a glowing ember-hot indicator lamp at the right.
- **Icons:** drawn inline SVG strokes (1.6 in nav, 1.7 elsewhere, round caps). No glyph icons.
- **Phone:** one 60px charcoal bar with a Menu button; the sidebar opens beneath it.

### Ledger and Queue Tables
Ledger rows are hairline-ruled under a 2px ink head rule; heat-ramp bars are 8px, square, with the 1px ink edge. The Jobs queue has a charcoal head row with condensed caps, zebra rows (#fff / #f7f8f8), an ember hover wash, and a fire margin rule after the record number. Job numbers are fire-deep condensed links with a soft red underline.

### Auditor Calendar
Logbook grid of 2px day cells: free (green tint), partial (amber tint), full (ember tint), over (fire tint, fire-deep text, fire-to-ember bar, smouldering). Weekends are hatched steel. A short ink tick marks the hard 8 h capacity edge on each bar. Today is an inset 2px ink ring; selected is a 2px fire ring.

### Signature Motion
- **Stamp-in:** headline figures (hero total, tag figures, facts, totals, stats) land with a 0.48s press: from blurred and slightly oversized to settled, on `cubic-bezier(.16, 1, .3, 1)`, staggered 60ms.
- **Smoulder:** overbooked calendar days breathe an ember inner glow on a 3.6s loop; past days do not.
- **Sparks:** ember particles drift on masthead, sidebar, login and hot tags only.
- All of the above turn off under `prefers-reduced-motion`, as do tag and button lifts.

## Do's and Don'ts

### Do:
- **Do** put the figure a manager came for on a steel tag or the nameplate, stamped in Barlow Condensed 800.
- **Do** head every ruled sheet with a stamped charcoal header tab (17px, 0.07em caps) on a steel-1 band.
- **Do** keep all corners at 2px and all bars, tracks and rules square.
- **Do** mark overbooked in fire-deep and caveats in amber.
- **Do** give every data bar the 1px ink edge.
- **Do** draw icons as inline SVG strokes at 1.6-1.7.
- **Do** keep sparks and ember glows on charcoal surfaces.
- **Do** style new surfaces under `html.sr` with `--sr-*` tokens, in `app/service-record.css`.

### Don't:
- **Don't** use navy, teal, or a soft rose/maroon rendering of fire.
- **Don't** paint rivets, bevel rings or fake eyelets on tags; the hole is a mask cut through the tag.
- **Don't** put a small label above a heading; identity lines sit beneath the title they belong to.
- **Don't** use unicode or emoji glyphs as icons.
- **Don't** use hard offset shadows.
- **Don't** use the tag silhouette for ordinary containers; tables and lists live on ruled sheets.
- **Don't** add motion beyond stamp-in, smoulder and sparks, and never without a reduced-motion off switch.
- **Don't** style new work in `app/globals.css` or `app/workspace.css`; they are legacy layers.
