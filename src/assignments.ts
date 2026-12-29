// Assignments: who scrambles, runs and judges in every group, as a preview and an A4 PDF.

import { assignmentStats, statsCsv, type PersonStats } from "./assignment-stats";
import type { Competition } from "./competition";
import { loadMarks, type Marks } from "./marks";
import { weekdayLabel, type ScheduledActivity } from "./schedule";
import { initShare, renderShare, updateShare } from "./share";
import { suggestPeople } from "./suggest";
import { initTeam, watchTeam } from "./team";
import { $, clockTime, h, loadJson, normalize, plural, saveFile, saveJson, savePdf } from "./util";
import { activityName, eventName, shortEventName, type WcifPerson } from "./wca";

// --- Model ------------------------------------------------------------------

export interface Role {
  code: string;
  label: string;
  one: string;
  done: string;
}
const ROLES: Role[] = [
  { code: "staff-scrambler", label: "Scramblers", one: "scrambler", done: "Scrambled" },
  { code: "staff-runner", label: "Runners", one: "runner", done: "Ran" },
  { code: "staff-judge", label: "Judges", one: "judge", done: "Judged" },
];

export interface StaffMember {
  id: string; // registrant ID, or the name of a helper who isn't registered
  name: string;
  key: string; // identifies the assignment, also after groups were saved again: "333-r1-g2/staff-judge/17"
}

export interface AssignmentGroup {
  name: string; // "Group 1", or "" when the round itself has the assignments
  time: string;
  room: string; // "" unless the round's groups are in different rooms
  end: number;
  codes: string[]; // of its activities: several if groups of different events run together
  competitors: string[]; // "25 competitors", then "Square-1: 9" if the round combines several events; empty without assignments
  staff: StaffMember[][]; // people per role, in the order of `roles`
}

// A round, or several of different events whose groups run together with the same staff.
export interface AssignmentRound {
  name: string;
  time: string;
  room: string; // "" if all rounds are in the same room, or its groups name theirs
  groups: AssignmentGroup[];
}

export interface Assignments {
  roles: Role[]; // only those the competition assigns at all
  days: { label: string; rounds: AssignmentRound[] }[];
}

// One group on the schedule. `parts` has more than one entry when groups of different events run together.
interface Slot {
  name: string;
  start: number;
  end: number;
  room: string;
  parts: { round: ScheduledActivity; code: string; people: Map<string, WcifPerson[]> }[];
}

// Without the local spelling in "Name (名字)".
const latinName = ({ name }: WcifPerson) => name.replace(/\s*\(.*\)$/, "");

// Everyone with an assignment in any part of the slot, once.
const peopleIn = ({ parts }: Slot, code: string) => [...new Set(parts.flatMap(({ people }) => people.get(code) ?? []))];

// The people with a role in the slot, by name.
const staffIn = (slot: Slot, role: string): StaffMember[] =>
  peopleIn(slot, role)
    .map((person) => {
      const { code } = slot.parts.find(({ people }) => people.get(role)?.includes(person))!;
      const id = String(person.registrantId);
      return { id, name: latinName(person), key: `${code}/${role}/${id}` };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "en"));

// Groups in schedule order, optionally with those that have no assignments. Those with the same number, room and times are one, whatever their event.
function groupSlots({ wcif, activities }: Competition, withUnassigned: boolean): Slot[] {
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
      const isGroup = source !== round.source || source.childActivities.length === 0;
      const people = assigned.get(source.id) ?? (withUnassigned && isGroup ? new Map<string, WcifPerson[]>() : undefined);
      if (!people) continue;
      const number = source.activityCode.match(/-g(\d+)/)?.[1];
      const name = source === round.source ? "" : number ? `Group ${number}` : source.name;
      const start = Date.parse(source.startTime);
      const end = Date.parse(source.endTime);
      const key = [name, start, end, round.room].join("|");
      const slot = slots.get(key) ?? { name, start, end, room: round.room, parts: [] };
      slot.parts.push({ round, code: source.activityCode, people });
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
export function buildAssignments(comp: Competition, nameEvent = eventName, withUnassigned = false): Assignments {
  const slots = groupSlots(comp, withUnassigned);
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

  const competitorLines = (slot: Slot, perEvent: boolean) => {
    if (slot.parts.every(({ people }) => people.size === 0)) return [];
    const counts = slot.parts.map(({ round, people }) => ({ event: nameEvent(round.eventId), count: people.get("competitor")?.length ?? 0 }));
    const lines = perEvent ? counts.filter(({ count }) => count > 0).map(({ event, count }) => `${event}: ${count}`) : [];
    return [plural(peopleIn(slot, "competitor").length, "competitor"), ...lines];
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
        end: slot.end,
        codes: slot.parts.map(({ code }) => code),
        competitors: competitorLines(slot, rounds.length > 1),
        staff: roles.map(({ code }) => staffIn(slot, code)),
      })),
    };
  };

  const days = [...Map.groupBy(slots, ({ parts }) => parts[0].round.date)].sort(([a], [b]) => a.localeCompare(b));
  return {
    roles,
    days: days.map(([date, daySlots]) => ({ label: weekdayLabel(date), rounds: slotsByRound(daySlots).map(toRound) })),
  };
}

// --- View -------------------------------------------------------------------

export type Orientation = "landscape" | "portrait";

const OPTIONS_KEY = "wca-event-check.assignments";
const options: { orientation: Orientation } = { orientation: "landscape", ...loadJson(OPTIONS_KEY, {}) };
const download = $<HTMLButtonElement>("as-download");
const orientation = $<HTMLSelectElement>("as-orientation");
const statsToggle = $<HTMLButtonElement>("as-stats-toggle");
let comp: Competition | undefined;
let visible = false;
let marks: Marks;
let shown: Assignments;
let nameOfId: Map<string, string>;
let updateCells: (() => void)[] = []; // one for each role of each group
let sortBy = "Judged"; // column of the stats

export function initAssignments() {
  orientation.value = options.orientation;
  orientation.onchange = () => {
    options.orientation = orientation.value as Orientation;
    saveJson(OPTIONS_KEY, options);
  };
  download.onclick = () => {
    const opened = comp!;
    savePdf(download, $("as-error"), `${opened.wcif.id}-assignments-a4-${options.orientation}.pdf`, async () => {
      const { buildAssignmentsPdf } = await import("./assignments-pdf");
      return buildAssignmentsPdf(buildAssignments(opened), opened.wcif.name, options.orientation);
    });
  };
  statsToggle.onclick = () => showStats(statsToggle.ariaPressed !== "true");
  initShare();
  initTeam(teamChanged);
}

export function showAssignments(isVisible: boolean) {
  visible = isVisible;
  watchTeam(comp?.wcif.id, visible);
}

// Others' taps arrived, or the connection to them changed.
function teamChanged(compId: string, marksChanged: boolean) {
  if (compId !== comp?.wcif.id) return;
  marks = loadMarks(compId);
  updateShare();
  if (!marksChanged) return;
  for (const update of updateCells) update();
  if (!$("as-stats").hidden) renderStats();
}

export function renderAssignments(competition: Competition) {
  if (competition.wcif.id !== comp?.wcif.id) statsToggle.ariaPressed = "false";
  comp = competition;
  marks = loadMarks(comp.wcif.id);
  shown = buildAssignments(comp, shortEventName, true);
  nameOfId = new Map(comp.wcif.persons.map((person) => [String(person.registrantId), latinName(person)]));
  const found = shown.roles.length > 0;
  $("as-toolbar").hidden = !found;
  $("as-error").textContent = "";
  if (found) renderGroups();
  else $("as-preview").replaceChildren(h("p", { className: "muted" }, "No staff assignments yet."));
  showStats(found && statsToggle.ariaPressed === "true");
  renderShare(comp.wcif.id);
  watchTeam(comp.wcif.id, visible);
}

function showStats(show: boolean) {
  statsToggle.ariaPressed = String(show);
  $("as-preview").hidden = show;
  $("as-stats").hidden = !show;
  if (show) renderStats();
}

// --- Groups ---

// People marked in a role they aren't assigned to have a "+" before their ID.
const extraKey = (code: string, role: string, id: string) => `${code}/${role}/+${id}`;
const extrasOf = ({ codes }: AssignmentGroup, role: string): StaffMember[] =>
  codes.flatMap((code) => {
    const prefix = extraKey(code, role, "");
    return marks.startingWith(prefix).map((key) => {
      const id = key.slice(prefix.length);
      return { id, name: nameOfId.get(id) ?? id, key };
    });
  });

// The people in one role: a tap on a name marks that they are doing it, another takes it back. The field adds somebody else.
function staffCell(group: AssignmentGroup, staff: StaffMember[], role: Role) {
  const count = h("span", { className: "count" });
  const toggle = (key: string) => {
    marks.toggle(key);
    update();
  };
  const buttons = staff.map(({ name, key }) => ({ key, button: h("button", { type: "button", className: "mark", onclick: () => toggle(key) }, name) }));

  const input = h("input", { type: "text", placeholder: "Add", ariaLabel: `Add a ${role.one} without assignment`, autocomplete: "off", enterKeyHint: "done", maxLength: 80 });
  const add = (id: string) => {
    input.value = "";
    const known = [...staff, ...extrasOf(group, role.code)].find((person) => normalize(person.id) === normalize(id));
    const key = known?.key ?? extraKey(group.codes[0], role.code, id);
    if (!marks.has(key)) toggle(key);
  };
  // Anyone who isn't marked in this role yet.
  const candidates = () => {
    const marked = new Set([...staff.filter(({ key }) => marks.has(key)), ...extrasOf(group, role.code)].map(({ id }) => id));
    return [...nameOfId].filter(([id]) => !marked.has(id)).map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, "en"));
  };
  suggestPeople(input, candidates, ({ id }) => add(id));
  const addTyped = () => {
    const typed = input.value.trim().replace(/\s+/g, " ");
    if (typed) add([...nameOfId].find(([, name]) => normalize(name) === normalize(typed))?.[0] ?? typed);
  };
  const form = h("form", { className: "add", onsubmit: (e) => (e.preventDefault(), addTyped()) }, input, h("button", { type: "submit" }, "Add"));
  const list = h("ul");

  const update = () => {
    const extras = extrasOf(group, role.code);
    const present = staff.filter(({ key }) => marks.has(key)).length;
    count.textContent = `${present ? `${present}/` : ""}${staff.length}${extras.length ? ` +${extras.length}` : ""}`;
    for (const { key, button } of buttons) button.ariaPressed = String(marks.has(key));
    for (const item of list.querySelectorAll(".extra")) item.remove();
    list.lastElementChild!.before(
      ...extras.map(({ name, key }) =>
        h("li", { className: "extra" }, h("button", { type: "button", className: "mark", ariaPressed: "true", ariaLabel: `${name}, without assignment`, onclick: () => toggle(key) }, name))
      )
    );
  };
  updateCells.push(update);
  list.append(...buttons.map(({ button }) => h("li", {}, button)), h("li", {}, form));
  update();
  return h("td", { className: "staff" }, h("span", { className: "role", ariaHidden: "true" }, role.label), count, list);
}

function renderGroups() {
  updateCells = [];
  const { roles, days } = shown;
  const groupRow = (group: AssignmentGroup) =>
    h(
      "tr",
      {},
      h(
        "td",
        { className: "group" },
        group.name !== "" && h("strong", {}, group.name),
        ...[group.time, group.room, ...group.competitors].filter(Boolean).map((line) => h("span", {}, line))
      ),
      ...group.staff.map((staff, i) => staffCell(group, staff, roles[i]))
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
          h("thead", {}, h("tr", {}, h("th", {}, h("span", { className: "visually-hidden" }, "Group")), ...roles.map((role) => h("th", {}, role.label)))),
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

// --- Stats ---

function renderStats() {
  const stats = assignmentStats(shown, marks, extrasOf);
  const { assigned, unassigned, missed } = stats;
  // Judges first: most people do that.
  const roleColumns = shown.roles.map(({ done }, i) => ({ label: done, value: ({ roles }: PersonStats) => roles[i] })).reverse();
  const columns = [...roleColumns, { label: "Total", value: ({ total }: PersonStats) => total }];

  const statsTable = (people: PersonStats[]) => {
    if (people.length === 0) return h("p", { className: "muted" }, "Nobody marked yet.");
    const sorted = columns.find(({ label }) => label === sortBy) ?? columns.find(({ label }) => label === "Total")!;
    const total = columns.find(({ label }) => label === "Total")!;
    const rows = people.sort((a, b) => sorted.value(b) - sorted.value(a) || total.value(b) - total.value(a) || a.name.localeCompare(b.name, "en"));
    const header = ({ label }: { label: string }) => {
      const isSorted = label === sorted.label;
      const onclick = () => {
        sortBy = label;
        renderStats();
      };
      return h("th", { className: "num", ariaSort: isSorted ? "descending" : "none" }, h("button", { type: "button", className: "link", onclick }, ...(label === "Scrambled" ? ["Scr", h("span", { className: "wide" }, "ambled")] : [label])));
    };
    return h(
      "table",
      { className: "stats" },
      h("thead", {}, h("tr", {}, h("th", {}, h("span", { className: "visually-hidden" }, "Name")), ...columns.map(header))),
      h("tbody", {}, ...rows.map((person) => h("tr", {}, h("td", {}, person.name), ...columns.map((column) => h("td", { className: column === sorted ? "num sorted" : "num" }, String(column.value(person) || "–"))))))
    );
  };
  const missedTable = () => {
    if (missed.length === 0) return h("p", { className: "muted" }, "Nobody so far.");
    const rows = missed.sort((a, b) => b.missed.length - a.missed.length || a.name.localeCompare(b.name, "en"));
    return h(
      "table",
      { className: "stats" },
      h("thead", { className: "visually-hidden" }, h("tr", {}, h("th", {}, "Name and assignments"), h("th", {}, "Missed"))),
      h(
        "tbody",
        {},
        ...rows.map(({ name, missed }) =>
          h("tr", {}, h("td", {}, name, ...missed.map((assignment) => h("small", {}, assignment))), h("td", { className: "num sorted" }, String(missed.length)))
        )
      )
    );
  };
  $("as-stats").replaceChildren(
    h("section", {}, h("h3", {}, "Not completed"), missedTable()),
    h(
      "div",
      {},
      h("section", {}, h("h3", {}, "With assignment"), statsTable(assigned)),
      h("section", {}, h("h3", {}, "Without assignment"), statsTable(unassigned)),
      h("button", { type: "button", onclick: () => saveFile(`${comp!.wcif.id}-assignments.csv`, "text/csv", `\ufeff${statsCsv(shown, stats)}`) }, "Download CSV")
    )
  );
}
