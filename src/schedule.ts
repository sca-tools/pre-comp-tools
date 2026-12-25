// Reading the WCIF schedule.

import { clockTime } from "./util";
import type { Wcif, WcifActivity } from "./wca";

// A top-level scheduled activity with its parsed code, room, times (ms) and local date (YYYY-MM-DD).
export interface ScheduledActivity {
  source: WcifActivity;
  eventId: string; // "other" for lunch, check-in, awards…
  round?: number;
  attempt?: number;
  room: string;
  timezone: string;
  start: number;
  end: number;
  date: string;
}

// Events that run at the same time, with when they first do.
export interface ConcurrentSet {
  events: string[];
  label: string;
  laterRounds: boolean;
}

// "333mbf-r1-g2-a1" -> { eventId: "333mbf", round: 1, attempt: 1 }; "other-lunch" -> { eventId: "other" }.
function parseActivityCode(code: string) {
  const [eventId, ...parts] = code.split("-");
  if (eventId === "other") return { eventId };
  const numberAfter = (prefix: string) => {
    const part = parts.find((p) => p.startsWith(prefix));
    return part ? Number(part.slice(1)) : undefined;
  };
  return { eventId, round: numberAfter("r"), attempt: numberAfter("a") };
}

export function scheduledActivities(wcif: Wcif): ScheduledActivity[] {
  return wcif.schedule.venues.flatMap(({ timezone, rooms }) => {
    const localDate = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" });
    return rooms.flatMap((room) =>
      room.activities.map((source) => {
        const start = Date.parse(source.startTime);
        return {
          source,
          ...parseActivityCode(source.activityCode),
          room: room.name,
          timezone,
          start,
          end: Date.parse(source.endTime),
          date: localDate.format(start),
        };
      })
    );
  });
}

// Map of eventId -> local date of its earliest first-round activity.
export function firstRoundDays(activities: ScheduledActivity[]): Map<string, string> {
  const latestFirst = activities.filter((a) => a.round === 1).sort((a, b) => b.start - a.start);
  return new Map(latestFirst.map((a) => [a.eventId, a.date]));
}

export const sameEvents = (a: string[], b: string[]) => a.length === b.length && a.every((id) => b.includes(id));

// Combinations of events whose rounds run at the same time, across all rooms and venues.
// Only maximal combinations are kept: a pair running inside a bigger combination is folded into it.
export function concurrentSets(eventIds: string[], activities: ScheduledActivity[]): ConcurrentSet[] {
  const rounds = activities.filter((a) => eventIds.includes(a.eventId));
  const times = [...new Set(rounds.flatMap((a) => [a.start, a.end]))].sort((a, b) => a - b);

  // Slice the schedule at every start and end, keeping slices with several events.
  const slices = times.slice(1).flatMap((end, i) => {
    const start = times[i];
    const active = rounds.filter((a) => a.start <= start && a.end >= end);
    const events = eventIds.filter((id) => active.some((a) => a.eventId === id));
    if (events.length < 2) return [];
    return [{ events, start, end, timezone: active[0].timezone, laterRounds: active.some((a) => a.round !== 1) }];
  });

  const isWithin = (small: string[], big: string[]) => small.every((id) => big.includes(id));
  const combos = [...new Map(slices.map((s) => [s.events.join(), s.events])).values()];
  return combos
    .filter((c) => !combos.some((other) => other.length > c.length && isWithin(c, other)))
    .map((events) => {
      const own = slices.filter((s) => isWithin(s.events, events));
      // Join slices that touch, e.g. a pair followed by the full combination.
      const spans: { start: number; end: number; timezone: string }[] = [];
      for (const { start, end, timezone } of own) {
        const last = spans.at(-1);
        if (last?.end === start) last.end = end;
        else spans.push({ start, end, timezone });
      }
      const [{ start, end, timezone }] = spans;
      const day = new Date(start).toLocaleDateString("en-GB", { weekday: "short", timeZone: timezone });
      const more = spans.length > 1 ? ` (+${spans.length - 1} more)` : "";
      return {
        events,
        label: `${day} ${clockTime(start, timezone)}–${clockTime(end, timezone)}${more}`,
        laterRounds: own.some((s) => s.laterRounds),
        start,
      };
    })
    .sort((a, b) => a.start - b.start);
}

const dateLabel = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", { ...options, timeZone: "UTC" });

// "2026-12-19" -> "Saturday 19 Dec", "Saturday" and "Sat".
export const dayLabel = (date: string) => dateLabel(date, { weekday: "long", day: "numeric", month: "short" });
export const weekdayLabel = (date: string) => dateLabel(date, { weekday: "long" });
export const shortDayLabel = (date: string) => dateLabel(date, { weekday: "short" });
