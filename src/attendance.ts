// Attendance by day: who needs to be there on which days.

import type { Competition } from "./competition";
import { personTable } from "./people";
import { renderSplit, type SplitState } from "./split";
import { dayLabel, firstRoundDays, shortDayLabel } from "./schedule";
import { $, h } from "./util";
import { shortEventName } from "./wca";

const view: SplitState = {};

export function renderAttendance({ competitors, activities, wcif }: Competition) {
  const out = $("days");
  // Each event counts toward the day of its first round, which every registrant takes part in.
  const dayOf = firstRoundDays(activities);
  const allDays = [...new Set(dayOf.values())].sort();

  const note = (text: string) => {
    out.replaceChildren(h("p", { className: "muted" }, text));
    $("day-detail").replaceChildren();
  };
  if (allDays.length === 0) return note("No schedule yet.");
  if (allDays.length === 1) return note(`Everyone comes on ${dayLabel(allDays[0])}.`);

  const labelFor = (days: string[]) => {
    if (days.length === 0) return "No scheduled events";
    // Only say "both"/"all" days when first rounds really span every competition day.
    if (days.length === allDays.length && days.length === wcif.schedule.numberOfDays) return days.length === 2 ? "Both days" : "All days";
    if (days.length === 1) return `${dayLabel(days[0])} only`;
    return days.map(shortDayLabel).join(" + ");
  };
  // A person's events, one line per day when they come on several.
  const eventLines = (eventIds: string[], days: string[]) => {
    const names = (day?: string) => eventIds.filter((id) => dayOf.get(id) === day).map(shortEventName).join(", ");
    const lines = days.map((day) => (days.length > 1 ? `${shortDayLabel(day)}: ${names(day)}` : names(day)));
    return [...lines, names()].filter(Boolean);
  };

  // Group competitors by the exact set of days their events fall on.
  const attending = competitors.map((person) => {
    const days = allDays.filter((day) => person.eventIds.some((id) => dayOf.get(id) === day));
    return { person, days, events: eventLines(person.eventIds, days) };
  });
  const groups = [...Map.groupBy(attending, ({ days }) => days.join()).values()].sort(
    ([a], [b]) => a.days.length - b.days.length || a.days.join().localeCompare(b.days.join())
  );

  const items = groups.map((people) => ({
    key: people[0].days.join(),
    head: [h("strong", {}, labelFor(people[0].days)), h("span", { className: "num" }, String(people.length))],
    detail: personTable(people.sort((a, b) => a.person.name.localeCompare(b.person.name))),
  }));
  renderSplit(out, $("day-detail"), items, view);
}
