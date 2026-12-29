// Who was seen doing an assignment, or helping without one: the team's marks if the competition is shared, otherwise this browser's own.

import { teamMarks } from "./team";
import { loadJson, saveJson } from "./util";

const storageKey = (compId: string) => `wca-event-check.marks.${compId}`;

export interface Marks {
  has(key: string): boolean;
  toggle(key: string): void;
  startingWith(prefix: string): string[];
}

export const loadOwnMarks = (compId: string) => loadJson<string[]>(storageKey(compId), []);
export const saveOwnMarks = (compId: string, keys: string[]) => saveJson(storageKey(compId), keys);

function ownMarks(compId: string): Marks {
  let marked = new Set(loadOwnMarks(compId));
  return {
    has: (key) => marked.has(key),
    startingWith: (prefix) => [...marked].filter((key) => key.startsWith(prefix)),
    toggle(key) {
      const mark = !marked.has(key);
      // Read again first: another tab may have saved marks since.
      marked = new Set(loadJson(storageKey(compId), [...marked]));
      if (mark) marked.add(key);
      else marked.delete(key);
      saveOwnMarks(compId, [...marked]);
    },
  };
}

export const loadMarks = (compId: string): Marks => teamMarks(compId) ?? ownMarks(compId);
