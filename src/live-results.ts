// Live results from the two systems competitions use, in one common shape:
// the WCA website's own live results ("internal") and WCA Live.

import { getJson, HttpError, type CompetitionInfo } from "./wca";

export interface LiveResult {
  personId: string; // unique within the competition
  name: string;
  wcaId: string | null;
  ranking: number | null; // across all linked rounds, null until a result is entered
  best: number;
  average: number;
  attempts: number[];
  advancing: boolean;
  tags: (string | null)[]; // single and average record tag: PR, NR, a continental record or WR
}

export interface LiveRound {
  id: string; // as the live system names it in URLs
  eventId: string;
  number: number;
  sortBy: "best" | "average"; // what the round is ranked by
  finished: boolean;
  results: LiveResult[]; // empty until the round is opened
}

// How competitors get from one round, or from several linked ones, into the next.
export interface Advancement {
  from: LiveRound[];
  to: LiveRound;
  condition: { type: "ranking" | "percent" | "result"; value: number } | null;
}

export interface LiveData {
  url: string;
  rounds: LiveRound[];
  advancements: Advancement[];
}

export const loadLiveData = (info: CompetitionInfo): Promise<LiveData> =>
  info.scoretaking_software === "internal" ? loadInternal(info) : loadWcaLive(info);

const sortByFor = (format: string) => (format === "a" || format === "m" ? "average" : "best");

// --- WCA website ----------------------------------------------------------------

interface InternalRound {
  id: string; // "333-r1"
  format: string;
  state: string; // "locked" once the next round is open, which makes the results final
  total_competitors?: number; // only once the round is opened
  completed_competitors?: number;
  participationRuleset: {
    participationSource: {
      type: string; // "registrations", "round" or "linkedRounds"
      roundId?: string;
      roundIds?: string[];
      resultCondition?: { type: string; value: number };
    };
  };
}

interface InternalRoundResults {
  competitors: { id: number; name: string; wca_id: string | null }[];
  results: {
    registration_id: number;
    global_pos: number | null;
    best: number;
    average: number;
    attempts: { attempt_number: number; value: number }[];
    advancing: boolean;
    single_record_tag: string | null;
    average_record_tag: string | null;
  }[];
}

// Every round is a request of its own and the WCA website limits how many it answers, so final
// results are kept: a refresh, or a retry after hitting the limit, only fetches the rest.
const lockedResults = new Map<string, LiveResult[]>();

async function loadRoundResults(path: string, { id, state }: InternalRound): Promise<LiveResult[]> {
  const url = `${path}/${id}`;
  const known = state === "locked" && lockedResults.get(url);
  if (known) return known;
  const results = internalResults(await getJson<InternalRoundResults>(url));
  if (state === "locked") lockedResults.set(url, results);
  return results;
}

async function loadInternal({ id }: CompetitionInfo): Promise<LiveData> {
  const path = `/v1/competitions/${encodeURIComponent(id)}/live/rounds`;
  const { rounds } = await getJson<{ rounds: InternalRound[] }>(path);

  const byId = new Map(
    await Promise.all(
      rounds.map(async (round): Promise<[string, LiveRound]> => {
        const { id, format, total_competitors: total = 0, completed_competitors: completed = 0 } = round;
        const [eventId, number] = id.split("-r");
        const results = total > 0 ? await loadRoundResults(path, round) : [];
        return [id, { id, eventId, number: Number(number), sortBy: sortByFor(format), finished: total > 0 && completed >= total, results }];
      })
    )
  );

  const advancements = rounds.flatMap(({ id, participationRuleset: { participationSource: source } }): Advancement[] => {
    const from = (source.roundIds ?? [source.roundId ?? ""]).flatMap((sourceId) => byId.get(sourceId) ?? []);
    if (from.length === 0) return [];
    const { type, value } = source.resultCondition ?? {};
    const knownType = type === "resultAchieved" ? "result" : type === "ranking" || type === "percent" ? type : undefined;
    return [{ from, to: byId.get(id)!, condition: knownType && value != null ? { type: knownType, value } : null }];
  });

  return { url: `https://www.worldcubeassociation.org/competitions/${encodeURIComponent(id)}/live`, rounds: [...byId.values()], advancements };
}

function internalResults({ competitors, results }: InternalRoundResults): LiveResult[] {
  const people = new Map(competitors.map((c) => [c.id, c]));
  return results.map((r) => {
    const person = people.get(r.registration_id);
    return {
      personId: String(r.registration_id),
      name: person?.name ?? "Unknown competitor",
      wcaId: person?.wca_id || null,
      ranking: r.global_pos,
      best: r.best,
      average: r.average,
      attempts: r.attempts.toSorted((a, b) => a.attempt_number - b.attempt_number).map((a) => a.value),
      advancing: r.advancing,
      tags: [r.single_record_tag, r.average_record_tag],
    };
  });
}

// --- WCA Live -------------------------------------------------------------------

interface WcaLiveRound {
  id: string;
  number: number;
  open: boolean;
  finished: boolean;
  format: { id: string };
  advancementCondition: { type: "ranking" | "percent" | "attemptResult"; level: number } | null;
}

interface WcaLiveResult {
  ranking: number | null;
  best: number;
  average: number;
  advancing: boolean;
  singleRecordTag: string | null;
  averageRecordTag: string | null;
  attempts: { result: number }[];
  person: { id: string; name: string; wcaId: string | null };
}

// WCA Live rejects queries above a complexity of 5000; the results of one round count for about 600.
const ROUNDS_PER_QUERY = 8;

async function queryWcaLive<T>(query: string, variables: Record<string, string> = {}): Promise<T> {
  const res = await fetch("https://live.worldcubeassociation.org/api", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) throw new HttpError(res.status, "WCA Live");
  const { data, errors } = await res.json();
  if (errors) throw new HttpError(500, "WCA Live");
  return data;
}

async function loadWcaLive({ id, name }: CompetitionInfo): Promise<LiveData> {
  // WCA Live has its own IDs and only searches by name.
  const { competitions } = await queryWcaLive<{ competitions: { id: string; wcaId: string }[] }>(
    "query ($name: String!) { competitions(filter: $name) { id wcaId } }",
    { name }
  );
  const liveId = competitions.find((c) => c.wcaId === id)?.id;
  if (!liveId) throw new HttpError(404, "WCA Live");

  const { competition } = await queryWcaLive<{ competition: { competitionEvents: { event: { id: string }; rounds: WcaLiveRound[] }[] } }>(
    `query ($id: ID!) {
      competition(id: $id) {
        competitionEvents { event { id } rounds { id number open finished format { id } advancementCondition { type level } } }
      }
    }`,
    { id: liveId }
  );

  const openIds = competition.competitionEvents.flatMap((e) => e.rounds.filter((r) => r.open).map((r) => r.id));
  const batches = Array.from({ length: Math.ceil(openIds.length / ROUNDS_PER_QUERY) }, (_, i) =>
    openIds.slice(i * ROUNDS_PER_QUERY, (i + 1) * ROUNDS_PER_QUERY)
  );
  const loaded = await Promise.all(batches.map(loadWcaLiveResults));
  const results = new Map(loaded.flat());

  const events = competition.competitionEvents.map(({ event, rounds }) =>
    rounds
      .toSorted((a, b) => a.number - b.number)
      .map(({ id, number, finished, format, advancementCondition }) => ({
        advancementCondition,
        round: { id, eventId: event.id, number, sortBy: sortByFor(format.id), finished, results: results.get(id) ?? [] } satisfies LiveRound,
      }))
  );

  return {
    url: `https://live.worldcubeassociation.org/competitions/${liveId}`,
    rounds: events.flat().map((r) => r.round),
    advancements: events.flatMap((rounds) =>
      rounds.slice(1).map(({ round: to }, i): Advancement => {
        const { round, advancementCondition: c } = rounds[i];
        return { from: [round], to, condition: c && { type: c.type === "attemptResult" ? "result" : c.type, value: c.level } };
      })
    ),
  };
}

async function loadWcaLiveResults(roundIds: string[]): Promise<[string, LiveResult[]][]> {
  const rounds = await queryWcaLive<Record<string, { id: string; results: WcaLiveResult[] }>>(
    `{ ${roundIds.map((id, i) => `r${i}: round(id: "${id}") { ...results }`).join(" ")} }
    fragment results on Round {
      id
      results { ranking best average advancing singleRecordTag averageRecordTag attempts { result } person { id name wcaId } }
    }`
  );
  return Object.values(rounds).map(({ id, results }) => [
    id,
    results.map(({ person, attempts, singleRecordTag, averageRecordTag, ...result }) => ({
      ...result,
      personId: person.id,
      name: person.name,
      wcaId: person.wcaId || null,
      attempts: attempts.map((a) => a.result),
      tags: [singleRecordTag, averageRecordTag],
    })),
  ]);
}
