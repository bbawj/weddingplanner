// Checks the generated seed (src/seed/seed-data.json) against the source-sheet edge cases
// listed in the plan. Rerun `npm run seed` after changing the sheet, then `npm test`.
import assert from "node:assert/strict";
import { test } from "node:test";
import seedJson from "../../src/seed/seed-data.json" with { type: "json" };
import type { SeedData } from "../../src/types";

const seed = seedJson as SeedData;
const block = (key: string) => seed.timeBlocks.find((t) => t.key === key)!;
const event = (key: string) => seed.events.find((e) => e.key === key)!;
const items = (eventKey: string) => seed.actionItems.filter((a) => a.eventKey === eventKey).map((a) => a.text);
const span = (key: string) => {
  const e = event(key);
  return [block(e.startTimeBlockKey).label, block(e.endTimeBlockKey).label];
};

test("counts", () => {
  assert.equal(seed.sections.length, 5);
  assert.equal(seed.timeBlocks.length, 23);
  assert.deepEqual(
    seed.sections.map((s) => seed.timeBlocks.filter((t) => t.sectionKey === s.key).length),
    [10, 2, 4, 4, 3],
  );
  assert.equal(seed.events.length, 101);
  assert.equal(seed.actionItems.length, 152);
  assert.equal(seed.categories.length, 10);
});

test("start minutes: meridiem from the end time, 12pm is noon, 'onwards' has no end", () => {
  const minutes = Object.fromEntries(seed.timeBlocks.map((t) => [t.label, t.startMinutes]));
  assert.equal(minutes["4:00–4:30am"], 240);
  assert.equal(minutes["11:30am–12:00pm"], 690);
  assert.equal(minutes["12:00–12:30pm"], 720);
  assert.equal(minutes["1:00–1:30pm"], 780);
  assert.equal(minutes["3:00pm onwards"], 900);
  const sorted = seed.timeBlocks.map((t) => t.startMinutes);
  assert.deepEqual(sorted, [...sorted].sort((a, b) => a - b));
});

test("identical back-to-back cells merge into one spanning event", () => {
  assert.deepEqual(span("evt:R4:bride"), ["4:30–5:00am", "6:30–7:00am"]);
  assert.equal(event("evt:R4:bride").description, "Hair & makeup");
  assert.equal(seed.events.filter((e) => e.actor === "bride" && e.description === "Hair & makeup").length, 1);
});

test("fillers are events with no action items", () => {
  const rest = event("evt:R3:groom");
  assert.deepEqual(span("evt:R3:groom"), ["4:00–4:30am", "6:00–6:30am"]);
  assert.equal(rest.isFiller, true);
  assert.deepEqual(items("evt:R3:groom"), []);
  for (const e of seed.events.filter((e) => e.isFiller)) assert.deepEqual(items(e.key), [], e.key);
});

test("legend category and splitting on <br> and ';'", () => {
  assert.equal(event("evt:R10:bride").category, "Key Wedding Moments");
  assert.deepEqual(items("evt:R10:bride"), ["7:40 Veiling", "7:55 First look begins"]);
  assert.equal(items("evt:R8:vendors").length, 2); // "…; <br>…" yields no empty item
  assert.ok(seed.actionItems.every((a) => a.text.trim() !== ""));
});

test("every reference resolves", () => {
  const blocks = new Set(seed.timeBlocks.map((t) => t.key));
  const events = new Set(seed.events.map((e) => e.key));
  const cats = new Set(seed.categories.map((c) => c.label));
  for (const e of seed.events) {
    assert.ok(blocks.has(e.startTimeBlockKey) && blocks.has(e.endTimeBlockKey), e.key);
    assert.ok(e.category === null || cats.has(e.category), e.key);
  }
  for (const a of seed.actionItems) assert.ok(events.has(a.eventKey), a.key);
});
