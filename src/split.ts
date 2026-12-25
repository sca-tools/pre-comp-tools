// A list to pick from with the picked item's details: beside the list on wide screens, below the item on narrow ones.

import { h } from "./util";

export interface SplitItem {
  key: unknown; // what `state.open` is compared with
  head: HTMLElement[]; // content of the item's button
  tools?: HTMLElement[]; // shown below the button while the item is open
  detail: HTMLElement;
}

export interface SplitState {
  open?: unknown;
}

const wide = matchMedia("(min-width: 900px)");
const layouts = new Map<HTMLElement, () => void>();
wide.addEventListener("change", () => layouts.forEach((layout) => layout()));

export function renderSplit(list: HTMLElement, side: HTMLElement, items: SplitItem[], state: SplitState) {
  const rows = items.map((item) => {
    const button = h("button", { type: "button", className: "pick" }, ...item.head);
    const body = h("div", { className: "pick-body" });
    button.onclick = () => {
      // Only a narrow screen can close the open item: a wide one always shows something beside the list.
      state.open = state.open === item.key && !wide.matches ? undefined : item.key;
      layout();
    };
    return { item, button, body };
  });

  const isOpen = () => items.some((item) => item.key === state.open);
  const layout = () => {
    if (wide.matches && !isOpen()) state.open = items[0]?.key;
    side.replaceChildren();
    for (const { item, button, body } of rows) {
      const open = item.key === state.open;
      button.ariaExpanded = String(open);
      body.hidden = !open;
      body.replaceChildren(...(open ? [...(item.tools ?? []), ...(wide.matches ? [] : [item.detail])] : []));
      if (open && wide.matches) side.replaceChildren(item.detail);
    }
  };

  if (!isOpen()) state.open = items.length === 1 ? items[0].key : undefined;
  list.replaceChildren(h("ul", { className: "picks" }, ...rows.map(({ button, body }) => h("li", {}, button, body))));
  layouts.set(list, layout);
  layout();
}
