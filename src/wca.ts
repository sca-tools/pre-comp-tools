// WCA API access, its response types and WCA naming.

const API = "https://www.worldcubeassociation.org/api";

export interface CompetitionInfo {
  id: string;
  name: string;
  city: string;
  country_iso2: string;
  start_date: string;
  end_date: string;
  date_range?: string; // only in the competition list
  cancelled_at: string | null;
  scoretaking_software: string | null; // "internal" (the WCA website) or "wca_live"
}

// The parts of the public WCIF this site reads.
export interface Wcif {
  id: string;
  name: string;
  events: { id: string; rounds: unknown[] }[];
  persons: WcifPerson[];
  schedule: { numberOfDays: number; venues: WcifVenue[] };
}
export interface WcifPerson {
  registrantId: number;
  name: string;
  wcaId: string | null;
  registration: { status: string; isCompeting?: boolean; eventIds: string[] } | null;
  assignments?: { activityId: number; assignmentCode: string }[];
}
interface WcifVenue {
  timezone: string;
  rooms: { name: string; activities: WcifActivity[] }[];
}
export interface WcifActivity {
  id: number;
  name: string;
  activityCode: string;
  startTime: string;
  endTime: string;
  childActivities: WcifActivity[];
}

export class HttpError extends Error {
  constructor(readonly status: number, readonly site = "The WCA website") {
    super(`HTTP ${status}`);
  }
}

// Never use the browser HTTP cache: the WCIF endpoint's ETag/Last-Modified only track the
// competition record, so revalidation returns 304 and hides registration changes.
export async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${API}${path}`, { cache: "no-store" });
  if (!res.ok) throw new HttpError(res.status);
  return res.json();
}

// Plain-language explanation of a failed request.
export function friendlyError(err: unknown): string {
  if (!(err instanceof HttpError)) return "Check your internet connection and try again.";
  if (err.status === 404) return `${err.site} doesn't have it. It may have been removed or not announced yet.`;
  if (err.status === 429) return `${err.site} is getting too many requests. Wait a minute and try again.`;
  if (err.status >= 500) return `${err.site} is having trouble. Try again in a moment.`;
  return `${err.site} answered with error ${err.status}.`;
}

// Upcoming and ongoing competitions, without cancelled ones. Goes back one day because
// the date is in UTC and the last day may still be running further west.
export async function loadCompetitions(): Promise<CompetitionInfo[]> {
  const since = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  const all: CompetitionInfo[] = [];
  for (let page = 1; ; page++) {
    const batch = await getJson<CompetitionInfo[]>(`/v0/competitions?ongoing_and_future=${since}&sort=start_date&per_page=200&page=${page}`);
    all.push(...batch);
    if (batch.length < 200) return all.filter((c) => !c.cancelled_at);
  }
}

export const loadCompetitionInfo = (id: string) => getJson<CompetitionInfo>(`/v0/competitions/${encodeURIComponent(id)}`);
export const loadWcif = (id: string) => getJson<Wcif>(`/v0/competitions/${encodeURIComponent(id)}/wcif/public`);

const EVENT_NAMES: Record<string, string> = {
  "333": "3x3x3 Cube",
  "222": "2x2x2 Cube",
  "444": "4x4x4 Cube",
  "555": "5x5x5 Cube",
  "666": "6x6x6 Cube",
  "777": "7x7x7 Cube",
  "333bf": "3x3x3 Blindfolded",
  "333fm": "3x3x3 Fewest Moves",
  "333oh": "3x3x3 One-Handed",
  clock: "Clock",
  minx: "Megaminx",
  pyram: "Pyraminx",
  skewb: "Skewb",
  sq1: "Square-1",
  "444bf": "4x4x4 Blindfolded",
  "555bf": "5x5x5 Blindfolded",
  "333mbf": "3x3x3 Multi-Blind",
  fto: "FTO",
};
export const eventName = (id: string) => EVENT_NAMES[id] ?? id;

const SHORT_NAMES: Record<string, string> = {
  "333": "3x3",
  "222": "2x2",
  "444": "4x4",
  "555": "5x5",
  "666": "6x6",
  "777": "7x7",
  "333bf": "3BLD",
  "333fm": "FMC",
  "333oh": "OH",
  "444bf": "4BLD",
  "555bf": "5BLD",
  "333mbf": "MBLD",
};
// What cubers call it: used on the page, while the PDF and copied text have the full name.
export const shortEventName = (id: string) => SHORT_NAMES[id] ?? eventName(id);
export const roundName = (number: number, total: number) => (number === total ? "Final" : `Round ${number}`);

// "Skewb, Round 1" or "3x3x3 Multi-Blind, Final, Attempt 2".
export function activityName({ eventId, round, attempt }: { eventId: string; round?: number; attempt?: number }, totalRounds: number, nameEvent = eventName) {
  if (!round) return nameEvent(eventId);
  return `${nameEvent(eventId)}, ${roundName(round, totalRounds)}${attempt ? `, Attempt ${attempt}` : ""}`;
}

// A WCA time in centiseconds: "9.87", "1:05.32", "DNF".
export function formatTime(value: number): string {
  if (value === -1) return "DNF";
  if (value === -2) return "DNS";
  const minutes = Math.floor(value / 6000);
  const seconds = ((value % 6000) / 100).toFixed(2);
  return minutes > 0 ? `${minutes}:${seconds.padStart(5, "0")}` : seconds;
}

const dateFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

export function compMeta(comp: CompetitionInfo): string {
  const dates = comp.date_range ?? dateFormat.formatRange(new Date(comp.start_date), new Date(comp.end_date));
  return `${dates} · ${comp.city}, ${comp.country_iso2}`;
}
