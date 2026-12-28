// Tool tabs, kept in the URL hash.

import { $ } from "./util";

const TABS = ["overlaps", "attendance", "timetable", "assignments", "live"];
let onShow: (name: string) => void;
const tabButton = (name: string) => $(`tab-${name}`);

function showTab(requested: string) {
  const name = TABS.includes(requested) ? requested : TABS[0];
  for (const tab of TABS) {
    const selected = tab === name;
    tabButton(tab).ariaSelected = String(selected);
    tabButton(tab).tabIndex = selected ? 0 : -1;
    $(`panel-${tab}`).hidden = !selected;
  }
  onShow(name);
  const hash = name === TABS[0] ? "" : `#${name}`;
  if (location.hash !== hash) history.replaceState(null, "", `${location.pathname}${location.search}${hash}`);
}

// `shown` is called with the name of every tab that comes into view.
export function initTabs(shown: (name: string) => void) {
  onShow = shown;
  for (const tab of TABS) tabButton(tab).onclick = () => showTab(tab);
  // Arrow keys move between tabs, as in a native tab strip.
  $("tablist").onkeydown = (e) => {
    const i = TABS.findIndex((tab) => tabButton(tab) === document.activeElement);
    const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: TABS.length - 1 }[e.key];
    if (i < 0 || next === undefined) return;
    e.preventDefault();
    const tab = TABS[(next + TABS.length) % TABS.length];
    showTab(tab);
    tabButton(tab).focus();
  };
  const showFromHash = () => showTab(location.hash.slice(1));
  window.addEventListener("hashchange", showFromHash);
  showFromHash();
}
