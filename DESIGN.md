---
name: WCA Pre-Competition Tools
description: One competition, five equal coloured tools, answers in even rows
colors:
  service-blue: "#1a1ab8"
  service-blue-deep: "#12128c"
  overlaps-yellow: "#ffe600"
  attendance-cyan: "#29d9e8"
  timetable-green: "#35d267"
  assignments-violet: "#c493ff"
  live-coral: "#ff7468"
  ink: "#0b0b2b"
  muted-ink: "#4a4c7c"
  row-tint: "#eeeffc"
  page: "#ffffff"
  header-muted: "#d3d6ff"
  error: "#b3261e"
typography:
  display:
    fontFamily: "Sofia Sans Semi Condensed, Arial Narrow, system-ui, sans-serif"
    fontSize: "2.875rem"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "-0.01em"
  headline:
    fontFamily: "Sofia Sans Semi Condensed, Arial Narrow, system-ui, sans-serif"
    fontSize: "1.75rem"
    fontWeight: 800
    lineHeight: 1.1
  body:
    fontFamily: "Sofia Sans Semi Condensed, Arial Narrow, system-ui, sans-serif"
    fontSize: "1.1875rem"
    fontWeight: 400
    lineHeight: 1.3
  small:
    fontFamily: "Sofia Sans Semi Condensed, Arial Narrow, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
spacing:
  gutter: "56px"
  gutter-medium: "32px"
  gutter-phone: "16px"
  row-pad: "14px"
components:
  button:
    textColor: "{colors.ink}"
    height: "46px"
    padding: "0 18px"
  button-primary:
    backgroundColor: "{colors.service-blue}"
    textColor: "{colors.page}"
    height: "46px"
    padding: "0 18px"
  button-primary-hover:
    backgroundColor: "{colors.service-blue-deep}"
  tab:
    textColor: "{colors.ink}"
    height: "68px"
  tab-selected:
    height: "80px"
  pick-open:
    backgroundColor: "{colors.overlaps-yellow}"
    textColor: "{colors.ink}"
    padding: "14px"
---

# Design System: WCA Pre-Competition Tools

## Overview

**Creative North Star: "The Teletext Service"**

One competition, five equal tools, answers in even rows. The page borrows teletext's coloured keys, its fixed row pitch and its flat colour, and nothing of its pixels or black screen. Structure comes from colour fields, alignment and alternating row tints, never from cards.

It is written for an expert. Text appears only when it changes how a number is read; headings that would repeat the tab are kept for screen readers alone.

**Key Characteristics:**
- Deep blue competition header above five equal colour tabs.
- A tool's colour marks its tab and its current selection, nothing else.
- Square corners, no cards, no shadows on the page.
- One typeface with aligned numerals.
- The same five tab colours in light and dark.

## Colors

Pure, flat signal colours on a white page under a deep blue header.

### Primary
- **Service Blue** (#1a1ab8): the competition header, the primary button, and counts on the page. Counts turn #b3b8ff in dark mode.

### Secondary
- **Overlaps Yellow** (#ffe600): Overlaps tab, open set, chosen event chips.
- **Attendance Cyan** (#29d9e8): Attendance tab and open day group.
- **Timetable Green** (#35d267): Timetable tab.
- **Assignments Violet** (#c493ff): Assignments tab.
- **Live Coral** (#ff7468): Live tab.

### Neutral
- **Ink** (#0b0b2b): text, control borders, and all text on tool colours. #f1f2ff in dark mode.
- **Muted Ink** (#4a4c7c): WCA IDs, end times, days, notes. #b1b4e0 in dark mode.
- **Row Tint** (#eeeffc): every other row, and hover. #171739 in dark mode.
- **Page** (#ffffff): #0b0b24 in dark mode.
- **Error** (#b3261e): failed requests. #ffa79f in dark mode; white in the header.

### Named Rules
**The One Key Rule.** Each of the five bright colours belongs to one tool. It never decorates, and never marks success, warnings or links. The one exception: a name tapped in Assignments turns green (#35d267) with a check mark, to be read at a glance in a busy hall.

**The Ink on Key Rule.** Text on a tool colour is always Ink (#0b0b2b), in dark mode too.

## Typography

**Font:** Sofia Sans Semi Condensed (self-hosted variable font, 400 to 800), with Arial Narrow and system-ui behind it. Narrow enough for long names beside numbers, with tabular numerals everywhere.

### Hierarchy
- **Display** (800, 2.875rem, 1; 2rem on phones): the competition name.
- **Headline** (800, 1.75rem, 1.1): days, lists in Live, and the titles of pick rows. Tabs are 1.6875rem.
- **Count** (800, 2rem; 3.125rem in the open row): the number of people in a set or group.
- **Body** (400, 1.1875rem, 1.3; 1.125rem on phones): rows and controls. 600 for events and buttons, 800 for start times and counts.
- **Small** (400, 1rem): days beside events, rooms, attempts.

## Layout

Colour bands run the full width; content keeps a gutter of 56px (32px below 1200px, 16px below 720px) and stops growing at 1600px. Pick lists take 340 to 500px with a 72px gap to the details. Below 900px details open under their item. Below 720px the tabs move to the bottom edge and rows run edge to edge. Table rows are at least 36px high.

**The Even Rows Rule.** Lists are rows of equal rhythm with alternating tint, not boxes or ruled tables.

## Elevation & Depth

Flat. Depth comes from colour fields only.

**Shadow Vocabulary:** `0 12px 32px rgb(0 0 0 / 0.3)`, for the two lists that open over the page.

**The Only One Thing Floats Rule.** Only the search list over an open competition and the name suggestions in Assignments have a shadow. Both have square corners, tinted rows and a Service Blue highlight.

## Shapes

Square corners throughout. Controls have a 2px Ink border; the search box in the header has none.

## Components

### Buttons
Plain and square: 46px high, 2px Ink border, weight 600. Hover fills with Row Tint. The primary one is Service Blue and darkens to #12128c. Disabled is 55% opacity. Minor actions on an open item are underlined text.

### Tabs
Five equal colour blocks; below 900px they are as wide as their labels need. The open one is 12px taller than its neighbours (14px on phones, growing upwards); hover adds 6px. The height change takes 0.18s and is off with reduced motion.

### Pick Row
Title, an optional second line, and the count at the right. Open, it fills with the tool's colour and the count grows. Its actions sit directly below.

### Chips
Event toggles: 40px high, Ink border; chosen ones fill with the tool's colour.

### Inputs
46px high, square, page-coloured. Focus is a 3px outline with a 2px gap, blue on the page and white in the header.

### Rows
People, rounds and rankings: alternating Row Tint, 14px side padding. On phones, name and WCA ID share a line with events below; events are left out when they are the same for everyone.

## Do's and Don'ts

### Do:
- **Do** put the count at the right edge of the row it belongs to.
- **Do** use short event names (3x3, OH, 3BLD, FMC) on the page and full ones in the PDF and copied text.
- **Do** keep removed labels available to assistive technology with `.visually-hidden`.
- **Do** open details beside the list from 900px and below the open item under that.

### Don't:
- **Don't** add cards, rounded boxes, or a sixth bright colour.
- **Don't** explain what a competition organiser already knows.
- **Don't** use a tool's colour for buttons; the primary button is Service Blue (#1a1ab8).
- **Don't** set text in a tool colour on the page background.
