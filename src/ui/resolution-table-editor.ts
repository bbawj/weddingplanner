import { getActionItem, updateActionItem, type ActionItem } from "../store";
import type { ResolutionTable } from "../types";
import { h } from "./dom";
import { textField } from "./text-field";

// Plain <table> of inputs. Every edit writes the whole table back as one value.
// Edits read the *current* table from the store (not the render-time copy), because
// quiet text saves don't re-render, so the copy captured here can be stale.
export function renderTableEditor(item: ActionItem): HTMLElement {
  const t = item.resolutionTable;
  const edit = (fn: (cur: ResolutionTable) => ResolutionTable) =>
    updateActionItem(item.id, { resolutionTable: fn(getActionItem(item.id)!.resolutionTable) });
  const key = (k: string) => `${item.id}:tbl:${k}`;

  const head = h(
    "tr",
    {},
    ...t.columns.map((col, c) =>
      h(
        "th",
        {},
        h("div", { class: "th" }, h("input", {
          value: col,
          "data-key": key(`h${c}`),
          ...textField(key(`h${c}`), (v) => edit((cur) => ({ ...cur, columns: cur.columns.map((x, i) => (i === c ? v : x)) }))),
        }),
        t.columns.length > 1 &&
          h("button", {
            class: "icon",
            title: "Delete column",
            onClick: () => edit((cur) => ({ columns: cur.columns.filter((_, i) => i !== c), rows: cur.rows.map((r) => r.filter((_, i) => i !== c)) })),
          }, "×"),
      )),
    ),
    h("th", { class: "add-col" }, h("button", {
      class: "link",
      onClick: () => edit((cur) => ({ columns: [...cur.columns, `Column ${cur.columns.length + 1}`], rows: cur.rows.map((r) => [...r, ""]) })),
    }, "+ column")),
  );

  const body = t.rows.map((rowVals, r) =>
    h(
      "tr",
      {},
      ...rowVals.map((val, c) =>
        h("td", {}, h("input", {
          value: val,
          "data-key": key(`${r}:${c}`),
          ...textField(key(`${r}:${c}`), (v) =>
            edit((cur) => ({ ...cur, rows: cur.rows.map((row, i) => (i === r ? row.map((x, j) => (j === c ? v : x)) : row)) })),
          ),
        })),
      ),
      h("td", { class: "row-del" }, h("button", {
        class: "icon",
        title: "Delete row",
        onClick: () => edit((cur) => ({ ...cur, rows: cur.rows.filter((_, i) => i !== r) })),
      }, "×")),
    ),
  );

  return h(
    "div",
    { class: "table-editor" },
    h("table", {}, h("thead", {}, head), h("tbody", {}, ...body)),
    h("button", { class: "link", onClick: () => edit((cur) => ({ ...cur, rows: [...cur.rows, cur.columns.map(() => "")] })) }, "+ row"),
  );
}
