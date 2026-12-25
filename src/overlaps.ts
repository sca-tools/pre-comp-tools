// Overlap check: sets of events that run at the same time, and who is registered for 2+ of them.

import type { Competition, CompetitionEvent, Competitor } from "./competition";
import { personTable } from "./people";
import { renderSplit, type SplitItem, type SplitState } from "./split";
import { concurrentSets, sameEvents, type ConcurrentSet } from "./schedule";
import { $, h, loadJson, plural, saveJson } from "./util";
import { eventName, shortEventName } from "./wca";

interface OverlapSet {
  name: string;
  events: string[];
}

const STORAGE_KEY = "wca-event-check.sets";
const setsByCompetition = loadJson<Record<string, OverlapSet[]>>(STORAGE_KEY, {});

// The competition on screen and the view state that belongs to it.
let comp: Competition;
let sets: OverlapSet[];
let suggestions: ConcurrentSet[];
let removed: { set: OverlapSet; index: number } | undefined;
const editing = new Set<OverlapSet>();
const view: SplitState = {}; // the open set

const save = () => saveJson(STORAGE_KEY, setsByCompetition);
const displayName = (set: OverlapSet) => set.name || "Unnamed set";
const eventNames = (ids: string[], separator: string) => ids.map(eventName).join(separator);
const shortNames = (ids: string[]) => ids.map(shortEventName).join(" + ");
// A set's events in competition order, without any the competition has since dropped.
const heldEvents = (set: OverlapSet) => comp.events.map((e) => e.id).filter((id) => set.events.includes(id));

export function initOverlaps() {
  $("add-set").onclick = () => addSet(unusedName(), []);
}

export function renderOverlaps(competition: Competition) {
  if (competition.wcif.id !== comp?.wcif.id) {
    removed = undefined;
    editing.clear();
    view.open = undefined;
  }
  comp = competition;
  suggestions = concurrentSets(comp.events.map((e) => e.id), comp.activities);

  // First visit to this competition: start from what the schedule runs in parallel.
  const { id } = comp.wcif;
  if (!(id in setsByCompetition)) {
    setsByCompetition[id] = suggestions.map(({ label, events }) => ({ name: label, events }));
    if (suggestions.length === 0) setsByCompetition[id].push({ name: "Set 1", events: [] });
    save();
  }
  sets = setsByCompetition[id];
  renderSets();
}

// --- Changing sets ------------------------------------------------------------

function unusedName() {
  let n = sets.length + 1;
  while (sets.some((s) => s.name === `Set ${n}`)) n++;
  return `Set ${n}`;
}

function addSet(name: string, events: string[]) {
  const set = { name, events };
  sets.push(set);
  removed = undefined;
  view.open = set;
  setsChanged();
  $("sets").querySelector("li:last-child")?.scrollIntoView({ block: "nearest" });
}

function removeSet(index: number) {
  const [set] = sets.splice(index, 1);
  removed = { set, index };
  setsChanged();
  $("undo").querySelector("button")?.focus();
}

function restoreSet({ set, index }: { set: OverlapSet; index: number }) {
  sets.splice(index, 0, set);
  removed = undefined;
  view.open = set;
  setsChanged();
  $("sets").querySelectorAll<HTMLElement>(".pick")[index]?.focus();
}

function setsChanged() {
  save();
  renderSets();
}

function renderUndo() {
  const last = removed;
  if (!last) return $("undo").replaceChildren();
  $("undo").replaceChildren(
    h("span", {}, `Removed ${displayName(last.set)}`),
    h("button", { type: "button", className: "link", onclick: () => restoreSet(last) }, "Undo")
  );
}

// Sets the schedule suggests that aren't in the list (any more).
function renderSuggestions() {
  const missing = suggestions.filter(({ events }) => !sets.some((set) => sameEvents(set.events, events)));
  const note = comp.activities.length === 0 ? "No schedule yet." : suggestions.length === 0 ? "Nothing runs in parallel." : "";
  $("suggestions").replaceChildren(
    ...(note ? [h("p", { className: "muted" }, note)] : []),
    ...missing.map(({ label, events }) =>
      h(
        "div",
        { className: "suggestion" },
        h("span", {}, shortNames(events), h("small", {}, label)),
        h("button", { type: "button", ariaLabel: `Add ${shortNames(events)}, ${label}`, onclick: () => addSet(label, events) }, "Add")
      )
    )
  );
}

// --- Sets ---------------------------------------------------------------------

function renderSets() {
  const results = sets.map((set) => {
    const events = heldEvents(set);
    return { set, events, clashes: findClashes(events) };
  });
  renderSplit($("sets"), $("set-detail"), results.map(setItem), view);
  renderSuggestions();
  renderUndo();

  const checked = results.filter((r) => r.events.length >= 2);
  const affected = new Set(checked.flatMap((r) => r.clashes.map((c) => c.person))).size;
  const summary = $("results-summary");
  // A single set already shows its own count.
  summary.className = checked.length > 1 ? "" : "visually-hidden";
  summary.textContent = checked.length === 0 ? "" : `${plural(affected, "competitor")} affected in total`;
}

function setItem({ set, events, clashes }: { set: OverlapSet; events: string[]; clashes: Clash[] }): SplitItem {
  const isComplete = events.length >= 2;
  const isEditing = editing.has(set) || !isComplete;
  const name = h("small", {}, displayName(set));
  return {
    key: set,
    head: [h("strong", {}, shortNames(events) || "No events"), name, ...(isComplete ? [h("span", { className: "num" }, String(clashes.length))] : [])],
    tools: [
      h(
        "div",
        { className: "set-tools" },
        isComplete && h("button", { type: "button", className: "link edit", ariaExpanded: String(isEditing), onclick: () => toggleEditor(set) }, isEditing ? "Done" : "Edit"),
        clashes.length > 0 && copyButton(() => clashText(displayName(set), events, clashes)),
        h("button", { type: "button", className: "link", onclick: () => removeSet(sets.indexOf(set)) }, "Remove")
      ),
      ...(isEditing ? setEditor(set, name) : []),
      ...(includesLaterRounds(events) ? [h("p", { className: "muted" }, "Includes later rounds, but counts everyone registered.")] : []),
    ],
    detail:
      !isComplete ? h("p", { className: "muted" }, "Pick at least two events.")
      : clashes.length === 0 ? h("p", { className: "muted" }, "No clashes")
      : personTable(clashes, events.length === 2),
  };
}

const includesLaterRounds = (events: string[]) => suggestions.some((s) => s.laterRounds && sameEvents(s.events, events));

function toggleEditor(set: OverlapSet) {
  if (!editing.delete(set)) editing.add(set);
  renderSets();
  $("sets").querySelector<HTMLElement>(".pick-body:not([hidden]) .edit")?.focus();
}

function setEditor(set: OverlapSet, shownName: HTMLElement) {
  const nameInput = h("input", { type: "text", value: set.name, ariaLabel: "Set name" });
  nameInput.oninput = () => {
    set.name = nameInput.value;
    shownName.textContent = displayName(set);
    save();
  };
  return [nameInput, h("div", { className: "chips" }, ...comp.events.map((event) => eventChip(set, event)))];
}

function eventChip(set: OverlapSet, { id, days }: CompetitionEvent) {
  const on = set.events.includes(id);
  const chip = h("button", { type: "button", className: "chip", value: id, ariaPressed: String(on) }, shortEventName(id), days !== "" && h("small", {}, days));
  chip.onclick = () => {
    set.events = on ? set.events.filter((e) => e !== id) : [...set.events, id];
    editing.add(set);
    setsChanged();
    // The chips were drawn anew: keep keyboard focus on this one.
    $("sets").querySelector<HTMLElement>(`.chip[value="${id}"]`)?.focus();
  };
  return chip;
}

// --- Clashes ------------------------------------------------------------------

interface Clash {
  person: Competitor;
  eventIds: string[];
  events: string[]; // as shown
}

// Competitors registered for 2+ of the events, most clashing events first.
const findClashes = (events: string[]): Clash[] =>
  comp.competitors
    .map((person) => {
      const eventIds = events.filter((id) => person.eventIds.includes(id));
      return { person, eventIds, events: [eventIds.map(shortEventName).join(", ")] };
    })
    .filter((c) => c.eventIds.length > 1)
    .sort((a, b) => b.eventIds.length - a.eventIds.length || a.person.name.localeCompare(b.person.name));

const clashText = (name: string, events: string[], clashes: Clash[]) =>
  [
    `${name} (${eventNames(events, ", ")}): ${plural(clashes.length, "competitor")}`,
    ...clashes.map(({ person, eventIds }) => `  ${person.name} (${person.wcaId || "newcomer"}): ${eventNames(eventIds, " + ")}`),
  ].join("\n");

function copyButton(text: () => string) {
  const button = h("button", { type: "button", className: "link copy" }, "Copy");
  button.onclick = async () => {
    try {
      await navigator.clipboard.writeText(text());
      button.textContent = "Copied";
    } catch {
      button.textContent = "Couldn't copy";
    }
    setTimeout(() => (button.textContent = "Copy"), 2000);
  };
  return button;
}
