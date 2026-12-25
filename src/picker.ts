// Competition search box, result list and the status line below it.

import { $, h, normalize } from "./util";
import { compMeta, type CompetitionInfo } from "./wca";

const LIST_LIMIT = 100;

const search = $<HTMLInputElement>("comp-search");
const list = $("comp-list");
const status = $("comp-status");

let competitions: CompetitionInfo[] | undefined; // until the list is first needed
let activeId: string | undefined;
let loadingId: string | undefined;
let onPick: (comp: CompetitionInfo) => void;

// --- Status line --------------------------------------------------------------

export const showStatus = (text: string) => status.replaceChildren(text);
export const showLoading = (text: string) => status.replaceChildren(h("span", { className: "spinner", ariaHidden: "true" }), text);
export const showError = (text: string, retry: () => void) =>
  status.replaceChildren(
    h("span", { className: "error" }, text),
    h("button", { type: "button", className: "retry", onclick: retry }, "Retry")
  );

// --- List ---------------------------------------------------------------------

const options = () => [...list.querySelectorAll<HTMLButtonElement>(".comp-option")];

function markOptions() {
  list.classList.toggle("busy", loadingId !== undefined);
  for (const option of options()) {
    option.classList.toggle("active", option.value === activeId);
    option.classList.toggle("loading", option.value === loadingId);
  }
}

function openList() {
  if (!competitions) return;
  const query = normalize(search.value.trim());
  const matches = competitions.filter((c) => [c.name, c.id, c.city, c.country_iso2].some((s) => s && normalize(s).includes(query)));
  const shown = matches.slice(0, LIST_LIMIT);
  const note =
    matches.length === 0 ? "No competitions match."
    : matches.length > shown.length ? `Showing ${shown.length} of ${matches.length}. Keep typing to narrow it down.`
    : "";
  list.replaceChildren(
    ...shown.map((c, i) =>
      h(
        "li",
        {},
        h(
          "button",
          { type: "button", className: "comp-option", value: c.id, tabIndex: i === 0 ? 0 : -1, onclick: () => onPick(c) },
          h("span", { className: "comp-title" }, c.name),
          h("span", { className: "when" }, compMeta(c))
        )
      )
    ),
    ...(note ? [h("li", { className: "note muted" }, note)] : [])
  );
  markOptions();
  list.hidden = false;
  if (!loadingId) showStatus(`${matches.length} of ${competitions.length} competitions`);
}

export function setCompetitions(all: CompetitionInfo[]) {
  competitions = all;
  // The list covers an open competition, so it must not appear after the search box was left.
  if (!activeId || document.activeElement === search) openList();
  else if (!loadingId) showStatus("");
}

export function markCompetition(active?: string, loading?: string) {
  activeId = active;
  loadingId = loading;
  markOptions();
}

export function closePicker() {
  search.value = "";
  list.hidden = true;
}

// Hides the list again, unless choosing a competition is all there is to do.
function dismiss() {
  if (!activeId || list.hidden) return;
  list.hidden = true;
  if (!loadingId) showStatus("");
}

// --- Keyboard -----------------------------------------------------------------

function onSearchKey(e: KeyboardEvent) {
  if (e.key === "Escape") dismiss();
  if (e.key !== "ArrowDown" && e.key !== "Enter") return;
  e.preventDefault();
  if (e.key === "Enter") return options()[0]?.click();
  if (list.hidden) openList();
  options()[0]?.focus();
}

function onListKey(e: KeyboardEvent) {
  const all = options();
  const i = all.findIndex((option) => option === document.activeElement);
  if (i < 0) return;
  if (e.key === "Escape") {
    search.focus();
    dismiss();
  } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    const target = e.key === "ArrowDown" ? (all[i + 1] ?? all[i]) : (all[i - 1] ?? search);
    target.focus();
  }
}

export function initPicker(pick: (comp: CompetitionInfo) => void, loadList: () => void) {
  onPick = pick;
  search.disabled = false;
  search.addEventListener("input", openList);
  search.addEventListener("focus", () => (competitions ? openList() : loadList()));
  search.addEventListener("keydown", onSearchKey);
  list.addEventListener("keydown", onListKey);
  const isOutside = (target: EventTarget | null) => target instanceof Node && target !== search && !list.contains(target);
  document.addEventListener("pointerdown", (e) => isOutside(e.target) && dismiss());
  document.addEventListener("focusin", (e) => isOutside(e.target) && dismiss());
}
