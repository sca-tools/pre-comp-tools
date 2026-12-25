// A loaded competition: everything the tools render from, derived once per fetch.

import { scheduledActivities, shortDayLabel, type ScheduledActivity } from "./schedule";
import type { CompetitionInfo, Wcif } from "./wca";

export interface Competitor {
  name: string;
  wcaId: string | null;
  eventIds: string[];
}

export interface CompetitionEvent {
  id: string;
  count: number; // registered competitors
  days: string; // "Fri + Sat", or "" when the whole schedule is on one day
}

export interface Competition {
  info: CompetitionInfo;
  wcif: Wcif;
  fetchedAt: Date;
  competitors: Competitor[];
  events: CompetitionEvent[];
  activities: ScheduledActivity[];
}

export function buildCompetition(info: CompetitionInfo, wcif: Wcif): Competition {
  const competitors = wcif.persons.flatMap(({ name, wcaId, registration }) =>
    registration?.status === "accepted" && registration.isCompeting !== false ? [{ name, wcaId, eventIds: registration.eventIds }] : []
  );
  const activities = scheduledActivities(wcif);
  const datesOf = (rounds: ScheduledActivity[]) => [...new Set(rounds.map((a) => a.date))].sort();
  const multiDay = datesOf(activities.filter((a) => a.eventId !== "other")).length > 1;

  return {
    info,
    wcif,
    fetchedAt: new Date(),
    competitors,
    activities,
    events: wcif.events.map(({ id }) => ({
      id,
      count: competitors.filter((p) => p.eventIds.includes(id)).length,
      days: multiDay ? datesOf(activities.filter((a) => a.eventId === id)).map(shortDayLabel).join(" + ") : "",
    })),
  };
}
