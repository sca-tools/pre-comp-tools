// Assignments: who scrambles, runs and judges in every group, as a preview and an A4 PDF.

import type { Competition } from "./competition";
import { weekdayLabel, type ScheduledActivity } from "./schedule";
import { $, clockTime, h, loadJson, plural, saveJson, savePdf } from "./util";
import { activityName, eventName, shortEventName, type WcifPerson } from "./wca";

// --- Model ------------------------------------------------------------------

const ROLES = [
  { code: "staff-scrambler", label: "Scramblers" },
  { code: "staff-runner", label: "Runners" },
  { code: "staff-judge", label: "Judges" },
];

export interface AssignmentGroup {
  name: string; // "Group 1", or "" when the round itself has the assignments
  time: string;
  room: string; // "" unless the round's groups are in different rooms
  competitors: number;
  perEvent: string[]; // "Square-1: 9", if the round combines several events
  staff: string[][]; // names per role, in the order of `roles`
}

// A round, or several of different events whose groups run together with the same staff.
export interface AssignmentRound {
  name: string;
  time: string;
  room: string; // "" if all rounds are in the same room, or its groups name theirs
  groups: AssignmentGroup[];
}

export interface Assignments {
  roles: string[]; // only those the competition assigns at all
  days: { label: string; rounds: AssignmentRound[] }[];
}

// One group on the schedule. `parts` has more than one entry when groups of different events run together.
interface Slot {
  name: string;
  start: number;
  end: number;
  room: string;
  parts: { round: ScheduledActivity; people: Map<string, WcifPerson[]> }[];
}

// Without the local spelling in "Name (名字)".
const latinName = ({ name }: WcifPerson) => name.replace(/\s*\(.*\)$/, "");

// Everyone with an assignment in any part of the slot, once.
const peopleIn = ({ parts }: Slot, code: string) => [...new Set(parts.flatMap(({ people }) => people.get(code) ?? []))];

// Groups with assignments, in schedule order. Those with the same number, room and times are one, whatever their event.
function assignedSlots({ wcif, activities }: Competition): Slot[] {
  const assigned = new Map<number, Map<string, WcifPerson[]>>(); // activity id -> assignment code -> people
  for (const person of wcif.persons)
    for (const { activityId, assignmentCode } of person.assignments ?? []) {
      const codes = assigned.get(activityId) ?? new Map<string, WcifPerson[]>();
      assigned.set(activityId, codes.set(assignmentCode, [...(codes.get(assignmentCode) ?? []), person]));
    }

  const slots = new Map<string, Slot>();
  // By event, so that combined ones are listed in the usual order.
  for (const round of wcif.events.flatMap(({ id }) => activities.filter((a) => a.eventId === id)))
    for (const source of [round.source, ...round.source.childActivities]) {
      const people = assigned.get(source.id);
      if (!people) continue;
      const number = source.activityCode.match(/-g(\d+)/)?.[1];
      const name = source === round.source ? "" : number ? `Group ${number}` : source.name;
      const start = Date.parse(source.startTime);
      const end = Date.parse(source.endTime);
      const key = [name, start, end, round.room].join("|");
      const slot = slots.get(key) ?? { name, start, end, room: round.room, parts: [] };
      slot.parts.push({ round, people });
      slots.set(key, slot);
    }
  return [...slots.values()].sort((a, b) => a.start - b.start || a.name.localeCompare(b.name, "en", { numeric: true }));
}

// Slots by round, across rooms. Rounds with a slot in common stay together.
function slotsByRound(slots: Slot[]): Slot[][] {
  const codesOf = (some: Slot[]) => some.flatMap(({ parts }) => parts.map(({ round }) => round.source.activityCode));
  let rounds: Slot[][] = [];
  for (const slot of slots) {
    const codes = codesOf([slot]);
    const { related = [], other = [] } = Object.groupBy(rounds, (own) => (codesOf(own).some((code) => codes.includes(code)) ? "related" : "other"));
    rounds = [...other, [...related.flat(), slot]];
  }
  return rounds.map((own) => own.sort((a, b) => slots.indexOf(a) - slots.indexOf(b))).sort(([a], [b]) => slots.indexOf(a) - slots.indexOf(b));
}

// `nameEvent` gives the event names: short on the page, full in the PDF.
export function buildAssignments(comp: Competition, nameEvent = eventName): Assignments {
  const slots = assignedSlots(comp);
  const roles = ROLES.filter(({ code }) => slots.some((slot) => peopleIn(slot, code).length > 0));
  const roomsOf = (some: Slot[]) => new Set(some.map(({ room }) => room)).size;
  const severalRooms = roomsOf(slots) > 1;

  // "Megaminx + Square-1, Final", or "Megaminx, Round 1 + Square-1, Final".
  const nameOf = (rounds: ScheduledActivity[]) => {
    const total = (id: string) => comp.wcif.events.find((e) => e.id === id)?.rounds.length ?? 0;
    const names = rounds.map((round) => ({ event: nameEvent(round.eventId), full: activityName(round, total(round.eventId), nameEvent) }));
    const suffixes = new Set(names.map(({ event, full }) => full.slice(event.length)));
    return suffixes.size === 1 ? names.map(({ event }) => event).join(" + ") + [...suffixes][0] : names.map(({ full }) => full).join(" + ");
  };

  const toRound = (own: Slot[]): AssignmentRound => {
    const parts = own.flatMap((slot) => slot.parts);
    const rounds = [...new Map(parts.map(({ round }) => [round.source.activityCode, round])).values()];
    const { timezone } = rounds[0];
    const span = (start: number, end: number) => `${clockTime(start, timezone)}–${clockTime(end, timezone)}`;
    const isSplit = roomsOf(own) > 1;
    return {
      name: nameOf(rounds),
      time: span(Math.min(...parts.map(({ round }) => round.start)), Math.max(...parts.map(({ round }) => round.end))),
      room: severalRooms && !isSplit ? own[0].room : "",
      groups: own.map((slot) => ({
        name: slot.name,
        time: span(slot.start, slot.end),
        room: isSplit ? slot.room : "",
        competitors: peopleIn(slot, "competitor").length,
        perEvent:
          rounds.length > 1
            ? slot.parts.flatMap(({ round, people }) => (people.has("competitor") ? [`${nameEvent(round.eventId)}: ${people.get("competitor")!.length}`] : []))
            : [],
        staff: roles.map(({ code }) => peopleIn(slot, code).map(latinName).sort((a, b) => a.localeCompare(b, "en"))),
      })),
    };
  };

  const days = [...Map.groupBy(slots, ({ parts }) => parts[0].round.date)].sort(([a], [b]) => a.localeCompare(b));
  return {
    roles: roles.map(({ label }) => label),
    days: days.map(([date, daySlots]) => ({ label: weekdayLabel(date), rounds: slotsByRound(daySlots).map(toRound) })),
  };
}

// --- View -------------------------------------------------------------------

export type Orientation = "landscape" | "portrait";

const OPTIONS_KEY = "wca-event-check.assignments";
const options: { orientation: Orientation } = { orientation: "landscape", ...loadJson(OPTIONS_KEY, {}) };
const download = $<HTMLButtonElement>("as-download");
const orientation = $<HTMLSelectElement>("as-orientation");
let comp: Competition;

export function initAssignments() {
  orientation.value = options.orientation;
  orientation.onchange = () => {
    options.orientation = orientation.value as Orientation;
    saveJson(OPTIONS_KEY, options);
  };
  download.onclick = () =>
    savePdf(download, $("as-error"), `${comp.wcif.id}-assignments-a4-${options.orientation}.pdf`, async () => {
      const { buildAssignmentsPdf } = await import("./assignments-pdf");
      return buildAssignmentsPdf(buildAssignments(comp), comp.wcif.name, options.orientation);
    });
}

export function renderAssignments(competition: Competition) {
  comp = competition;
  const { roles, days } = buildAssignments(comp, shortEventName);
  const found = roles.length > 0;
  $("as-toolbar").hidden = !found;
  $("as-error").textContent = "";
  if (!found) {
    $("as-preview").replaceChildren(h("p", { className: "muted" }, "No staff assignments yet."));
    return;
  }

  const staffCell = (names: string[], role: string) =>
    h(
      "td",
      { className: names.length ? "staff" : "staff none" },
      h("span", { className: "role", ariaHidden: "true" }, role),
      h("span", { className: "count" }, String(names.length)),
      h("ul", {}, ...names.map((name) => h("li", {}, name)))
    );
  const groupRow = ({ name, time, room, competitors, perEvent, staff }: AssignmentGroup) =>
    h(
      "tr",
      {},
      h(
        "td",
        { className: "group" },
        name !== "" && h("strong", {}, name),
        h("span", {}, time),
        room !== "" && h("span", {}, room),
        h("span", {}, plural(competitors, "competitor")),
        ...perEvent.map((line) => h("span", {}, line))
      ),
      ...staff.map((names, i) => staffCell(names, roles[i]))
    );

  $("as-preview").replaceChildren(
    ...days.map(({ label, rounds }) =>
      h(
        "section",
        {},
        h("h3", {}, label),
        h(
          "table",
          { className: "assignments" },
          h("thead", {}, h("tr", {}, h("th", {}, h("span", { className: "visually-hidden" }, "Group")), ...roles.map((role) => h("th", {}, role)))),
          ...rounds.map((round) =>
            h(
              "tbody",
              {},
              h("tr", { className: "round" }, h("th", { colSpan: roles.length + 1, scope: "rowgroup" }, round.name, " ", h("span", {}, round.time), round.room !== "" && h("span", {}, round.room))),
              ...round.groups.map(groupRow)
            )
          )
        )
      )
    )
  );
}
