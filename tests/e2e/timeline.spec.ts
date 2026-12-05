// Timeline cards must be clickable everywhere: the slot's "+" must never sit on top of one
// (it used to, invisibly, so clicking a card added a second event instead of opening it).
import { expect, test, type Page } from "@playwright/test";
import { openApp, withStore } from "./helpers";

/** For every card on screen, which sample points land on something other than the card. */
const coveredPoints = (page: Page) =>
  page.evaluate(() => {
    const bad: string[] = [];
    for (const chip of document.querySelectorAll<HTMLElement>(".chip")) {
      const r = chip.getBoundingClientRect();
      if (r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) continue;
      const points: [string, number, number][] = [
        ["centre", r.left + r.width / 2, r.top + r.height / 2],
        ["bottom-left", r.left + 10, r.bottom - 8],
        ["bottom-middle", r.left + r.width / 2, r.bottom - 8],
        ["bottom-right", r.right - 10, r.bottom - 8],
      ];
      for (const [name, x, y] of points) {
        const hit = document.elementFromPoint(x, y);
        if (hit && hit.closest(".chip") !== chip) bad.push(`${chip.textContent?.slice(0, 20)} @${name}: ${hit.className}`);
      }
    }
    return bad;
  });

async function addOpenAndRecategorise(page: Page, actorCellIndex: number, tap: boolean) {
  const cell = page.locator(".cell.slot").nth(actorCellIndex);
  await cell.hover().catch(() => {});
  await cell.locator(".slot-add").click({ force: true });
  await page.keyboard.type("Click target test");
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog.modal[open]")).toHaveCount(0);

  // Open the new event by clicking/tapping the middle of its card, as a person would.
  const box = (await page.locator("button.chip", { hasText: "Click target test" }).boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  if (tap) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
  await expect(page.locator(".modal textarea").first()).toHaveValue("Click target test");

  await page.locator(".modal-meta select.pill").selectOption("Photography");
  await page.keyboard.press("Escape");
  await expect
    .poll(() => withStore(page, (s) => s.events.filter((e: any) => e.description === "Click target test").map((e: any) => e.category)))
    .toEqual(["Photography"]);
}

test("desktop: '+' never covers a card; reopening an event edits it, not a new one", async ({ page }) => {
  const errors = await openApp(page);
  expect(await coveredPoints(page)).toEqual([]);
  await addOpenAndRecategorise(page, 3 * 6 + 3, false); // Friends column, 4th slot
  expect(await coveredPoints(page)).toEqual([]);
  expect(errors).toEqual([]);
});

test.describe("phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test("'+' never covers a card; tapping a card opens it", async ({ page }) => {
    const errors = await openApp(page);
    expect(await coveredPoints(page)).toEqual([]);
    await page.locator(".actor-tabs button", { hasText: "Friends" }).click();
    await addOpenAndRecategorise(page, 3, true);
    expect(await coveredPoints(page)).toEqual([]);
    expect(errors).toEqual([]);
  });
});
