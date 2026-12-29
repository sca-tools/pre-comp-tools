// Small DOM and text helpers shared by all tools.

import type { jsPDF } from "jspdf";

export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

type Child = Node | string | false;

// Create an element; `false` children are skipped, so optional parts can be written as `cond && h(...)`.
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((c) => c !== false));
  return node;
}

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
export const normalize = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

// Clock time such as "09:30", in the given timezone or the browser's own.
export const clockTime = (time: number | Date, timeZone?: string) =>
  new Date(time).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone });

export function loadJson<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key)!) ?? fallback;
  } catch {
    return fallback;
  }
}

export function saveJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage is full or blocked: everything still works, it just isn't remembered.
  }
}

// Runs a download button. `build` imports its PDF module on demand: jsPDF is about 400 KB, so it is only fetched for a first PDF.
export async function savePdf(button: HTMLButtonElement, error: HTMLElement, filename: string, build: () => Promise<jsPDF>) {
  const label = button.textContent;
  button.disabled = true;
  button.textContent = "Preparing PDF…";
  error.textContent = "";
  try {
    (await build()).save(filename);
  } catch (err) {
    console.error(err);
    error.textContent = "Couldn't create the PDF. Check your connection, reload the page and try again.";
  } finally {
    button.disabled = false;
    button.textContent = label;
  }
}

export function saveFile(filename: string, type: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  h("a", { href: url, download: filename }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
