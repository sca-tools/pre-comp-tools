// Statistics over live results: most personal records and closest misses of the next round.

import type { Advancement, LiveData, LiveResult, LiveRound } from "./live-results";

export interface PersonalRecords {
  person: LiveResult;
  count: number;
  events: { id: string; count: number }[];
}

export interface NearMiss {
  person: LiveResult; // with the result that counted
  from: LiveRound[];
  to: LiveRound;
  sortBy: LiveRound["sortBy"];
  needed: { value: number; best?: number }; // `best` breaks the tie when the value itself was matched
  exclusive: boolean; // the needed value had to be beaten, not just matched
  margin: number; // centiseconds
}

// Singles and averages tagged as a personal record or better, per person, most first.
export function personalRecords({ rounds }: LiveData): PersonalRecords[] {
  const people = new Map<string, { person: LiveResult; events: Map<string, number> }>();
  for (const { eventId, results } of rounds) {
    for (const person of results) {
      const count = person.tags.filter(Boolean).length;
      if (count === 0) continue;
      const entry = people.get(person.personId) ?? { person, events: new Map() };
      entry.events.set(eventId, (entry.events.get(eventId) ?? 0) + count);
      people.set(person.personId, entry);
    }
  }
  return [...people.values()]
    .map(({ person, events }) => ({
      person,
      count: [...events.values()].reduce((sum, n) => sum + n, 0),
      events: [...events].map(([id, count]) => ({ id, count })),
    }))
    .sort((a, b) => b.count - a.count || a.person.name.localeCompare(b.person.name));
}

// Fewest Moves and Multi-Blind results aren't times, so their margins can't be compared.
const isTimed = (eventId: string) => eventId !== "333fm" && eventId !== "333mbf";

// Everyone who missed a next round that is already decided, closest first.
export const nearMisses = ({ advancements }: LiveData): NearMiss[] =>
  advancements
    .filter(({ from, to }) => isTimed(to.eventId) && (to.results.length > 0 || from.every((r) => r.finished)))
    .flatMap(missesOf)
    .sort((a, b) => a.margin - b.margin || a.person.name.localeCompare(b.person.name));

function missesOf({ from, to, condition }: Advancement): NearMiss[] {
  const { sortBy } = from[0];
  const compare = (a: LiveResult, b: LiveResult) =>
    rankable(a[sortBy]) - rankable(b[sortBy]) || rankable(a.best) - rankable(b.best);

  // In linked rounds the better of a person's results counts.
  const results = [...Map.groupBy(from.flatMap((r) => r.results), (r) => r.personId).values()].map((own) => own.sort(compare)[0]);

  // A next round takes at most 75% of the competitors (Regulation 9p1).
  const cap = Math.floor(results.length * 0.75);
  const places =
    condition?.type === "ranking" ? Math.min(condition.value, cap)
    : condition?.type === "percent" ? Math.min(Math.floor((results.length * condition.value) / 100), cap)
    : 0;
  // People who gave up their place aren't advancing, but they did qualify.
  const qualified = results.filter((r) => r.advancing || (r.ranking !== null && r.ranking <= places && r.best > 0));
  const last = qualified.filter((r) => r[sortBy] > 0).sort(compare).at(-1);
  if (!last) return [];

  return results
    .filter((r) => !qualified.includes(r) && r[sortBy] > 0 && compare(r, last) > 0)
    .map((person) => {
      const value = person[sortBy];
      const limit = condition?.type === "result" && value >= condition.value ? condition.value : undefined;
      const needed = limit ?? last[sortBy];
      return {
        person,
        from,
        to,
        sortBy,
        needed: { value: needed, best: limit === undefined && value === needed ? last.best : undefined },
        exclusive: limit !== undefined,
        margin: value - needed,
      };
    });
}

// DNF, DNS and missing results are zero or negative and rank last.
const rankable = (value: number) => (value > 0 ? value : Number.MAX_SAFE_INTEGER);
