// Who has scrambled, run and judged how often, from the marks. No DOM.

import type { AssignmentGroup, Assignments, StaffMember } from "./assignments";
import type { Marks } from "./marks";

export interface PersonStats {
  id: string;
  name: string;
  roles: number[]; // groups done per role, in the order of `Assignments.roles`
  total: number;
}

export interface MissedStats {
  id: string;
  name: string;
  missed: string[]; // "Skewb, Round 1, Group 2: judge"
}

export interface AssignmentStats {
  assigned: PersonStats[];
  unassigned: PersonStats[]; // people who helped without an assignment
  missed: MissedStats[]; // people who weren't marked for an assignment that is over
}

// `extrasOf` lists who helped in a group without being assigned to the role.
export function assignmentStats({ roles, days }: Assignments, marks: Marks, extrasOf: (group: AssignmentGroup, role: string) => StaffMember[], now = Date.now()): AssignmentStats {
  const assigned = new Map<string, PersonStats>();
  const unassigned = new Map<string, PersonStats>();
  const missed = new Map<string, MissedStats>();
  const statsOf = (people: Map<string, PersonStats>, { id, name }: StaffMember) => {
    const stats = people.get(id) ?? { id, name, roles: roles.map(() => 0), total: 0 };
    people.set(id, stats);
    return stats;
  };
  const addDone = (stats: PersonStats, role: number) => {
    stats.roles[role]++;
    stats.total++;
  };

  const addMissed = ({ id, name }: StaffMember, assignment: string) => {
    const stats = missed.get(id) ?? { id, name, missed: [] };
    stats.missed.push(assignment);
    missed.set(id, stats);
  };

  for (const { round, group } of days.flatMap(({ rounds }) => rounds.flatMap((round) => round.groups.map((group) => ({ round, group }))))) {
    const extras = roles.map(({ code }) => extrasOf(group, code));
    // Where nobody was marked in any role, nobody was checking.
    const isChecked = group.staff.flat().some(({ key }) => marks.has(key)) || extras.flat().length > 0;
    if (!isChecked) continue;
    roles.forEach(({ one }, role) => {
      for (const person of group.staff[role]) {
        if (marks.has(person.key)) addDone(statsOf(assigned, person), role);
        else if (group.end < now) addMissed(person, `${[round.name, group.name].filter(Boolean).join(", ")}: ${one}`);
      }
      for (const person of extras[role]) addDone(statsOf(unassigned, person), role);
    });
  }
  return { assigned: [...assigned.values()], unassigned: [...unassigned.values()], missed: [...missed.values()] };
}

// One line per person. Semicolons, because a spreadsheet set to German takes a comma for the decimal sign.
export function statsCsv({ roles }: Assignments, { assigned, unassigned, missed }: AssignmentStats): string {
  const names = new Map([...assigned, ...unassigned, ...missed].map(({ id, name }) => [id, name]));
  // A name starting like a formula must not be run as one.
  const cell = (value: string | number) => `"${String(value).replace(/^[=+@-]/, "'$&").replaceAll('"', '""')}"`;
  const countsOf = (people: PersonStats[], id: string) => people.find((person) => person.id === id)?.roles ?? roles.map(() => 0);
  const header = ["Name", ...roles.map(({ done }) => done), ...roles.map(({ done }) => `${done} without assignment`), "Not completed", "Assignments not completed"];
  const rows = [...names]
    .sort(([, a], [, b]) => a.localeCompare(b, "en"))
    .map(([id, name]) => {
      const own = missed.find((person) => person.id === id)?.missed ?? [];
      return [name, ...countsOf(assigned, id), ...countsOf(unassigned, id), own.length, own.join(", ")];
    });
  return [header, ...rows].map((row) => row.map(cell).join(";")).join("\r\n");
}
