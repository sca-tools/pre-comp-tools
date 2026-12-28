// The staff assignments as an A4 PDF, landscape or portrait. Loaded on demand, together with jsPDF.

import { jsPDF } from "jspdf";
import type { AssignmentGroup, AssignmentRound, Assignments, Orientation } from "./assignments";
import boldUrl from "./fonts/sofia-sans-semi-condensed-bold.ttf";
import regularUrl from "./fonts/sofia-sans-semi-condensed-regular.ttf";
import { BLACK, HEADER, HEIGHT, LINE, MARGIN, WIDTH } from "./pdf";
import { plural } from "./util";

const FONT = "Sofia Sans Semi Condensed";

// Names shrink from 11 pt down to 9.4 pt if that saves pages.
const SCALES = [1, 0.95, 0.9, 0.85];

const MIN_FIT = 0.85; // how far a name may shrink before it takes two lines
const INDENT = 3; // mm, of a name's second line
const CONTINUED = "\t"; // marks that line

const DAY_HEADER = 7.5; // mm

type Fonts = Record<"normal" | "bold", string>; // base64

// The built-in PDF fonts lack letters such as ć and ő, which names can't do without.
async function loadFont(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Font: HTTP ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  return btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""));
}

export async function buildAssignmentsPdf(assignments: Assignments, title: string, orientation: Orientation): Promise<jsPDF> {
  const [normal, bold] = await Promise.all([loadFont(regularUrl), loadFont(boldUrl)]);
  // As few split rounds as possible, then as few pages; then the largest text, then a new page for each day.
  const drawn = SCALES.flatMap((scale) => [true, false].map((splitDays) => drawPdf(assignments, title, orientation, { normal, bold }, scale, splitDays)));
  const fewestSplits = Math.min(...drawn.map(({ splits }) => splits));
  const docs = drawn.filter(({ splits }) => splits === fewestSplits).map(({ doc }) => doc);
  const fewest = Math.min(...docs.map((doc) => doc.getNumberOfPages()));
  return docs.find((doc) => doc.getNumberOfPages() === fewest)!;
}

function drawPdf({ roles, days }: Assignments, title: string, orientation: Orientation, fonts: Fonts, scale: number, splitDays: boolean) {
  const [width, height] = orientation === "landscape" ? [WIDTH, HEIGHT] : [HEIGHT, WIDTH]; // swapped from the landscape timetable
  const RIGHT = width - MARGIN;
  const BOTTOM = height - MARGIN;
  const doc = new jsPDF({ format: "a4", unit: "mm", orientation, compress: true });
  for (const style of ["normal", "bold"] as const) {
    doc.addFileToVFS(`${style}.ttf`, fonts[style]);
    doc.addFont(`${style}.ttf`, FONT, style);
  }
  const font = (style: "normal" | "bold", size: number) => {
    doc.setFont(FONT, style).setFontSize(size).setTextColor(...BLACK);
  };
  font("normal", 10);
  // Letters the font lacks lose their accents.
  const { metadata } = doc.getFont();
  const hasGlyph = (c: string) => metadata.characterToGlyph(c.codePointAt(0)) > 0;
  const pdfText = (s: string) =>
    Array.from(s.normalize("NFC").replace(/\s/g, " "), (c) => [c, c.normalize("NFD")[0], "?"].find(hasGlyph)).join("");

  const nameSize = 11 * scale;
  const lineHeight = 4.5 * scale;
  const barHeight = 6.4 * scale;
  const pad = 1.6 * scale;

  // Every role is a count followed by columns of names, all equally wide: one column each, and the rest of the page for the last role.
  const groupWidth = 32 * scale;
  const countWidth = 6.5 * scale;
  const staffWidth = RIGHT - MARGIN - groupWidth - roles.length * countWidth;
  const names = days.flatMap((d) => d.rounds.flatMap((r) => r.groups.flatMap((g) => g.staff.flat())));
  font("normal", nameSize);
  const gap = 2 * scale;
  const widest = Math.max(...names.map((name) => doc.getTextWidth(pdfText(name)))) + gap;
  const columns = Math.max(roles.length, Math.floor(staffWidth / Math.min(widest, 34 * scale)));
  const nameWidth = staffWidth / columns;
  const columnsOf = (role: number) => (role === roles.length - 1 ? columns - role : 1);
  const roleX = (role: number) => MARGIN + groupWidth + role * (countWidth + nameWidth);

  let y = MARGIN;

  // Slightly long names and rooms are set smaller, to stay on their line.
  const drawFitted = (text: string, x: number, baseline: number, width: number, style: "normal" | "bold" = "normal") => {
    font(style, nameSize);
    font(style, nameSize * Math.min(1, width / doc.getTextWidth(text)));
    doc.text(text, x, baseline);
  };

  // The lines of names in each column of a role, alphabetical down the columns. Very long names take two lines.
  const layOut = (people: string[], role: number): string[][] => {
    font("normal", nameSize);
    const blocks = people.map((name): string[] => {
      const text = pdfText(name);
      const width = nameWidth - gap;
      return doc.getTextWidth(text) * MIN_FIT <= width ? [text] : doc.splitTextToSize(text, width - INDENT).map((line: string, i: number) => (i ? CONTINUED : "") + line);
    });
    for (let height = Math.ceil(blocks.flat().length / columnsOf(role)); ; height++) {
      const filled: string[][] = [[]];
      for (const block of blocks) {
        if (filled.at(-1)!.length > 0 && filled.at(-1)!.length + block.length > height) filled.push([]);
        filled.at(-1)!.push(...block);
      }
      if (filled.length <= columnsOf(role)) return filled;
    }
  };

  const drawDayHeader = (day: string) => {
    font("bold", 16);
    doc.text(day, MARGIN, y + 5);
    font("bold", nameSize);
    roles.forEach((role, i) => doc.text(role, roleX(i), y + 5));
    y += DAY_HEADER;
  };
  const startPage = (day: string) => {
    doc.addPage("a4", orientation);
    y = MARGIN;
    drawDayHeader(day);
  };

  const drawRoundBar = ({ name, time, room }: AssignmentRound, continued: boolean) => {
    doc.setFillColor(...HEADER).rect(MARGIN, y, RIGHT - MARGIN, barHeight, "F");
    const baseline = y + barHeight / 2 + 1.45 * scale;
    font("normal", nameSize);
    const details = room ? `${time}   ${pdfText(room)}` : time;
    const width = RIGHT - MARGIN - 2 * pad - 3 * scale - doc.getTextWidth(details);
    const text = pdfText(name) + (continued ? " (continued)" : "");
    font("bold", 12 * scale);
    font("bold", 12 * scale * Math.min(1, width / doc.getTextWidth(text))); // several events can be too long
    doc.text(text, MARGIN + pad, baseline);
    const end = MARGIN + pad + doc.getTextWidth(text) + 3 * scale;
    font("normal", nameSize);
    doc.text(details, end, baseline);
    y += barHeight;
  };

  const groupLines = ({ name, time, room, competitors, perEvent }: AssignmentGroup) => [name, time, room, plural(competitors, "competitor"), ...perEvent].filter(Boolean);
  const heightOf = (group: AssignmentGroup) =>
    Math.max(groupLines(group).length, ...group.staff.flatMap((people, role) => layOut(people, role).map((column) => column.length))) * lineHeight + 2 * pad;

  const drawGroup = (group: AssignmentGroup, isFirst: boolean) => {
    const baseline = y + pad + 3.4 * scale;
    if (!isFirst) doc.setDrawColor(...LINE).setLineWidth(0.2).line(MARGIN, y, RIGHT, y);
    groupLines(group).forEach((line, i) =>
      drawFitted(pdfText(line), MARGIN + pad, baseline + i * lineHeight, groupWidth - 2 * pad, i === 0 && group.name ? "bold" : "normal")
    );
    group.staff.forEach((people, role) => {
      font("bold", nameSize);
      doc.text(String(people.length), roleX(role), baseline);
      layOut(people, role).forEach((lines, column) =>
        lines.forEach((line, i) => {
          const indent = line.startsWith(CONTINUED) ? INDENT : 0;
          const x = roleX(role) + countWidth + column * nameWidth + indent;
          drawFitted(line.slice(indent ? CONTINUED.length : 0), x, baseline + i * lineHeight, nameWidth - gap - indent);
        })
      );
    });
    y += heightOf(group);
  };

  const roundHeight = ({ groups }: AssignmentRound) => barHeight + groups.reduce((sum, group) => sum + heightOf(group), 0);
  let splits = 0;

  // A round stays on one page. Only one that is longer than a page continues on the next, between two groups.
  days.forEach(({ label, rounds }, day) => {
    const first = DAY_HEADER + roundHeight(rounds[0]);
    if (day === 0) drawDayHeader(label);
    else if (splitDays || y + 3 + first > BOTTOM) startPage(label);
    else {
      y += 3;
      drawDayHeader(label);
    }
    rounds.forEach((round, r) => {
      if (r > 0 && y + roundHeight(round) > BOTTOM) startPage(label);
      round.groups.forEach((group, i) => {
        const breaks = i > 0 && y + heightOf(group) > BOTTOM;
        if (breaks) {
          startPage(label);
          splits++;
        }
        if (breaks || i === 0) drawRoundBar(round, i > 0);
        drawGroup(group, breaks || i === 0);
      });
      y += 2 * scale;
    });
  });

  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page);
    font("normal", 9);
    doc.text(`${pdfText(title)}, ${page}/${pages}`, RIGHT, MARGIN + 5, { align: "right" });
  }
  return { doc, splits };
}
