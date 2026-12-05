import { ACTORS, type ActionItemPhase } from "../types";
import {
  addActionItem,
  allowedEndBlocks,
  attachmentsForEvent,
  categories,
  deleteEvent,
  events,
  itemsForEvent,
  subscribe,
  updateEvent,
} from "../store";
import { h } from "./dom";
import { renderActionItemRow } from "./action-item-row";
import { renderAttachments } from "./attachments";
import { colorFor, timeRange } from "./timeline-view";
import { flushPending, isQuietSave, textField } from "./text-field";
import { confirmDelete } from "./confirm";

const dialog = h("dialog", { class: "modal" });
document.body.append(dialog);

let currentId: string | null = null;
let pendingFocus: string | null = null;

dialog.addEventListener("close", () => {
  flushPending();
  // A new event closed without any content was a stray click: drop it.
  const e = events.find((x) => x.id === currentId);
  currentId = null;
  if (e && !e.description.trim() && !itemsForEvent(e.id).length && !attachmentsForEvent(e.id).length) deleteEvent(e.id);
});
dialog.addEventListener("click", (ev) => {
  if (ev.target === dialog) dialog.close(); // backdrop click
});
// Quiet saves (typing) skip re-rendering: the field already shows the text.
subscribe(() => currentId && !isQuietSave() && render());

/** Open an event; with `itemId`, scroll to that action item and highlight it. */
export function openEventModal(eventId: string, itemId?: string): void {
  currentId = eventId;
  const e = events.find((x) => x.id === eventId);
  if (e && !e.description) pendingFocus = "evt:desc";
  if (!dialog.open) dialog.showModal(); // before render: showModal moves focus itself
  render();
  const item = itemId && dialog.querySelector<HTMLElement>(`[data-item="${CSS.escape(itemId)}"]`);
  if (item) {
    item.scrollIntoView({ block: "center" });
    item.classList.add("flash");
    setTimeout(() => item.classList.remove("flash"), 1500);
  }
}

const valueOf = (ev: Event) => (ev.target as HTMLInputElement).value;

// Re-render the whole modal on every change, keeping focus/caret on the same field.
function render(): void {
  flushPending(); // typed-but-unsaved text would otherwise be replaced by the stored value
  const e = events.find((x) => x.id === currentId);
  if (!e) return void dialog.close();

  const active = document.activeElement as HTMLInputElement | null;
  const focusKey = pendingFocus ?? active?.dataset?.key;
  const caret = pendingFocus ? null : [active?.selectionStart, active?.selectionEnd];
  pendingFocus = null;

  const actor = ACTORS.find((a) => a.key === e.actor)!.label;
  const ends = allowedEndBlocks(e);

  const section = (phase: ActionItemPhase, title: string, hint: string) => {
    const items = itemsForEvent(e.id, phase);
    return h(
      "section",
      { class: `phase phase-${phase}` },
      h("h3", {}, title, h("span", { class: "muted" }, ` ${hint}`)),
      ...items.map(renderActionItemRow),
      items.length === 0 && h("p", { class: "muted empty" }, "None yet."),
      h("button", {
        class: "add",
        onClick: () => {
          pendingFocus = `${addActionItem(e.id, phase)}:text`;
          render();
        },
      }, `+ Add ${phase === "prep" ? "prep" : "day-of"} item`),
    );
  };

  dialog.replaceChildren(
    h(
      "header",
      { style: `--chip:${colorFor(e.category)}` },
      h(
        "div",
        { class: "modal-meta" },
        `${actor} · ${timeRange(e)} · ends `,
        h(
          "select",
          {
            title: ends.length === 1 ? "Can't extend: another event shares this slot, or the next slot is taken" : "",
            disabled: ends.length === 1,
            onChange: (ev: Event) => updateEvent(e.id, { endTimeBlockId: valueOf(ev) }),
          },
          ...ends.map((t) =>
            h("option", { value: t.id, selected: t.id === e.endTimeBlockId }, t.label.split("–")[1] ?? t.label),
          ),
        ),
        h(
          "select",
          { class: "pill", onChange: (ev: Event) => updateEvent(e.id, { category: valueOf(ev) || null }) },
          h("option", { value: "", selected: !e.category }, "No category"),
          ...categories.map((c) => h("option", { value: c.label, selected: c.label === e.category }, c.label)),
        ),
      ),
      h("textarea", {
        class: "title-input",
        rows: 1, // auto-grown to fit after render, below
        onKeydown: (ev: KeyboardEvent) => ev.key === "Enter" && ev.preventDefault(), // single logical line
        value: e.description,
        placeholder: "Event description (use ; to split lines)",
        "data-key": "evt:desc",
        ...textField("evt:desc", (v) => updateEvent(e.id, { description: v })),
      }),
      h("button", { class: "icon close", title: "Close", onClick: () => dialog.close() }, "×"),
    ),
    section("prep", "Prep", "— before the day"),
    section("day_of", "Day-of", "— on the day"),
    renderAttachments(e.id),
    h(
      "footer",
      {},
      h("button", {
        class: "danger",
        onClick: async () => {
          if (await confirmDelete(`Delete this event${e.description ? ` "${e.description}"` : ""} and all its action items?`)) deleteEvent(e.id);
        },
      }, "Delete event"),
    ),
  );

  const title = dialog.querySelector<HTMLTextAreaElement>(".title-input")!;
  const fit = () => {
    title.style.height = "auto";
    title.style.height = `${title.scrollHeight + title.offsetHeight - title.clientHeight}px`; // + borders
  };
  fit();
  title.addEventListener("input", fit);

  if (focusKey) {
    const el = dialog.querySelector<HTMLInputElement>(`[data-key="${CSS.escape(focusKey)}"]`);
    el?.focus();
    if (el && caret && caret[0] != null) el.setSelectionRange(caret[0], caret[1] ?? caret[0]);
  }
}
