// Prep checklist: every prep action item, grouped by actor. Ticking an item asks who
// signed it off (in-page, not prompt()). Clicking a row opens its event at that item.
import { ACTORS } from "../types";
import { events, prepItems, updateActionItem, type ActionItem } from "../store";
import { h } from "./dom";
import { timeRange } from "./timeline-view";

let showDone = false;
let signingId: string | null = null; // item whose sign-off form is open
let signerDraft = "";
let lastSigner = "";

export function renderChecklist(root: HTMLElement, onOpen: (eventId: string, itemId: string) => void, onBack: () => void): void {
  const rerender = () => renderChecklist(root, onOpen, onBack);
  const eventById = new Map(events.map((e) => [e.id, e]));
  const all = prepItems();
  const open = all.filter((a) => a.status === "open").length;

  const startSignOff = (a: ActionItem) => {
    signingId = a.id;
    signerDraft = a.signedOffBy || lastSigner;
    rerender();
  };
  const finishSignOff = (a: ActionItem) => {
    const name = signerDraft.trim();
    if (!name) return;
    lastSigner = name;
    signingId = null;
    updateActionItem(a.id, { status: "resolved", signedOffBy: name }); // store notify re-renders
  };

  const row = (a: ActionItem) => {
    const e = eventById.get(a.eventId)!;
    const done = a.status === "resolved";
    const signing = signingId === a.id;
    const hasNotes = a.resolutionType === "text" ? a.resolutionText.trim() !== "" : a.resolutionTable.rows.some((r) => r.some(Boolean));

    return h(
      "li",
      { class: `check-row${done ? " done" : ""}${signing ? " signing" : ""}` },
      h("input", {
        type: "checkbox",
        checked: done || signing,
        "aria-label": done ? "Mark open" : "Mark done",
        onChange: () => {
          if (done) updateActionItem(a.id, { status: "open" });
          else if (signing) {
            signingId = null;
            rerender();
          } else startSignOff(a);
        },
      }),
      h(
        "button",
        { class: "check-body", onClick: () => onOpen(a.eventId, a.id) },
        h("span", { class: "check-text" }, a.text || h("span", { class: "muted" }, "Untitled item")),
        h(
          "span",
          { class: "check-context" },
          `${e.description.split("; ")[0] || "Untitled event"} · ${timeRange(e)}`,
          hasNotes && h("span", { class: "tag" }, a.resolutionType === "table" ? "▦ table" : "✎ notes"),
        ),
        done && a.resolvedAt && h("span", { class: "check-signed" }, `Signed off by ${a.signedOffBy || "—"} · ${new Date(a.resolvedAt).toLocaleDateString()}`),
      ),
      signing &&
        h(
          "form",
          {
            class: "signoff-form",
            onSubmit: (ev: Event) => {
              ev.preventDefault();
              finishSignOff(a);
            },
          },
          h("label", { for: `signer-${a.id}` }, "Signed off by"),
          h("input", {
            id: `signer-${a.id}`,
            value: signerDraft,
            placeholder: "Name",
            autocomplete: "name",
            onInput: (ev: Event) => {
              signerDraft = (ev.target as HTMLInputElement).value;
              (ev.target as HTMLInputElement).form!.querySelector<HTMLButtonElement>("[type=submit]")!.disabled = !signerDraft.trim();
            },
          }),
          h("button", { class: "btn primary", type: "submit", disabled: !signerDraft.trim() }, "Mark done"),
          h("button", {
            class: "btn",
            type: "button",
            onClick: () => {
              signingId = null;
              rerender();
            },
          }, "Cancel"),
        ),
    );
  };

  const groups = ACTORS.map((actor) => {
    const items = all.filter((a) => eventById.get(a.eventId)!.actor === actor.key);
    if (!items.length) return null;
    const openItems = items.filter((a) => a.status === "open");
    const shown = showDone ? items : items.filter((a) => a.status === "open" || a.id === signingId);
    return h(
      "section",
      { class: "check-group" },
      h("h2", {}, actor.label, h("span", { class: "muted" }, openItems.length ? ` ${openItems.length} open` : " all done ✓")),
      shown.length > 0 && h("ul", {}, ...shown.map(row)),
    );
  }).filter(Boolean) as HTMLElement[];

  const header = h(
    "header",
    { class: "check-head" },
    h("button", { class: "back", onClick: onBack }, "← Timeline"),
    h("h1", {}, "Prep checklist"),
    h("span", { class: "check-count" }, `${open} open · ${all.length - open} done`),
    h(
      "label",
      { class: "toggle" },
      h("input", {
        type: "checkbox",
        checked: showDone,
        onChange: () => {
          showDone = !showDone;
          rerender();
        },
      }),
      "Show done",
    ),
  );

  const body = all.length
    ? groups
    : [
        h(
          "div",
          { class: "check-empty" },
          h("p", {}, "No prep items yet."),
          h("p", { class: "muted" }, "Open an event on the timeline and use “+ Add prep item” for anything that has to happen before the day."),
        ),
      ];

  const prev = root.querySelector(".check-scroll");
  const scrollTop = prev?.scrollTop ?? 0;
  const scroll = h("div", { class: "check-scroll" }, header, h("div", { class: "check-list" }, ...body));
  root.replaceChildren(scroll);
  scroll.scrollTop = scrollTop;
  if (signingId) root.querySelector<HTMLInputElement>(".signoff-form input")?.focus();
}
