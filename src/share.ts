// The Share panel of the Assignments tab: the team's link with its QR code, and what needs the admin password.

import { loadMarks, loadOwnMarks, saveOwnMarks } from "./marks";
import { canShare, deleteTeam, hasEnded, joinTeam, leaveTeam, requestCode, teamLink, teamOf, TeamError } from "./team";
import { $, h, plural } from "./util";

const toggle = $<HTMLButtonElement>("as-share-toggle");
const panel = $("as-share");
const status = $("as-team");

let compId: string;
let shownCode: string | undefined; // that the panel was drawn for
let password = ""; // of this visit, to type it only once

export function initShare() {
  toggle.hidden = !canShare;
  toggle.onclick = () => showPanel(toggle.ariaPressed !== "true");
}

export function renderShare(id: string) {
  if (id !== compId) showPanel(false);
  compId = id;
  updateShare();
}

// The status line, and the panel if the link changed.
export function updateShare() {
  const text = statusText();
  if (status.textContent !== text) status.textContent = text;
  if (!panel.hidden && shownCode !== workingCode()) renderPanel();
}

function statusText() {
  const team = teamOf(compId);
  if (!team) return hasEnded(compId) ? "This team is no longer shared." : "";
  const waiting = team.waiting.size ? ` ${plural(team.waiting.size, "tap")} waiting to be sent.` : "";
  if (team.status === "replaced") return `The team link was replaced. Open the new one to continue.${waiting}`;
  if (team.status === "offline") return `No connection to the team.${waiting}`;
  return team.status === "connecting" ? "Connecting to the team…" : "Shared with the team.";
}

const workingCode = () => {
  const team = teamOf(compId);
  return team && team.status !== "replaced" ? team.code : undefined;
};

function showPanel(show: boolean) {
  panel.hidden = !show;
  toggle.ariaPressed = String(show);
  if (show) renderPanel();
}

function renderPanel() {
  shownCode = workingCode();
  if (shownCode) panel.replaceChildren(...linkView(teamLink(compId, shownCode)));
  else panel.replaceChildren(passwordForm("Get team link", "Whoever has the link can see and change the marks.", () => share(false)));
}

async function share(renew: boolean) {
  const id = compId;
  joinTeam(id, await requestCode(id, password, renew), loadOwnMarks(id));
}

async function stopSharing() {
  const id = compId;
  const marked = loadMarks(id).startingWith("");
  await deleteTeam(id, password);
  saveOwnMarks(id, marked);
  leaveTeam(id);
}

function linkView(link: string) {
  const field = h("input", { type: "text", readOnly: true, value: link, ariaLabel: "Team link", onfocus: () => field.select() });
  const copy = h("button", { type: "button", className: "primary" }, "Copy link");
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(link);
      copy.textContent = "Copied";
      setTimeout(() => (copy.textContent = "Copy link"), 2000);
    } catch {
      field.focus();
    }
  };
  const code = h("div", { className: "qr" });
  drawQr(code, link);

  const admin = h("div", { className: "share-admin" });
  const choose = (action: string, note: string, run: () => Promise<void>) => {
    admin.replaceChildren(passwordForm(action, note, run, showChoices));
    admin.querySelector("input")!.focus();
  };
  const showChoices = () =>
    admin.replaceChildren(
      h("button", { type: "button", className: "link", onclick: () => choose("Replace link", "The old link stops working. The marks stay.", () => share(true)) }, "Replace link"),
      h("button", { type: "button", className: "link", onclick: () => choose("Delete for everyone", "Deletes the link and the shared marks. This device keeps a copy.", stopSharing) }, "Stop sharing")
    );
  showChoices();
  return [code, h("div", { className: "share-link" }, field, copy, admin)];
}

function passwordForm(action: string, note: string, run: () => Promise<void>, cancel?: () => void) {
  const field = h("input", { type: "password", value: password, placeholder: "Admin password", ariaLabel: "Admin password", autocomplete: "current-password", required: true });
  const submit = h("button", { type: "submit", className: "primary" }, action);
  const error = h("p", { className: "error", role: "alert" });
  const onsubmit = async (e: Event) => {
    e.preventDefault();
    submit.disabled = true;
    error.textContent = "";
    password = field.value;
    try {
      await run();
      renderPanel();
    } catch (err) {
      const isWrong = err instanceof TeamError && err.status === 403;
      if (isWrong) password = "";
      error.textContent = isWrong ? "Wrong password." : "Couldn't reach the team server. Try again in a moment.";
      submit.disabled = false;
      field.select();
    }
  };
  return h(
    "form",
    { className: "share-form", onsubmit },
    h("p", { className: "muted" }, note),
    field,
    submit,
    cancel !== undefined && h("button", { type: "button", onclick: cancel }, "Cancel"),
    error
  );
}

// Black on white in dark mode too, as scanners expect.
async function drawQr(target: HTMLElement, text: string) {
  const { default: qrcode } = await import("qrcode-generator");
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  const size = qr.getModuleCount();
  const cells = Array.from({ length: size * size }, (_, i) => [i % size, Math.floor(i / size)]);
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", cells.filter(([x, y]) => qr.isDark(y, x)).map(([x, y]) => `M${x} ${y}h1v1h-1z`).join(""));
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  for (const [name, value] of Object.entries({ viewBox: `-4 -4 ${size + 8} ${size + 8}`, role: "img", "aria-label": "QR code of the team link", "shape-rendering": "crispEdges" })) svg.setAttribute(name, value);
  svg.append(path);
  target.replaceChildren(svg);
}
