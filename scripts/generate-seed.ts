// Parses "01 Master Timeline.html" (Google Sheets export) into src/seed/seed-data.json.
// Run with: npm run seed
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { parse } from "node-html-parser";
import { ACTORS, type SeedData } from "../src/types.ts";

const SRC = new URL("../01 Master Timeline.html", import.meta.url);
const OUT = new URL("../src/seed/seed-data.json", import.meta.url);
const FILLERS = new Set(["Rest", "Off duty", "Free & easy", "Enjoy married life ♡"]);
const TIME_RE = /^(\d{1,2}):(\d{2})\s*(am|pm)?/i;

const html = readFileSync(SRC, "utf8");
const root = parse(html);

// CSS class -> background color, from the export's <style> block.
const classColor = new Map<string, string>();
for (const m of html.matchAll(/\.(s\d+)\{[^}]*?background-color:(#[0-9a-f]{6})/gi)) {
  classColor.set(m[1], m[2].toLowerCase());
}
const colorOf = (cls: string) =>
  cls.split(/\s+/).map((c) => classColor.get(c)).find(Boolean) ?? "#ffffff";

// Cell text split into items on <br> and ";", empties dropped.
function items(cellHtml: string): string[] {
  const text = parse(cellHtml.replace(/<br\s*\/?>/gi, ";")).text;
  return text.split(";").map((s) => s.trim()).filter(Boolean);
}

// "4:00–4:30am": the start borrows the label's first am/pm if it has none of its own.
function startMinutes(label: string): number {
  const m = TIME_RE.exec(label)!;
  const meridiem = (m[3] ?? /(am|pm)/i.exec(label)![1]).toLowerCase();
  return (Number(m[1]) % 12 + (meridiem === "pm" ? 12 : 0)) * 60 + Number(m[2]);
}

const rows = root.querySelectorAll("tbody tr").map((tr) => ({
  n: tr.querySelector("th")!.text.trim(),
  cells: tr.querySelectorAll("td"),
}));

// Legend (column K): color -> label. Skip the white "Legend" header cell.
const colorLabel = new Map<string, string>();
for (const { cells } of rows) {
  const k = cells[10];
  const label = k?.text.trim();
  const color = k && colorOf(k.getAttribute("class") ?? "");
  if (label && color && color !== "#ffffff") colorLabel.set(color, label);
}

const seed: SeedData = {
  categories: [...colorLabel].map(([color, label]) => ({ label, color })),
  sections: [],
  timeBlocks: [],
  events: [],
  actionItems: [],
};

let sectionKey = "";
let open: (SeedData["events"][number] | null)[] = [];

for (const { n, cells } of rows.slice(1)) {
  const b = cells[1].text.trim();
  const actorCells = cells.slice(2, 8);

  if (!TIME_RE.test(b)) {
    if (b && actorCells.every((c) => !c.text.trim())) {
      sectionKey = `sec:R${n}`;
      seed.sections.push({ key: sectionKey, name: b, sortOrder: seed.sections.length });
      open = [];
    }
    continue;
  }

  const tbKey = `tb:R${n}`;
  seed.timeBlocks.push({
    key: tbKey,
    sectionKey,
    label: b,
    startMinutes: startMinutes(b),
    sortOrder: seed.timeBlocks.length,
  });

  actorCells.forEach((cell, i) => {
    const parts = items(cell.innerHTML);
    if (!parts.length) {
      open[i] = null;
      return;
    }
    const description = parts.join("; ");
    const prev = open[i];
    if (prev && prev.description === description) {
      prev.endTimeBlockKey = tbKey; // merge with the identical cell directly above
      return;
    }
    const isFiller = FILLERS.has(description);
    const evt = {
      key: `evt:R${n}:${ACTORS[i].key}`,
      startTimeBlockKey: tbKey,
      endTimeBlockKey: tbKey,
      actor: ACTORS[i].key,
      category: colorLabel.get(colorOf(cell.getAttribute("class") ?? "")) ?? null,
      description,
      isFiller,
    };
    seed.events.push(evt);
    open[i] = evt;
    if (!isFiller) {
      parts.forEach((text, j) =>
        seed.actionItems.push({ key: `ai:R${n}:${ACTORS[i].key}:${j}`, eventKey: evt.key, text, sortOrder: j }),
      );
    }
  });
}

mkdirSync(new URL(".", OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify(seed, null, 2) + "\n");
console.log(
  `sections=${seed.sections.length} timeBlocks=${seed.timeBlocks.length} ` +
    `events=${seed.events.length} actionItems=${seed.actionItems.length} categories=${seed.categories.length}`,
);
