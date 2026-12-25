// Live tab: statistics from the results of a competition that has started.

import type { Competition } from "./competition";
import { loadLiveData, type LiveData, type LiveResult } from "./live-results";
import { nearMisses, personalRecords, type NearMiss, type PersonalRecords } from "./live-stats";
import { personLink } from "./people";
import { $, clockTime, h, plural } from "./util";
import { formatTime, friendlyError, roundName, shortEventName } from "./wca";

const TOP = 10;

let comp: Competition | undefined;
let visible = false;
let shown: { comp: Competition; data: LiveData; fetchedAt: Date } | undefined;
let loadingFor: Competition | undefined;

// A competition was opened or refreshed. Results are only fetched once the tab is looked at.
export function renderLive(competition: Competition) {
  if (competition.info.id !== comp?.info.id) {
    shown = undefined;
    $("live-stats").hidden = true;
  }
  comp = competition;
  if (visible) load();
}

export function showLive(isVisible: boolean) {
  visible = isVisible;
  if (visible && comp && shown?.comp !== comp && loadingFor !== comp) load();
}

// Whether the start date has been reached anywhere in the world.
const hasStarted = ({ info }: Competition) => info.start_date <= new Date(Date.now() + 14 * 36e5).toISOString().slice(0, 10);

async function load() {
  const requested = comp;
  if (!requested) return;
  if (!hasStarted(requested)) {
    $("live-status").replaceChildren("Not started yet.");
    return;
  }

  loadingFor = requested;
  $("live-status").replaceChildren(h("span", { className: "spinner", ariaHidden: "true" }), "Loading live results…");
  try {
    const data = await loadLiveData(requested.info);
    if (comp !== requested) return; // another competition was opened meanwhile
    shown = { comp: requested, data, fetchedAt: new Date() };
    renderStats(shown.data, shown.fetchedAt);
  } catch (err) {
    if (comp !== requested) return;
    const still = shown ? ` Still showing results from ${clockTime(shown.fetchedAt)}.` : "";
    $("live-status").replaceChildren(
      h("span", { className: "error" }, `Couldn't load live results. ${friendlyError(err)}${still}`),
      h("button", { type: "button", className: "retry", onclick: load }, "Retry")
    );
  } finally {
    if (loadingFor === requested) loadingFor = undefined;
  }
}

function renderStats(data: LiveData, fetchedAt: Date) {
  const opened = data.rounds.filter((r) => r.results.length > 0);
  $("live-status").replaceChildren(
    h("span", {}, `${plural(opened.length, "round")} of ${data.rounds.length} opened · Fetched ${clockTime(fetchedAt)}`),
    h("button", { type: "button", className: "link inline", onclick: load }, "Refresh"),
    h("a", { href: data.url, target: "_blank", rel: "noopener" }, "All live results")
  );
  $("live-stats").hidden = false;
  renderTop("live-prs", personalRecords(data), (p) => p.count, (p) => prItem(p, data), "No PRs yet.");
  renderTop("live-misses", nearMisses(data), (m) => m.margin, (m) => missItem(m, data), "No round decided yet.");
}

// The first ten rows, numbered so that equal values share a place.
function renderTop<T>(id: string, rows: T[], valueOf: (row: T) => number, item: (row: T) => HTMLElement[], empty: string) {
  if (rows.length === 0) return $(id).replaceChildren(h("p", { className: "muted" }, empty));
  const values = rows.map(valueOf);
  const top = rows.slice(0, TOP);
  const tied = values.slice(TOP).filter((v) => v === values[TOP - 1]).length;
  $(id).replaceChildren(
    h(
      "ul",
      { className: "ranking" },
      ...top.map((row, i) => h("li", {}, h("span", { className: "place" }, String(values.indexOf(values[i]) + 1)), h("div", {}, ...item(row))))
    ),
    ...(tied > 0 ? [h("p", { className: "muted small" }, `${tied} more tied with place ${values.indexOf(values[TOP - 1]) + 1}.`)] : [])
  );
}

// Both live systems use the same paths for people and rounds below the competition.
const liveLink = (href: string, text: string, className = "") => h("a", { className, href, target: "_blank", rel: "noopener" }, text);

function itemHead({ personId, name, wcaId }: LiveResult, value: string, liveUrl: string) {
  const live = liveLink(`${liveUrl}/competitors/${personId}`, name, "person");
  return h("div", { className: "item-head" }, h("span", {}, live, " ", personLink(wcaId)), h("strong", { className: "value" }, value));
}

const prItem = ({ person, count, events }: PersonalRecords, { url }: LiveData) => [
  itemHead(person, String(count), url),
  h("div", {}, events.map((e) => (e.count > 1 ? `${shortEventName(e.id)} × ${e.count}` : shortEventName(e.id))).join(", ")),
];

function missItem({ person, from, to, sortBy, needed, exclusive, margin }: NearMiss, { url, rounds }: LiveData) {
  const total = rounds.filter((r) => r.eventId === to.eventId).length;
  const sources = from.flatMap((r, i) => [i > 0 && " + ", liveLink(`${url}/rounds/${r.id}`, roundName(r.number, total))]);
  const kind = sortBy === "best" ? "single" : "average";
  const decidedBySingle = needed.best !== undefined && sortBy === "average";
  const single = (value: number) => ` with a ${formatTime(value)} single`;
  const had = `${formatTime(person[sortBy])} ${kind}${decidedBySingle ? single(person.best) : ""}`;
  const target = `${formatTime(needed.value)} ${kind}${decidedBySingle ? single(needed.best!) : ""}`;
  return [
    itemHead(person, `+${formatTime(margin)}`, url),
    h("div", {}, `${shortEventName(to.eventId)}: missed ${total === to.number ? "the Final" : roundName(to.number, total)}`, h("span", { className: "muted" }, ` · place ${person.ranking} in `, ...sources)),
    h(
      "dl",
      { className: "had-needed" },
      h("div", {}, h("dt", {}, "Had"), h("dd", {}, had, h("span", { className: "attempts" }, person.attempts.map(formatTime).join(" · ")))),
      h("div", {}, h("dt", {}, "Needed"), h("dd", {}, exclusive ? `under ${target}` : `${target} or better`))
    ),
  ];
}
