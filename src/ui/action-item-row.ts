import { deleteActionItem, updateActionItem, type ActionItem } from "../store";
import { h } from "./dom";
import { textField } from "./text-field";
import { confirmDelete } from "./confirm";
import { renderTableEditor } from "./resolution-table-editor";

export function renderActionItemRow(item: ActionItem): HTMLElement {
  const resolved = item.status === "resolved";
  const key = (k: string) => `${item.id}:${k}`;

  const typeToggle = h(
    "div",
    { class: "segmented", role: "group", "aria-label": "Resolution type" },
    ...(["text", "table"] as const).map((t) =>
      h("button", {
        class: item.resolutionType === t ? "on" : "",
        onClick: () => updateActionItem(item.id, { resolutionType: t }),
      }, t === "text" ? "Text" : "Table"),
    ),
  );

  const resolution =
    item.resolutionType === "text"
      ? h("textarea", {
          class: "resolution-text",
          rows: 2,
          placeholder: "Notes / resolution…",
          value: item.resolutionText,
          "data-key": key("rtext"),
          ...textField(key("rtext"), (v) => updateActionItem(item.id, { resolutionText: v })),
        })
      : renderTableEditor(item);

  return h(
    "div",
    { class: `item${resolved ? " resolved" : ""}`, "data-item": item.id },
    h(
      "div",
      { class: "item-main" },
      h("input", {
        type: "checkbox",
        checked: resolved,
        title: resolved ? "Mark open" : "Mark resolved",
        onChange: () => updateActionItem(item.id, { status: resolved ? "open" : "resolved" }),
      }),
      h("input", {
        class: "item-text",
        value: item.text,
        placeholder: "Action item…",
        "data-key": key("text"),
        ...textField(key("text"), (v) => updateActionItem(item.id, { text: v })),
      }),
      typeToggle,
      h("button", {
        class: "icon",
        title: "Delete action item",
        onClick: async () => {
          if (!item.text || (await confirmDelete(`Delete "${item.text}"?`))) deleteActionItem(item.id);
        },
      }, "×"),
    ),
    resolution,
    resolved &&
      h(
        "div",
        { class: "signoff" },
        h("label", {}, "Signed off by ", h("input", {
          value: item.signedOffBy,
          "data-key": key("signoff"),
          ...textField(key("signoff"), (v) => updateActionItem(item.id, { signedOffBy: v })),
        })),
        item.resolvedAt && h("span", { class: "muted" }, `Resolved ${new Date(item.resolvedAt).toLocaleString()}`),
      ),
  );
}
