// Step 4: data lives in Evolu (OPFS). Seeding happens once; edits and deletes survive reloads.
import { chromium, expect, test } from "@playwright/test";
import { openApp, snapshot, withStore } from "./helpers";

test("seeds once, keeps edits across reloads, no duplicates", async ({}, testInfo) => {
  // A real on-disk profile, so reloads read back from OPFS like a real device.
  const ctx = await chromium.launchPersistentContext(testInfo.outputPath("profile"), {
    channel: "chrome",
    baseURL: "http://localhost:5173",
    viewport: { width: 1500, height: 1000 },
  });
  const page = ctx.pages()[0];
  const errors = await openApp(page);

  const first = await snapshot(page);
  expect(first).toMatchObject({ sections: 5, timeBlocks: 23, events: 101, items: 152, resolved: [], prep: [] });

  // Typed through the UI (the debounced "quiet save" path).
  await page.locator("button.chip", { hasText: "Live saxophone" }).first().click();
  await page.locator(".phase-prep button.add").click();
  await page.keyboard.type("Prepare song list");
  await page.keyboard.press("Escape");

  await withStore(page, (s) => {
    const sax = s.events.find((e: any) => e.description.includes("Live saxophone"));
    s.updateEvent(sax.id, { description: sax.description + " (edited)" });
    const veil = s.events.find((e: any) => e.description.includes("7:40 Veiling"));
    const other = s.events.find((e: any) => e.id !== veil.id && s.itemsForEvent(e.id).length);
    s.updateActionItem(s.itemsForEvent(other.id)[0].id, { status: "resolved", signedOffBy: "Groom" });
    s.deleteEvent(veil.id); // has 2 day-of items, deleted with it
    s.updateEvent(s.addEvent(s.timeBlocks[3].id, "friends"), { description: "Added in test" });
  });
  await expect.poll(() => snapshot(page).then((s) => s.prep)).toEqual(["Prepare song list"]);
  const edited = await snapshot(page);
  expect(edited.events).toBe(101); // -1 deleted +1 added
  expect(edited.items).toBe(151); // +1 prep -2 from the deleted event
  expect(edited.resolved).toHaveLength(1);
  expect(edited.descriptions).toContain("Added in test");
  expect(edited.descriptions.some((d: string) => d.includes("7:40 Veiling"))).toBe(false);
  expect(edited.descriptions.some((d: string) => d.endsWith("(edited)"))).toBe(true);

  for (let i = 0; i < 2; i++) {
    await openApp(page);
    expect(await snapshot(page)).toEqual(edited);
  }
  expect(errors).toEqual([]);
  await ctx.close();
});
