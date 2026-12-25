import type { Competitor } from "./competition";
import { h } from "./util";

// Link to a WCA profile, or "newcomer".
export const personLink = (wcaId: string | null) =>
  wcaId
    ? h("a", { href: `https://www.worldcubeassociation.org/persons/${wcaId}`, target: "_blank", rel: "noopener" }, wcaId)
    : h("span", { className: "muted" }, "newcomer");

// Table of people: name, WCA ID link (or "newcomer") and their events, on one or more lines.
// Phones leave the events out when they are the `same` for everyone.
export function personTable(rows: { person: Competitor; events: string[] }[], same = false) {
  return h(
    "table",
    { className: same ? "people same" : "people" },
    h("thead", { className: "visually-hidden" }, h("tr", {}, h("th", {}, "Name"), h("th", {}, "WCA ID"), h("th", {}, "Events"))),
    h(
      "tbody",
      {},
      ...rows.map(({ person: { name, wcaId }, events }) =>
        h(
          "tr",
          {},
          h("td", { className: "name" }, name),
          h("td", { className: "wca-id" }, personLink(wcaId)),
          h("td", { className: "events" }, ...events.map((line) => h("div", {}, line)))
        )
      )
    )
  );
}
