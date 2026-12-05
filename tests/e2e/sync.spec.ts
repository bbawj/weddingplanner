// Step 5: two devices (separate on-disk Chrome profiles) syncing through Evolu's free relay,
// each via its own local proxy (relay-proxy.ts) so a test can take one device offline.
// Needs the internet and the relay: skip with `npm test -- --grep-invert @relay`.
import { chromium, expect, test, type Page, type TestInfo } from "@playwright/test";
import { openApp, snapshot, withStore } from "./helpers";
import { startRelayProxy, type RelayProxy } from "./relay-proxy";

const SYNC_TIMEOUT = 60_000;
const SYNCED = /^● Synced · [A-Z2-9]{4}$/;
const code = (d: Device) => d.page.locator(".sync-btn").textContent().then((t) => t!.split(" · ")[1]);

interface Device { page: Page; proxy: RelayProxy; close(): Promise<void> }

async function device(testInfo: TestInfo, name: string): Promise<Device> {
  const proxy = await startRelayProxy();
  const ctx = await chromium.launchPersistentContext(testInfo.outputPath(name), {
    channel: "chrome",
    baseURL: "http://localhost:5173",
    viewport: { width: 1500, height: 1000 },
  });
  const page = ctx.pages()[0];
  await openApp(page, `/?relay=${encodeURIComponent(proxy.url)}`);
  await expect(page.locator(".sync-btn")).toHaveText(SYNCED, { timeout: SYNC_TIMEOUT });
  return { page, proxy, close: async () => (await ctx.close(), await proxy.close()) };
}

async function wordsOf(d: Device): Promise<string> {
  await d.page.locator(".sync-btn").click();
  await d.page.getByRole("button", { name: "Show this planner's 24 words" }).click();
  const words = await d.page.locator(".owner-panel textarea.words[readonly]").inputValue();
  await d.page.getByRole("button", { name: "Close" }).click();
  expect(words.split(" ")).toHaveLength(24);
  return words;
}

/** Links `d` to the planner behind `words` through the panel; the page reloads. */
async function link(d: Device, words: string): Promise<void> {
  await d.page.locator(".sync-btn").click();
  await d.page.locator(".owner-panel textarea[placeholder^='Paste']").fill(words.toUpperCase().replace(/ /g, "  \n")); // sloppy paste
  await d.page.locator(".owner-panel .link-device").click();
  const reload = d.page.waitForEvent("load");
  await d.page.locator("dialog.confirm:not(.owner-panel)[open] .primary").click();
  await reload;
  await expect(d.page.locator(".grid")).toBeVisible({ timeout: 30_000 });
}

/** A edits seeded data, then B (a fresh device that seeded its own planner) links to A's. */
async function linkedPair(testInfo: TestInfo) {
  const a = await device(testInfo, "A");
  await withStore(a.page, (s) => {
    const sax = s.events.find((e: any) => e.description.includes("Live saxophone"));
    s.updateEvent(sax.id, { description: sax.description + " (edited on A)" });
    const other = s.events.find((e: any) => s.itemsForEvent(e.id).length);
    s.updateActionItem(s.itemsForEvent(other.id)[0].id, { status: "resolved", signedOffBy: "Groom" });
    s.deleteEvent(s.events.find((e: any) => e.description.includes("7:40 Veiling")).id);
    s.updateActionItem(s.addActionItem(sax.id, "prep"), { text: "Prepare song list" });
  });
  const b = await device(testInfo, "B");
  const [codeA, codeBefore] = [await code(a), await code(b)];
  expect(codeBefore).not.toBe(codeA); // B starts with a planner of its own
  await link(b, await wordsOf(a));
  await expect(b.page.locator(".sync-btn")).toHaveText(SYNCED, { timeout: SYNC_TIMEOUT });
  expect(await code(b)).toBe(codeA); // linked devices show the same planner code
  return { a, b };
}

test.describe("sync @relay", () => {
  test.setTimeout(240_000);

  test("a linked device gets A's edits and doesn't overwrite them with seed data", async ({}, testInfo) => {
    const { a, b } = await linkedPair(testInfo);
    const expected = await snapshot(a.page);
    expect(expected.events).toBe(100); // seed 101, minus the deleted event
    expect(expected.prep).toEqual(["Prepare song list"]);

    await expect.poll(() => snapshot(b.page), { timeout: SYNC_TIMEOUT }).toEqual(expected);
    // Give any stray writes from B time to reach A, then check A's edits survived.
    await a.page.waitForTimeout(5_000);
    expect(await snapshot(a.page)).toEqual(expected);
    expect(await snapshot(b.page)).toEqual(expected);

    // Both directions: an edit on B reaches A.
    // The status shows the upload: Syncing…, then Synced. (The button is re-created on redraws, so sample it.)
    await b.page.evaluate(() => {
      const w = window as unknown as { statuses: string[] };
      w.statuses = [];
      setInterval(() => {
        const s = document.querySelector(".sync-btn")?.className.replace("sync-btn ", "") ?? "";
        if (w.statuses.at(-1) !== s) w.statuses.push(s);
      }, 20);
    });
    await withStore(b.page, (s) => s.updateEvent(s.addEvent(s.timeBlocks[5].id, "friends"), { description: "Added on B" }));
    await expect.poll(() => b.page.evaluate(() => (window as unknown as { statuses: string[] }).statuses), { timeout: SYNC_TIMEOUT }).toEqual(["synced", "syncing", "synced"]);
    await expect
      .poll(() => snapshot(a.page).then((s) => s.descriptions.includes("Added on B")), { timeout: SYNC_TIMEOUT })
      .toBe(true);
    await a.close();
    await b.close();
  });

  test("edits made offline survive a reload and sync after reconnecting", async ({}, testInfo) => {
    const { a, b } = await linkedPair(testInfo);
    await expect.poll(() => snapshot(b.page).then((s) => s.prep), { timeout: SYNC_TIMEOUT }).toEqual(["Prepare song list"]);

    b.proxy.setOnline(false);
    await expect(b.page.locator(".sync-btn")).toHaveText(/^● Offline · /, { timeout: SYNC_TIMEOUT });
    await withStore(b.page, (s) => s.updateEvent(s.addEvent(s.timeBlocks[6].id, "friends"), { description: "Written offline on B" }));

    await openApp(b.page, b.page.url()); // reload while offline: the edit is on the device
    expect((await snapshot(b.page)).descriptions).toContain("Written offline on B");
    await a.page.waitForTimeout(5_000);
    expect((await snapshot(a.page)).descriptions).not.toContain("Written offline on B");

    b.proxy.setOnline(true);
    await expect(b.page.locator(".sync-btn")).toHaveText(SYNCED, { timeout: 120_000 });
    await expect
      .poll(() => snapshot(a.page).then((s) => s.descriptions.includes("Written offline on B")), { timeout: SYNC_TIMEOUT })
      .toBe(true);
    await a.close();
    await b.close();
  });

  test("a remote change arriving while typing in the modal keeps the typed text", async ({}, testInfo) => {
    const { a, b } = await linkedPair(testInfo);
    await expect.poll(() => snapshot(b.page).then((s) => s.prep), { timeout: SYNC_TIMEOUT }).toEqual(["Prepare song list"]);

    await a.page.locator("button.chip", { hasText: "Live saxophone" }).first().click();
    await a.page.locator(".modal textarea").first().click();
    await a.page.keyboard.press("End");
    // B changes another field of the same event while A is typing.
    await withStore(b.page, (s) => s.updateEvent(s.events.find((e: any) => e.description.includes("Live saxophone")).id, { category: "Photography" }));
    const typed = " typed on A while B edits";
    for (const ch of typed) await a.page.keyboard.type(ch, { delay: 250 }); // ~6s, keeps the save pending

    await expect(a.page.locator(".modal-meta select.pill")).toHaveValue("Photography", { timeout: SYNC_TIMEOUT });
    await expect(a.page.locator(".modal textarea").first()).toHaveValue(/\(edited on A\) typed on A while B edits$/);
    await a.page.keyboard.press("Escape");
    await expect
      .poll(() => withStore(b.page, (s) => s.events.find((e: any) => e.description.includes("Live saxophone")).description), { timeout: SYNC_TIMEOUT })
      .toMatch(/typed on A while B edits$/);
    await a.close();
    await b.close();
  });
});
