import { ACTORS, type ActorCategory } from "../types";
import {
  addEvent,
  categories,
  events,
  eventsStartingAt,
  itemsForEvent,
  sections,
  timeBlocks,
  type TimelineEvent,
} from "../store";
import { h } from "./dom";
import { installHint } from "./install-hint";
import { syncButton } from "./owner-panel";

const categoryColor = new Map(categories.map((c) => [c.label, c.color]));
const blockById = new Map(timeBlocks.map((t) => [t.id, t]));

export function colorFor(category: string | null): string {
  return (category && categoryColor.get(category)) || "#f3f3f1";
}

// "4:30–5:00am" + "6:30–7:00am" -> "4:30–7:00am"
export function timeRange(e: TimelineEvent): string {
  const start = blockById.get(e.startTimeBlockId)!.label;
  const end = blockById.get(e.endTimeBlockId)!.label;
  return start === end ? start : `${start.split("–")[0]}–${end.split("–")[1] ?? end}`;
}

function chip(e: TimelineEvent, onOpen: (id: string) => void, style = ""): HTMLElement {
  const dayOf = itemsForEvent(e.id, "day_of");
  const openPrep = itemsForEvent(e.id, "prep").filter((a) => a.status === "open").length;
  const done = dayOf.filter((a) => a.status === "resolved").length;
  return h(
    "button",
    {
      class: `chip${e.isFiller ? " filler" : ""}${dayOf.length && done === dayOf.length ? " complete" : ""}`,
      style: `${style};--chip:${colorFor(e.category)}`,
      title: e.category ?? "",
      onClick: () => onOpen(e.id),
    },
    h(
      "span",
      { class: "chip-text" },
      ...(e.description ? e.description.split("; ").map((line) => h("span", {}, line)) : [h("span", { class: "muted" }, "Untitled")]),
    ),
    h(
      "span",
      { class: "chip-meta" },
      openPrep > 0 && h("span", { class: "prep-dot", title: `${openPrep} open prep item(s)` }, `● ${openPrep} prep`),
      dayOf.length > 0 && h("span", { class: "badge" }, `${done}/${dayOf.length}`),
    ),
  );
}

export function renderTimeline(root: HTMLElement, onOpen: (eventId: string) => void, onShowPrep: () => void): void {
  // Phone: one actor column at a time, picked from a tab bar.
  const mobile = mobileQuery.matches;
  const cols = mobile ? ACTORS.filter((a) => a.key === mobileActor) : ACTORS;
  const colOf = (actor: ActorCategory) => cols.findIndex((a) => a.key === actor) + 2;

  const grid = h("div", { class: "grid", style: `--cols:${cols.length}` });

  grid.append(
    h("div", { class: "col-head corner" }, h("button", { class: "to-prep", title: "Show prep checklist", onClick: onShowPrep }, "Time ⇄ Prep")),
  );
  cols.forEach((a) => grid.append(h("div", { class: "col-head" }, a.label)));

  const order = (id: string) => blockById.get(id)!.sortOrder;
  const isSpan = (e: TimelineEvent) => e.startTimeBlockId !== e.endTimeBlockId;
  const spanning = events.filter((e) => isSpan(e) && colOf(e.actor) > 1);

  // Lay out multi-slot events per column. Overlapping ones form a cluster and get side-by-side
  // lanes (only reachable via sync conflicts). If any single-slot event sits inside a cluster's
  // range, it gets one extra lane on the right; otherwise spans leave a thin gutter for "+".
  const spanStyle = new Map<string, string>();
  const coveredPad = new Map<string, string>(); // `${blockId}|${actor}` -> left padding for slot content
  for (const { key: actor } of cols) {
    const spans = spanning
      .filter((e) => e.actor === actor)
      .sort((a, b) => order(a.startTimeBlockId) - order(b.startTimeBlockId) || a.id.localeCompare(b.id));
    for (let i = 0; i < spans.length; ) {
      const cluster = [spans[i]];
      const start = order(spans[i].startTimeBlockId);
      let end = order(spans[i].endTimeBlockId);
      for (i++; i < spans.length && order(spans[i].startTimeBlockId) <= end; i++) {
        cluster.push(spans[i]);
        end = Math.max(end, order(spans[i].endTimeBlockId));
      }
      const laneEnds: number[] = [];
      const lanes = cluster.map((s) => {
        let lane = laneEnds.findIndex((x) => x < order(s.startTimeBlockId));
        if (lane < 0) lane = laneEnds.push(0) - 1;
        laneEnds[lane] = order(s.endTimeBlockId);
        return lane;
      });
      const k = laneEnds.length;
      const hasSingles = events.some(
        (e) => e.actor === actor && !isSpan(e) && start <= order(e.startTimeBlockId) && order(e.startTimeBlockId) <= end,
      );
      const laneWidth = hasSingles ? `(100% / ${k + 1})` : `((100% - 30px) / ${k})`;
      cluster.forEach((s, j) =>
        spanStyle.set(s.id, `justify-self:start;margin:3px;width:calc(${laneWidth} - 6px);margin-left:calc(${lanes[j]} * ${laneWidth} + 3px)`),
      );
      for (const t of timeBlocks) {
        if (t.sortOrder >= start && t.sortOrder <= end) coveredPad.set(`${t.id}|${actor}`, hasSingles ? `calc(${k} * ${laneWidth} + 3px)` : "0");
      }
    }
  }

  // Assign a grid row to each section header and time block.
  const rowOf = new Map<string, number>();
  let row = 2;
  for (const s of sections) {
    grid.append(h("div", { class: "section-head", style: `grid-row:${row}` }, s.name));
    row++;
    for (const t of timeBlocks.filter((t) => t.sectionId === s.id)) {
      rowOf.set(t.id, row);
      grid.append(h("div", { class: "time", style: `grid-row:${row}` }, t.label));
      cols.forEach(({ key: actor }, i) => {
        const pad = coveredPad.get(`${t.id}|${actor}`);
        const singles = eventsStartingAt(t.id, actor).filter((e) => !isSpan(e));
        grid.append(
          h(
            "div",
            {
              // has-events: chips leave a right gutter for "+", so it never covers a chip.
              class: `cell slot${pad != null ? " covered" : ""}${singles.length ? " has-events" : ""}`,
              style: `grid-row:${row};grid-column:${i + 2}${pad ? `;padding-left:${pad}` : ""}`,
            },
            ...singles.map((e) => chip(e, onOpen)),
            h("button", {
              class: "slot-add",
              title: "Add event here",
              onClick: () => onOpen(addEvent(t.id, actor)),
            }, "+"),
          ),
        );
      });
      row++;
    }
  }

  // Multi-slot events sit directly on the grid, spanning their rows.
  for (const e of spanning) {
    grid.append(
      chip(e, onOpen, `grid-row:${rowOf.get(e.startTimeBlockId)}/${rowOf.get(e.endTimeBlockId)! + 1};grid-column:${colOf(e.actor)};${spanStyle.get(e.id)}`),
    );
  }

  const legend = h(
    "div",
    { class: "legend" },
    syncButton(),
    ...categories.map((c) => h("span", { class: "legend-item" }, h("i", { style: `background:${c.color}` }), c.label)),
  );

  const tabs =
    mobile &&
    h(
      "nav",
      { class: "actor-tabs" },
      h("button", { class: "prep-tab", onClick: onShowPrep }, "Prep ✓"),
      ...ACTORS.map((a) =>
        h("button", {
          class: a.key === mobileActor ? "on" : "",
          onClick: () => {
            // Rows differ in height per actor, so anchor on the time row at the top, not on pixels.
            const sc = root.querySelector<HTMLElement>(".grid-scroll")!;
            const top = sc.getBoundingClientRect().top;
            const anchor = [...sc.querySelectorAll<HTMLElement>(".time")].find((t) => t.getBoundingClientRect().bottom > top + 50);
            const offset = anchor ? anchor.getBoundingClientRect().top - top : 0;
            mobileActor = a.key;
            renderTimeline(root, onOpen, onShowPrep);
            const same = [...root.querySelectorAll<HTMLElement>(".time")].find((t) => t.textContent === anchor?.textContent);
            const sc2 = root.querySelector<HTMLElement>(".grid-scroll")!;
            if (same) sc2.scrollTop += same.getBoundingClientRect().top - sc2.getBoundingClientRect().top - offset;
          },
        }, a.label),
      ),
    );

  const scroll = root.querySelector(".grid-scroll");
  const tabScroll = root.querySelector(".actor-tabs")?.scrollLeft ?? 0;
  const pos = scroll ? [scroll.scrollLeft, scroll.scrollTop] : lastScroll; // lastScroll: returning from checklist
  const newScroll = h("div", { class: "grid-scroll", onScroll: () => (lastScroll = [newScroll.scrollLeft, newScroll.scrollTop]) }, tabs, grid);
  root.replaceChildren(...[installHint(), legend, newScroll].filter((x) => x != null));
  [newScroll.scrollLeft, newScroll.scrollTop] = pos;
  if (tabs) tabs.scrollLeft = tabScroll;
}

export const mobileQuery = matchMedia("(max-width: 700px)");
let mobileActor: ActorCategory = "bride";
let lastScroll = [0, 0];
