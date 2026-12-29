// Shares the marks of a competition with a team, through the server in worker/. Whoever opened the team's link has its
// code, kept in this browser. Taps show at once and wait here until they are sent, so it also works without a connection.

import type { Marks } from "./marks";
import { loadJson, saveJson } from "./util";

const SERVER: string = import.meta.env.VITE_TEAM_SERVER ?? "https://pre-comp-tools-team.wca-pre-competition-tools-team.workers.dev";
export const canShare = SERVER !== "";

const INTERVAL = 10_000; // ms between looking for others' taps
const MAX_CHANGES = 200; // per request, as on the server

interface Tap {
  marked: boolean;
  at: number | null; // null: from before the team, so it gives way to anything the team has
}
interface Team {
  code: string;
  seq: number; // the server's count of changes up to which `marked` is complete
  marked: Set<string>;
  waiting: Map<string, Tap>; // not sent yet
  status: "connecting" | "synced" | "offline" | "replaced"; // replaced: the code no longer works
}

export class TeamError extends Error {
  constructor(readonly status: number) {
    super(`Team server: HTTP ${status}`);
  }
}

const teams = new Map<string, Team | undefined>();
const ended = new Set<string>(); // competitions whose team was deleted while this page was open
export const hasEnded = (compId: string) => ended.has(compId);
let onChange: (compId: string, marksChanged: boolean) => void = () => {};

// --- Storage ------------------------------------------------------------------

const storageKey = (compId: string) => `wca-event-check.team.${compId}`;

export function teamOf(compId: string): Readonly<Team> | undefined {
  return ownTeam(compId);
}

function ownTeam(compId: string): Team | undefined {
  if (!canShare) return undefined;
  if (!teams.has(compId)) {
    const saved = loadJson<{ code: string; seq: number; marked: string[]; waiting: [string, Tap][] } | null>(storageKey(compId), null);
    teams.set(compId, saved ? { ...saved, marked: new Set(saved.marked), waiting: new Map(saved.waiting), status: "connecting" } : undefined);
  }
  return teams.get(compId);
}

function save(compId: string) {
  const team = teams.get(compId);
  saveJson(storageKey(compId), team ? { code: team.code, seq: team.seq, marked: [...team.marked], waiting: [...team.waiting] } : null);
}

// --- Joining ------------------------------------------------------------------

// `earlier` are marks made on this device before there was a team.
export function joinTeam(compId: string, code: string, earlier: string[] = []) {
  const team = ownTeam(compId);
  if (team?.code === code && team.status !== "replaced") return;
  // With a new link, taps that couldn't be sent any more go to the same team.
  const waiting = team?.waiting ?? new Map(earlier.map((key): [string, Tap] => [key, { marked: true, at: null }]));
  teams.set(compId, { code, seq: 0, marked: team?.marked ?? new Set(), waiting, status: "connecting" });
  ended.delete(compId);
  save(compId);
  onChange(compId, true);
  sync(compId);
}

export function leaveTeam(compId: string) {
  teams.set(compId, undefined);
  save(compId);
  onChange(compId, true);
}

export const teamLink = (compId: string, code: string) => `${location.origin}${location.pathname}?comp=${encodeURIComponent(compId)}#assignments&team=${code}`;

// Takes the code out of the address, so that links copied from there later don't pass on the access.
function joinFromAddress() {
  const [tab, ...rest] = location.hash.slice(1).split("&");
  const code = new URLSearchParams(rest.join("&")).get("team");
  if (code === null) return;
  history.replaceState(null, "", `${location.pathname}${location.search}#${tab}`);
  const compId = new URLSearchParams(location.search).get("comp");
  if (compId && canShare && /^[\w-]{1,64}$/.test(code)) joinTeam(compId, code);
}

// --- Marks --------------------------------------------------------------------

export function teamMarks(compId: string): Marks | undefined {
  if (!ownTeam(compId)) return undefined;
  const has = (key: string) => {
    const team = ownTeam(compId);
    return team?.waiting.get(key)?.marked ?? team?.marked.has(key) ?? false;
  };
  return {
    has,
    startingWith(prefix) {
      const team = ownTeam(compId);
      return team ? [...new Set([...team.marked, ...team.waiting.keys()])].filter((key) => key.startsWith(prefix) && has(key)) : [];
    },
    toggle(key) {
      ownTeam(compId)?.waiting.set(key, { marked: !has(key), at: Date.now() });
      save(compId);
      onChange(compId, false);
      sync(compId);
    },
  };
}

// --- Server -------------------------------------------------------------------

async function post<T>(action: string, compId: string, body: object): Promise<T> {
  // As plain text, which needs no preflight request. `keepalive` still sends a tap made just before leaving the page.
  const res = await fetch(`${SERVER}/${action}/${encodeURIComponent(compId)}`, {
    method: "POST",
    body: JSON.stringify(body),
    keepalive: true,
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new TeamError(res.status);
  return res.json();
}

// The code of the competition's team, which is created if needed; `renew` replaces it.
export const requestCode = async (compId: string, password: string, renew: boolean) => (await post<{ code: string }>("share", compId, { password, renew })).code;
export const deleteTeam = (compId: string, password: string) => post<object>("delete", compId, { password });

const syncing = new Set<Team>();

async function sync(compId: string) {
  const team = ownTeam(compId);
  if (!team || team.status === "replaced" || syncing.has(team)) return;
  syncing.add(team);
  const since = team.seq;
  const sent = [...team.waiting].slice(0, MAX_CHANGES);
  const isCurrent = () => teams.get(compId) === team;
  let marksChanged = false;
  try {
    const { seq, marks } = await post<{ seq: number; marks: { key: string; marked: boolean }[] }>("sync", compId, {
      code: team.code,
      since,
      changes: sent.map(([key, { marked, at }]) => ({ key, marked, age: at === null ? null : Date.now() - at })),
    });
    if (!isCurrent()) return;
    if (since === 0) team.marked.clear(); // these are all marks
    for (const { key, marked } of marks) {
      if (marked) team.marked.add(key);
      else team.marked.delete(key);
    }
    // Unless it was tapped again meanwhile.
    for (const [key, tap] of sent) if (team.waiting.get(key) === tap) team.waiting.delete(key);
    team.seq = seq;
    team.status = "synced";
    marksChanged = marks.length > 0 || sent.length > 0;
  } catch (err) {
    if (!isCurrent()) return;
    if (err instanceof TeamError && err.status === 410) {
      ended.add(compId);
      return leaveTeam(compId);
    }
    team.status = err instanceof TeamError && err.status === 403 ? "replaced" : "offline";
  } finally {
    syncing.delete(team);
  }
  if (marksChanged) save(compId);
  onChange(compId, marksChanged);
  if (team.status === "synced" && team.waiting.size > 0) sync(compId);
}

// --- Watching -----------------------------------------------------------------

let watched: string | undefined;
let isShown = false;

const refresh = () => {
  if (!watched || document.visibilityState !== "visible") return;
  if (isShown || ownTeam(watched)?.waiting.size) sync(watched);
};

// Keeps the open competition's team up to date while the Assignments tab is looked at.
export function watchTeam(compId: string | undefined, shown: boolean) {
  watched = compId;
  isShown = shown;
  refresh();
}

// `changed` is called whenever the marks or the status of a team changed.
export function initTeam(changed: typeof onChange) {
  onChange = changed;
  joinFromAddress();
  if (!canShare) return;
  window.addEventListener("hashchange", joinFromAddress);
  window.addEventListener("online", refresh);
  document.addEventListener("visibilitychange", refresh);
  setInterval(refresh, INTERVAL);
}
