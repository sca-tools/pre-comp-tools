# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primarily the author: an expert in WCA competitions who helps run them. Domain knowledge (events, rounds, groups, registrations, how first rounds determine attendance) can be assumed. Others may open shared links, but the interface is not written for newcomers.

## Product Purpose

A static page that answers practical questions about one WCA competition. Five tools of equal importance:

- **Overlaps**: who is registered for events that run at the same time.
- **Attendance**: which competitors come on which days.
- **Timetable**: the schedule as a preview and an A4 PDF.
- **Assignments**: who scrambles, runs and judges in each group, as a preview and an A4 PDF.
- **Live**: most personal records, and closest misses to the next round.

Success means picking a competition and reading the answer without explanation or detours.

## Positioning

Derives its answers from the competition's own public WCA data (registrations, schedule, assignments, live results), across both live result systems.

## Operating Context

Used on desktop and on phones; both matter. Links carry the competition and tool (`?comp=ID#tab`).

## Capabilities and Constraints

- Static TypeScript page built with Vite, no framework, no login. Hosted on GitHub Pages. The only backend is an optional Cloudflare Worker (`worker/`) that shares marks within a team.
- Data is fetched live from public APIs; overlap sets and options are stored in the browser per competition.
- Full feature list: `FEATURES.md`.
- Terminology: a "group" is a WCA heat, so sets of overlapping events are called "overlap sets".

## Evidence on Hand

Real competition data from the public WCA API. No logo, photography or testimonials exist; do not invent any.

## Product Principles

1. Expert first: do not label or explain what an expert already infers.
2. The five tools are equals; none is demoted to a side feature.
3. Clean on desktop and mobile alike.
4. It must not look like a standard, quickly generated AI page.

## Accessibility & Inclusion

Preserve what exists: keyboard operation, live regions, 44px touch targets, AA contrast in light and dark, reduced motion. Labels removed from view stay available to assistive technology.
