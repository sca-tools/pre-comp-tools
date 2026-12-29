// Suggestions below a text field, in the look of the competition list. One list serves every field on the page.

import { $, h, normalize } from "./util";

export interface Suggestion {
  id: string;
  name: string;
}

const LIMIT = 6;
const MIN_WIDTH = 240; // px
const EDGE = 8; // px kept free beside the list

const list = $("suggest");
let input: HTMLInputElement | undefined; // the field it is open for
let active = -1;

// Names with a word starting with each typed word, in any order and without accents.
function matching(people: Suggestion[], typed: string) {
  const words = normalize(typed).split(/\s+/).filter(Boolean);
  return people.filter(({ name }) => {
    const parts = normalize(name).split(/[\s-]+/);
    return words.every((word) => word.split("-").every((piece) => parts.some((part) => part.startsWith(piece))));
  });
}

function close() {
  list.hidden = true;
  input?.setAttribute("aria-expanded", "false");
  input?.removeAttribute("aria-activedescendant");
  input = undefined;
}

// Below the field, or above it where a phone's keyboard or the screen's edge leaves no room.
function place() {
  if (!input) return;
  const field = input.getBoundingClientRect();
  const width = Math.max(field.width, MIN_WIDTH);
  list.style.width = `${width}px`;
  const screen = window.visualViewport;
  const top = screen?.offsetTop ?? 0;
  const bottom = top + (screen?.height ?? window.innerHeight);
  const above = field.bottom + list.offsetHeight > bottom && field.top - list.offsetHeight >= top;
  list.style.left = `${Math.max(EDGE, Math.min(field.left, document.documentElement.clientWidth - width - EDGE)) + window.scrollX}px`;
  list.style.top = `${(above ? field.top - list.offsetHeight : field.bottom) + window.scrollY}px`;
}

function activate(index: number) {
  active = index;
  [...list.children].forEach((option, i) => (option.ariaSelected = String(i === active)));
  if (active >= 0) input?.setAttribute("aria-activedescendant", list.children[active].id);
  else input?.removeAttribute("aria-activedescendant");
}

export function suggestPeople(field: HTMLInputElement, people: () => Suggestion[], pick: (person: Suggestion) => void) {
  for (const [name, value] of Object.entries({ role: "combobox", "aria-autocomplete": "list", "aria-controls": list.id, "aria-expanded": "false" })) field.setAttribute(name, value);

  const open = () => {
    const matches = matching(people(), field.value).slice(0, LIMIT);
    if (matches.length === 0) return close();
    input = field;
    list.replaceChildren(
      ...matches.map((person, i) =>
        h(
          "li",
          {
            id: `suggest-${i}`,
            role: "option",
            onclick: () => {
              close();
              pick(person);
            },
          },
          person.name
        )
      )
    );
    list.hidden = false;
    field.setAttribute("aria-expanded", "true");
    activate(-1);
    place();
  };

  field.addEventListener("input", () => (field.value.trim() ? open() : close()));
  field.addEventListener("blur", close);
  field.addEventListener("keydown", (e) => {
    const isOpen = input === field;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!isOpen) return open();
      // Past either end is the field itself.
      const count = list.children.length + 1;
      activate(((active + 1 + (e.key === "ArrowDown" ? 1 : -1) + count) % count) - 1);
    } else if (e.key === "Escape") close();
    else if (e.key === "Enter" && isOpen && active >= 0) {
      e.preventDefault();
      (list.children[active] as HTMLElement).click();
    }
  });
}

list.addEventListener("mousedown", (e) => e.preventDefault()); // the field keeps the focus, and a phone its keyboard
window.addEventListener("resize", place);
window.visualViewport?.addEventListener("resize", place);
