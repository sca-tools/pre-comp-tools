# WCA Pre-Competition Tools — Features

Static TypeScript page using the public WCA API, no framework, built with Vite. An optional server in `worker/` shares marks within a team. Always keep mobile experience in mind.

- `index.html`, `src/style.css`, `src/fonts/` (Sofia Sans Semi Condensed, OFL); the design is described in `DESIGN.md`, users and principles in `PRODUCT.md`
- `src/split.ts`: a pick list with its details beside it (from 900px) or below the open item; used by Overlaps and Attendance
- `src/main.ts` (loading, overview), `src/picker.ts` (competition search, status line), `src/tabs.ts`
- `src/wca.ts` (API, types, names), `src/schedule.ts` (WCIF schedule), `src/competition.ts` (the loaded competition every tool renders from)
- One module per tool: `src/overlaps.ts`, `src/attendance.ts`, `src/timetable.ts`, `src/assignments.ts`, `src/live.ts`
- Live results: `src/live-results.ts` (loads both live systems into one shape), `src/live-stats.ts` (statistics, no DOM)
- `src/pdf.ts` (timetable) and `src/assignments-pdf.ts` with jsPDF (MIT) are separate chunks, loaded only when a PDF is downloaded
- Run locally: `npm install`, then `npm run dev`; `npm run build` type-checks and writes `dist/`
- Deploy: `.github/workflows/deploy.yml` publishes to GitHub Pages on every push to `main` (set Settings → Pages → Source to "GitHub Actions" once)

## Implemented

### Shared
- **Competition search**: upcoming and ongoing competitions (including those that ended yesterday, for time zones), cancelled ones skipped; filter by name, ID, city or country code, accent-insensitive; "Showing 100 of N" when capped.
- **Keyboard**: arrow keys move through the list, Enter picks the top match, Escape closes. With a competition open, the list lies over the page and also closes on a click outside.
- **URL state**: `?comp=ID#tab` keeps competition and tab on refresh and in shared links, including past competitions. The last selected competition is also kept in `localStorage` and reopened when the URL has no `?comp=`.
- **List on demand**: with a competition selected, a page load fetches only that competition; the full list is loaded when the search box is first focused.
- **Fresh data**: every fetch bypasses the browser cache (`no-store`); fetch time shown with a Refresh button.
- **Competition header**: name, dates, place and competitor count; accepted, competing registrations only.
- **Event names**: short on the page (OH, 3BLD, FMC), full in the PDF and in copied text.
- **Tabs**: Overlaps, Attendance, Timetable, Assignments, Live, each with its own colour; at the bottom edge on phones; arrow keys switch tabs.
- **Errors**: plain-language messages with Retry; keeps showing the previous data on failure.
- **Accessibility and mobile**: labelled inputs, live regions, 44px touch targets, visually hidden headings and table headers, stacked tables on phones, reduced motion, dark mode with AA contrast.

### Overlaps
- **Overlap sets**: named sets of events, saved in `localStorage` per competition; one set is open at a time; Edit shows its name and event chips; remove with undo.
- **Schedule suggestions**: events running at the same time (across rooms and venues) are pre-filled as sets on first visit, and offered again when missing from the list; later rounds are flagged.
- **Clashes**: recomputed on every change; count per set, everyone registered for 2+ of the open set's events with those events, and the total affected when there are several sets; copy as text.
- **Events**: registered competitors and days per event.

### Attendance
- **By day**: competitors grouped by the days they attend, based on each event's first round (venue timezone); people coming on several days have their events listed per day.

### Timetable
- **Preview and A4 landscape PDF**: per day, a striped table with event and round (Final for the last), start, end, and competitors from published assignments. Rounds with several groups get one row per group with its own times.
- Newcomer tutorials (activity code `other-tutorial`) show the number of newcomers whose first day is that day, based on the first rounds of their events.
- PDF days sit side by side, one column each (up to three per page). Text shrinks from 9 pt to at most 6.3 pt when that saves pages; a day that is still too long continues in its column on the next page.
- PDF columns option: a one-day competition can be repeated in 1–4 columns, a two-day one as Sat / Sun or Sat / Sun / Sat / Sun. With three or more days each is printed once, so the option is hidden.
- Rounds held in several rooms at once are merged into one row; rooms shown only where rounds or groups run in parallel.
- Option to include breaks and other activities (lunch, check-in, awards), with a dropdown to pick which ones; the choice is saved in `localStorage` per competition.
- Option (on by default) for a PDF column with an empty box per round or group, to tick by hand once the results are double-checked; saved in `localStorage`.
- PDF contains only the day tables, headed by weekday, in black, white and grey.

### Assignments
- **Preview and A4 PDF**, landscape or portrait (saved in `localStorage`): scramblers, runners and judges of every group from the published assignments, by day and round in schedule order, with the number of people per role and of competitors. Competitors are not named. Roles a competition never assigns are left out; without any staff assignments there is no PDF.
- Groups of different events with the same number, room and times are one group: the rounds share a heading, people assigned in several of them are listed once, and competitors are also counted per event. Rounds that only partly overlap stay separate.
- **Marking who is there**: a tap on a name turns it green (the person is doing the assignment), another tap takes it back; the count per role then reads 12/14. Saved in `localStorage` per competition (`src/marks.ts`), by group code, role and registrant, so marks survive a refresh and re-saved groups. Not in the PDF.
- **Helpers without assignment**: the field after each list adds anyone, picked from the suggested registered people (`src/suggest.ts`; arrow keys, Enter, Escape) or typed freely; adding someone assigned there marks their assignment instead. They are shown with a × (a tap removes them) and counted separately ("4/14 +1"). Rounds without published assignments are on the page for this, but not in the PDF.
- **Stats** (`src/assignment-stats.ts`): groups judged, run and scrambled per person from the marks, in one table with and one without assignment; a tap on a column sorts by it. "Not completed" lists who wasn't marked for which assignments, most first: only in groups that have ended and where somebody was marked, in any role.
- **CSV**: the stats per person, for a spreadsheet (separated by semicolons).
- **Sharing with a team** (`src/share.ts`, `src/team.ts`, server in `worker/`): the admin password gives a secret link per competition, with a QR code. Opening it once joins the team; the code is kept in `localStorage` and taken out of the address. Taps show at once, wait on the phone without a connection, and reach the others within about 10 seconds; for each name the latest tap wins. Marks made before joining stay private, except those of whoever creates the team. Replacing the link locks out the old one and keeps the marks; stopping deletes everything on the server.
- Names are alphabetical down each column, without the local spelling in brackets. Rooms are shown when the competition uses several: beside the round, or per group when its groups are in different rooms.
- The PDF uses as few pages as possible: text shrinks from 11 pt to at most 9.4 pt, and a day starts on a new page only if that costs none. A round is never split across pages, unless it is longer than one: then it continues between two groups and repeats its name.
- The PDF embeds static TTF versions of Sofia Sans Semi Condensed, because the built-in PDF fonts lack letters such as ć and ő. Letters it lacks too (Vietnamese) lose their accents.

### Live
- **Source**: `scoretaking_software` in the competition info decides between the WCA website's live results (`/api/v1/competitions/ID/live/rounds`) and WCA Live's GraphQL API. Fetched when the tab is opened, once the competition has started; own Refresh button. The WCA website needs one request per round and is rate limited, so locked (final) rounds are fetched once per visit. Finished competitions keep working.
- **People**: names link to the person's results in the live system, WCA IDs to their WCA profile. Near-misses also link the results of the round that decided it.
- **Most personal records**: top 10 by number of singles and averages tagged PR or better by the live system, with the events. First results in an event count.
- **Closest to the next round**: top 10 smallest time margins to the last qualifying result, with the round missed, the result and attempts, and the result needed (including the single when an average was tied). Only finished rounds, or ones whose next round is open. Linked rounds use the better result. People who qualified but gave up their place are not listed. Fewest Moves and Multi-Blind are left out because margins aren't times.
