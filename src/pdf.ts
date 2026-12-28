// The timetable as an A4 landscape PDF. Loaded on demand, together with jsPDF.

import { jsPDF } from "jspdf";
import type { Timetable, TimetableRow } from "./timetable";

// The built-in PDF fonts only cover Windows-1252: strip accents from anything else, then drop it.
const WIN_ANSI_EXTRA = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";
const pdfText = (s: string) =>
  s
    .normalize("NFC")
    .replace(/\p{Zs}/gu, " ")
    .replace(/[^\x20-\x7e\xa0-\xff]/gu, (c) => (WIN_ANSI_EXTRA.includes(c) ? c : c.normalize("NFD").replace(/[^\x20-\x7e]/g, "") || "?"));

type Color = [number, number, number];
// Black text on white and greys, so it prints the same on any printer.
export const BLACK: Color = [0, 0, 0];
export const LINE: Color = [150, 150, 150];
const WHITE: Color = [255, 255, 255];
const STRIPE: Color = [240, 240, 240];
export const HEADER: Color = [215, 215, 215];

// A4 landscape, in mm.
export const WIDTH = 297;
export const HEIGHT = 210;
export const MARGIN = 10;
const BOTTOM = HEIGHT - MARGIN;
const GUTTER = 5;
const MAX_DAYS = 3; // side by side

// Short, to leave the width to the event names.
const COMPETITORS = "Ppl";

// Text and row sizes shrink from 9 pt down to 6.3 pt if that saves pages.
const SCALES = [1, 0.95, 0.9, 0.85, 0.8, 0.75, 0.7];

// Days side by side, the whole sequence repeated `copies` times (Sat, Sun, Sat, Sun), at the largest size that needs the fewest pages.
export function buildPdf(timetable: Timetable, copies: number, hasChecks: boolean): jsPDF {
  let best: jsPDF | undefined;
  for (const scale of SCALES) {
    const doc = drawPdf(timetable, copies, hasChecks, scale);
    if (!best || doc.getNumberOfPages() < best.getNumberOfPages()) best = doc;
    if (best.getNumberOfPages() === 1) break;
  }
  return best!;
}

function drawPdf({ days, hasCompetitors }: Timetable, copies: number, hasChecks: boolean, maxScale: number): jsPDF {
  const doc = new jsPDF({ format: "a4", unit: "mm", orientation: "landscape" });
  // More days than fit next to each other are spread evenly: four become 2 + 2, five become 3 + 2.
  const daysPerPage = Math.ceil(days.length / Math.ceil(days.length / MAX_DAYS));
  const columns = daysPerPage * copies;
  const narrow = columns > 2;
  const scale = narrow ? Math.min(maxScale, columns > 3 ? 0.7 : 0.85) : maxScale; // keeps event names on one line

  const fontSize = 9 * scale;
  const roomSize = 7.5 * scale;
  const rowHeight = 5.2 * scale;
  const lineHeight = 3.7 * scale;
  const pad = (narrow ? 1.2 : 2) * scale;

  const tableWidth = (WIDTH - 2 * MARGIN - (columns - 1) * GUTTER) / columns;
  const timeWidth = (narrow ? 10.5 : 15) * scale;
  // The last columns are only as wide as their label or widest number.
  doc.setFont("helvetica", "bold").setFontSize(fontSize);
  const fitWidth = (texts: string[]) => Math.max(...texts.map((text) => doc.getTextWidth(text))) + 2 * pad;
  const competitorsWidth = hasCompetitors ? fitWidth([COMPETITORS, ...days.flatMap((d) => d.rows.map((r) => r.competitors))]) : 0;
  const checkLabel = narrow ? "Chk" : "Check";
  const checkWidth = hasChecks ? fitWidth([checkLabel]) : 0;
  const eventWidth = tableWidth - 2 * timeWidth - competitorsWidth - checkWidth;
  const cellWidths = [eventWidth, timeWidth, timeWidth, ...(hasCompetitors ? [competitorsWidth] : []), ...(hasChecks ? [checkWidth] : [])];

  let left = MARGIN;
  let y = MARGIN;

  const font = (style: "normal" | "bold" | "bolditalic", size: number) => {
    doc.setFont("helvetica", style).setFontSize(size).setTextColor(...BLACK);
  };
  const wrap = (text: string, width: number): string[] => doc.splitTextToSize(text, width);
  const drawLines = (lines: string[], x: number, baseline: number) => lines.forEach((line, i) => doc.text(line, x, baseline + i * lineHeight));

  const goToPage = (page: number) => {
    while (doc.getNumberOfPages() < page) doc.addPage("a4", "landscape");
    doc.setPage(page);
    y = MARGIN;
  };

  // Filled, bordered cells; the text goes on top.
  const drawCells = (height: number, fill: Color) => {
    doc.setFillColor(...fill).setDrawColor(...LINE).setLineWidth(0.15);
    let x = left;
    for (const width of cellWidths) {
      doc.rect(x, y, width, height, "FD");
      x += width;
    }
  };
  const drawValues = (values: string[], baseline: number) => {
    let x = left + eventWidth;
    values.forEach((value, i) => {
      const width = cellWidths[i + 1];
      doc.text(value, x + width / 2, baseline, { align: "center" });
      x += width;
    });
  };

  // An empty box to tick by hand on paper, centred in the last column.
  const drawCheckbox = () => {
    const size = 3.2 * scale;
    const x = left + tableWidth - (checkWidth + size) / 2;
    doc.setFillColor(...WHITE).setDrawColor(...BLACK).setLineWidth(0.25);
    doc.rect(x, y + (rowHeight - size) / 2, size, size, "FD");
  };

  const drawDayHeader = (label: string) => {
    font("bold", 12);
    doc.text(pdfText(label), left, y + 4);
    y += 6.5;
    drawCells(rowHeight, HEADER);
    font("bold", fontSize);
    doc.text("Event", left + pad, y + lineHeight);
    drawValues(["Start", "End", ...(hasCompetitors ? [COMPETITORS] : []), ...(hasChecks ? [checkLabel] : [])], y + lineHeight);
    y += rowHeight;
  };

  const drawRow = (row: TimetableRow, striped: boolean, startNextPage: () => void) => {
    // Wrap the text first, to know the row's height before placing it.
    const width = eventWidth - 2 * pad;
    const style = row.isOther ? "bolditalic" : "normal";
    font(style, fontSize);
    const name = wrap(pdfText(row.name), width);
    const nameEnd = doc.getTextWidth(name.at(-1) ?? "") + 2.5 * scale;
    font("normal", roomSize);
    const roomText = pdfText(row.rooms);
    // Rooms follow the name on its line if there is space, otherwise they go below it.
    const inline = nameEnd + doc.getTextWidth(roomText) <= width;
    const rooms = roomText ? wrap(roomText, width) : [];
    const height = rowHeight + (name.length + (inline ? 0 : rooms.length) - 1) * lineHeight;
    if (y + height > BOTTOM) startNextPage();

    const x = left + pad;
    const baseline = y + lineHeight;
    drawCells(height, striped ? STRIPE : WHITE);
    font(style, fontSize);
    drawLines(name, x, baseline);
    drawValues([row.start, row.end, ...(hasCompetitors ? [row.competitors] : [])], baseline);
    if (hasChecks && !row.isOther) drawCheckbox();
    if (rooms.length) {
      font("normal", roomSize);
      if (inline) doc.text(rooms[0], x + nameEnd, baseline + (name.length - 1) * lineHeight);
      else drawLines(rooms, x, baseline + name.length * lineHeight);
    }
    y += height;
  };

  // Each set of days starts on a new page; a day too long for the page continues in its own column.
  let firstPage = 1;
  for (let i = 0; i < days.length; i += daysPerPage) {
    const pageDays = Array(copies).fill(days.slice(i, i + daysPerPage)).flat() as typeof days;
    pageDays.forEach(({ label, rows }, column) => {
      let page = firstPage;
      left = MARGIN + column * (tableWidth + GUTTER);
      goToPage(page);
      drawDayHeader(label);
      rows.forEach((row, index) =>
        drawRow(row, index % 2 === 1, () => {
          goToPage(++page);
          drawDayHeader(`${label} (continued)`);
        })
      );
    });
    firstPage = doc.getNumberOfPages() + 1;
  }
  return doc;
}
