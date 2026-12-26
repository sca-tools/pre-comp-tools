// Timetable: the competition schedule as a preview and, on request, an A4 PDF.

import type { Competition } from "./competition";
import { firstRoundDays, weekdayLabel, type ScheduledActivity } from "./schedule";
import { $, clockTime, h, loadJson, plural, saveJson } from "./util";
import { eventName, roundName, shortEventName } from "./wca";

// --- Model ------------------------------------------------------------------

// A break, a round, or one group of a round that has several.
export interface TimetableRow {
  start: string;
  end: string;
  name: string;
  isOther: boolean;
  competitors: string; // newcomers for a tutorial, otherwise "" until assignments are published
  rooms: string; // "" unless something else runs in parallel elsewhere
}

export interface Timetable {
  days: { label: string; rows: TimetableRow[] }[];
  hasCompetitors: boolean;
  hasAssignments: boolean;
}

interface Slot {
  name: string;
  start: number;
  end: number;
  rooms: Set<string>;
  competitors: number;
}

// The same round (or break) held in one or more rooms at once.
interface Block extends Slot {
  code: string;
  isOther: boolean;
  date: string;
  timezone: string;
  groups: Map<string, Slot>; // by group code, merged across rooms
}

type Span = Pick<Slot, "start" | "end">;
const overlaps = (a: Span, b: Span) => a.start < b.end && b.start < a.end;
const sameRooms = (a: Slot, b: Slot) => a.rooms.size === b.rooms.size && [...a.rooms].every((room) => b.rooms.has(room));

function extend(slot: Slot, { start, end }: Span, room: string) {
  slot.start = Math.min(slot.start, start);
  slot.end = Math.max(slot.end, end);
  slot.rooms.add(room);
}

// Newcomers by the first day they come, going by the first rounds of their events.
function newcomersByFirstDay({ competitors, activities }: Competition): Map<string, number> {
  const dayOf = firstRoundDays(activities);
  const counts = new Map<string, number>();
  for (const { wcaId, eventIds } of competitors) {
    const [first] = eventIds.flatMap((id) => dayOf.get(id) ?? []).sort();
    if (!wcaId && first) counts.set(first, (counts.get(first) ?? 0) + 1);
  }
  return counts;
}

// `keepOther` decides by name which breaks and other activities are included.
// `nameEvent` gives the event names: short on the page, full in the PDF.
export function buildTimetable(comp: Competition, keepOther: (name: string) => boolean, nameEvent = eventName): Timetable {
  const { wcif, activities } = comp;
  const newcomers = newcomersByFirstDay(comp);
  const roundCounts = new Map(wcif.events.map((e) => [e.id, e.rounds.length]));
  const assigned = new Map<number, number>(); // activity id -> competitors
  for (const { activityId, assignmentCode } of wcif.persons.flatMap((p) => p.assignments ?? []))
    if (assignmentCode === "competitor") assigned.set(activityId, (assigned.get(activityId) ?? 0) + 1);

  const nameOf = ({ eventId, round, attempt, source }: ScheduledActivity) => {
    if (eventId === "other") return source.name;
    if (!round) return nameEvent(eventId);
    return `${nameEvent(eventId)}, ${roundName(round, roundCounts.get(eventId) ?? 0)}${attempt ? `, Attempt ${attempt}` : ""}`;
  };

  const blocks: Block[] = [];
  for (const activity of activities) {
    const { source, start, end, date, timezone, room } = activity;
    const isOther = activity.eventId === "other";
    if (isOther ? !keepOther(source.name) : !roundCounts.has(activity.eventId)) continue;
    const code = source.activityCode;
    const name = nameOf(activity);
    let block = blocks.find((b) => b.code === code && b.name === name && b.date === date && overlaps(activity, b));
    if (!block) blocks.push((block = { code, name, isOther, start, end, date, timezone, rooms: new Set(), competitors: 0, groups: new Map() }));
    extend(block, activity, room);
    for (const child of source.childActivities) {
      const span = { start: Date.parse(child.startTime), end: Date.parse(child.endTime) };
      const number = child.activityCode.match(/-g(\d+)/)?.[1];
      let group = block.groups.get(child.activityCode);
      if (!group) {
        group = { ...span, name: number ? `${name}, Group ${number}` : child.name, rooms: new Set(), competitors: 0 };
        block.groups.set(child.activityCode, group);
      }
      extend(group, span, room);
      const count = assigned.get(child.id) ?? 0;
      group.competitors += count;
      block.competitors += count;
    }
  }

  // Rounds with several groups get a row per group; anything else is a single row.
  const slots = blocks.flatMap((block) =>
    (block.groups.size > 1 ? [...block.groups.values()] : [block]).map((slot) => ({ block, slot }))
  );
  const runsInParallel = (slot: Slot) =>
    slots.some((other) => other.slot !== slot && !other.block.isOther && overlaps(other.slot, slot) && !sameRooms(other.slot, slot));

  const countFor = ({ block, slot }: (typeof slots)[number]) => {
    if (block.code === "other-tutorial") return String(newcomers.get(block.date) ?? 0);
    return slot.competitors ? String(slot.competitors) : "";
  };
  const toRow = ({ block, slot }: (typeof slots)[number]): TimetableRow => ({
    start: clockTime(slot.start, block.timezone),
    end: clockTime(slot.end, block.timezone),
    name: slot.name,
    isOther: block.isOther,
    competitors: countFor({ block, slot }),
    rooms: !block.isOther && runsInParallel(slot) ? [...slot.rooms].join(", ") : "",
  });

  slots.sort(
    (a, b) =>
      a.block.date.localeCompare(b.block.date) ||
      a.slot.start - b.slot.start ||
      a.slot.end - b.slot.end ||
      a.slot.name.localeCompare(b.slot.name, "en", { numeric: true })
  );
  const days = [...Map.groupBy(slots, (s) => s.block.date)].map(([date, daySlots]) => ({ label: weekdayLabel(date), rows: daySlots.map(toRow) }));
  return { days, hasCompetitors: days.some((d) => d.rows.some((r) => r.competitors)), hasAssignments: assigned.size > 0 };
}

// --- View -------------------------------------------------------------------

const OPTIONS_KEY = "wca-event-check.timetable";
const options: { copies: number; checks: boolean; other: boolean; hidden: Record<string, string[]> } = {
  copies: 1, // how often the PDF repeats the days across the page
  checks: true, // whether the PDF has a column of boxes to tick by hand
  other: true,
  hidden: {}, // competition ID -> names of other activities left out
  ...loadJson(OPTIONS_KEY, {}),
};
const includeOther = $<HTMLInputElement>("tt-other");
const checks = $<HTMLInputElement>("tt-checks");
const copies = $<HTMLSelectElement>("tt-copies");
const picker = $<HTMLDetailsElement>("tt-other-picker");
const download = $<HTMLButtonElement>("tt-download");

let comp: Competition;
let timetable: Timetable;

export function initTimetable() {
  includeOther.checked = options.other;
  includeOther.onchange = () => {
    options.other = includeOther.checked;
    saveJson(OPTIONS_KEY, options);
    renderTimetable(comp);
  };
  checks.checked = options.checks;
  checks.onchange = () => {
    options.checks = checks.checked;
    saveJson(OPTIONS_KEY, options);
  };
  copies.onchange = () => {
    options.copies = Number(copies.value);
    saveJson(OPTIONS_KEY, options);
  };
  download.onclick = downloadPdf;
}

export function renderTimetable(competition: Competition) {
  comp = competition;
  renderPicker();
  renderPreview();
}

const hiddenNames = () => options.hidden[comp.wcif.id] ?? [];
const keepOther = (name: string) => options.other && !hiddenNames().includes(name);

// One checkbox per distinct activity name, in schedule order.
function renderPicker() {
  const others = comp.activities.filter((a) => a.eventId === "other").sort((a, b) => a.start - b.start);
  const names = [...new Set(others.map((a) => a.source.name))];
  picker.hidden = !options.other || names.length === 0;

  const count = $("tt-other-count");
  const updateCount = () => {
    count.textContent = `${names.filter((name) => !hiddenNames().includes(name)).length} of ${names.length}`;
  };
  $("tt-other-list").replaceChildren(
    ...names.map((name) => {
      const box = h("input", { type: "checkbox", checked: !hiddenNames().includes(name) });
      box.onchange = () => {
        const rest = hiddenNames().filter((n) => n !== name);
        options.hidden[comp.wcif.id] = box.checked ? rest : [...rest, name];
        saveJson(OPTIONS_KEY, options);
        updateCount();
        renderPreview();
      };
      return h("label", { className: "check" }, box, name);
    })
  );
  updateCount();
}

// Up to four columns: one day fits up to four times, two days twice, more days only once.
const maxCopies = ({ days }: Timetable) => Math.max(1, Math.floor(4 / Math.max(1, days.length)));
const copiesFor = (tt: Timetable) => Math.min(options.copies, maxCopies(tt));

function renderCopies() {
  const max = maxCopies(timetable);
  const shortDays = timetable.days.map((d) => d.label.slice(0, 3));
  $("tt-copies-field").hidden = max === 1 || timetable.days.length === 0;
  copies.replaceChildren(
    ...Array.from({ length: max }, (_, i) => {
      const n = i + 1;
      const text = shortDays.length > 1 ? Array(n).fill(shortDays).flat().join(" / ") : plural(n, "column");
      return h("option", { value: String(n) }, text);
    })
  );
  copies.value = String(copiesFor(timetable));
}

function renderPreview() {
  timetable = buildTimetable(comp, keepOther, shortEventName);
  renderCopies();
  const { days, hasCompetitors, hasAssignments } = timetable;
  const hasSchedule = comp.activities.length > 0;

  download.disabled = days.length === 0;
  $("tt-note").textContent = hasSchedule && !hasAssignments ? "No group assignments yet." : "";
  if (!hasSchedule) {
    $("tt-preview").replaceChildren(h("p", { className: "muted" }, "No schedule yet."));
    return;
  }

  const num = (tag: "th" | "td", text: string) => h(tag, { className: "num" }, text);
  $("tt-preview").replaceChildren(
    ...days.map((day) =>
      h(
        "section",
        { className: "tt-day" },
        h("h3", {}, day.label),
        h(
          "table",
          { className: "timetable" },
          h("thead", { className: "visually-hidden" }, h("tr", {}, h("th", {}, "Start"), h("th", {}, "End"), h("th", {}, "Event"), hasCompetitors && num("th", "Competitors"))),
          h(
            "tbody",
            {},
            ...day.rows.map((row) =>
              h(
                "tr",
                { className: row.isOther ? "other" : "" },
                h("td", { className: "start" }, row.start),
                h("td", { className: "end" }, row.end),
                h("td", {}, row.name, row.rooms !== "" && h("span", { className: "room" }, row.rooms)),
                hasCompetitors && num("td", row.competitors)
              )
            )
          )
        )
      )
    )
  );
}

async function downloadPdf() {
  const label = download.textContent;
  download.disabled = true;
  download.textContent = "Preparing PDF…";
  $("tt-error").textContent = "";
  try {
    // jsPDF is about 400 KB, so it is only fetched when a PDF is first downloaded.
    const { buildPdf } = await import("./pdf");
    buildPdf(buildTimetable(comp, keepOther), copiesFor(timetable), options.checks).save(`${comp.wcif.id}-timetable-a4.pdf`);
  } catch (err) {
    console.error(err);
    $("tt-error").textContent = "Couldn't create the PDF. Check your connection, reload the page and try again.";
  } finally {
    download.disabled = false;
    download.textContent = label;
  }
}
