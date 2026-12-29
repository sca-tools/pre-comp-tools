// Loads competitions, shows the overview and hands the selected competition to each tool.

import { initAssignments, renderAssignments, showAssignments } from "./assignments";
import { renderAttendance } from "./attendance";
import { buildCompetition, type Competition } from "./competition";
import { renderLive, showLive } from "./live";
import { initOverlaps, renderOverlaps } from "./overlaps";
import { closePicker, initPicker, markCompetition, setCompetitions, showError, showLoading, showStatus } from "./picker";
import { initTabs } from "./tabs";
import { initTimetable, renderTimetable } from "./timetable";
import { $, clockTime, h, loadJson, plural, saveJson } from "./util";
import { compMeta, shortEventName, friendlyError, loadCompetitionInfo, loadCompetitions, loadWcif, type CompetitionInfo, type Wcif } from "./wca";

const LAST_COMP_KEY = "wca-event-check.last-competition";
const SECTIONS = [$("comp-facts"), $("tools")];

let current: Competition | undefined;
let loading = false;
let listLoading = false;
let listError = "";

// Fetches the competition list for the picker: at startup without a selection, otherwise on first search.
async function loadList() {
  if (listLoading) return;
  listLoading = true;
  if (!loading) showIdle();
  try {
    const competitions = await loadCompetitions();
    listError = "";
    setCompetitions(competitions);
  } catch (err) {
    listError = `Couldn't load the competition list. ${friendlyError(err)}`;
  }
  listLoading = false;
  if (listError && !loading) showIdle();
}

// Status line once no competition is loading: keeps a pending or failed competition list visible.
function showIdle() {
  if (listLoading) showLoading("Loading competitions…");
  else if (listError) showError(listError, loadList);
  else showStatus("");
}

function setLoading(info?: CompetitionInfo) {
  loading = info !== undefined;
  markCompetition(current?.info.id, info?.id);
  // Dim whatever the previous competition showed so it isn't mistaken for the new one.
  for (const section of SECTIONS) section.classList.toggle("stale", loading);
}

// Keeps the selection across refreshes: in the URL, and in storage for visits without ?comp=.
function rememberCompetition(id: string) {
  history.replaceState(null, "", `?comp=${encodeURIComponent(id)}${location.hash}`);
  saveJson(LAST_COMP_KEY, id);
}

async function openCompetition(info: CompetitionInfo, focus = true) {
  if (loading) return;
  const previous = current;
  const refreshing = previous?.info.id === info.id;
  setLoading(info);
  // Before loading, so a refresh in the meantime keeps the new selection.
  rememberCompetition(info.id);
  showLoading(`Loading registrations for ${info.name}…`);
  if (refreshing) $("fetched").replaceChildren("Refreshing…");

  let wcif: Wcif;
  try {
    wcif = await loadWcif(info.id);
  } catch (err) {
    setLoading();
    if (previous) rememberCompetition(previous.info.id);
    const shown = refreshing ? `data from ${clockTime(previous.fetchedAt)}` : previous?.wcif.name;
    const still = shown ? ` Still showing ${shown}.` : "";
    showError(`Couldn't load registrations for ${info.name}. ${friendlyError(err)}${still}`, () => openCompetition(info, focus));
    if (refreshing) renderFetched(previous, "Refresh failed · ");
    return;
  }

  current = buildCompetition(info, wcif);
  setLoading();
  closePicker();
  showIdle();
  renderCompetition(current);
  if (focus && !refreshing) $("comp-name").focus();
}

function renderCompetition(comp: Competition) {
  $("comp-name").textContent = comp.wcif.name;
  $("comp-meta").textContent = compMeta(comp.info);
  $("comp-count").textContent = plural(comp.competitors.length, "competitor");
  document.body.classList.remove("no-comp");
  renderFetched(comp);
  $("event-list").replaceChildren(
    ...comp.events.map(({ id, count, days }) =>
      h(
        "li",
        {},
        h("span", {}, shortEventName(id)),
        h("span", { className: "day" }, days),
        h("span", { className: "count" }, String(count))
      )
    )
  );
  for (const section of SECTIONS) section.hidden = false;
  renderOverlaps(comp);
  renderAttendance(comp);
  renderTimetable(comp);
  renderAssignments(comp);
  renderLive(comp);
}

function renderFetched({ info, fetchedAt }: Competition, note = "") {
  $("fetched").replaceChildren(
    `${note}Fetched ${clockTime(fetchedAt)} `,
    h("button", { type: "button", className: "link inline", onclick: () => openCompetition(info, false) }, "Refresh")
  );
}

// Opens the remembered competition by itself; the full list is only needed to pick another one.
async function start() {
  const id = new URLSearchParams(location.search).get("comp") ?? loadJson(LAST_COMP_KEY, "");
  if (!id) return loadList();
  showLoading(`Opening ${id}…`);
  let info: CompetitionInfo;
  try {
    info = await loadCompetitionInfo(id);
  } catch (err) {
    if (!current && !loading) showError(`Couldn't open competition ${id}. ${friendlyError(err)}`, start);
    return;
  }
  // Another competition may have been picked in the meantime.
  if (!current && !loading) openCompetition(info, false);
}

initPicker(openCompetition, loadList);
initOverlaps();
initTimetable();
initAssignments(); // before the tabs: takes the team's code out of the address
initTabs((name) => {
  showLive(name === "live");
  showAssignments(name === "assignments");
});
start();
