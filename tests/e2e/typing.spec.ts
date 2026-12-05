// Text fields save after a pause, without redrawing the page mid-typing (incl. database echoes).
import { expect, test } from "@playwright/test";
import { openApp, withStore } from "./helpers";

test("typing causes no redraws until the pause, then saves", async ({ page }) => {
  const errors = await openApp(page);
  await page.locator("button.chip", { hasText: "Live saxophone" }).first().click();
  await page.evaluate(() => {
    const w = window as unknown as { redraws: number };
    w.redraws = 0;
    new MutationObserver(() => w.redraws++).observe(document.querySelector("#app")!, { childList: true });
  });
  const redraws = () => page.evaluate(() => (window as unknown as { redraws: number }).redraws);

  await page.locator(".modal textarea").first().click();
  await page.keyboard.press("End");
  await page.keyboard.type(" plus twenty chars!!", { delay: 60 });
  expect(await redraws()).toBe(0);

  await page.waitForTimeout(1500); // > 600ms pause, and time for the database write to echo back
  expect(await redraws()).toBe(1);

  await page.keyboard.press("Escape");
  await expect
    .poll(() => withStore(page, (s) => s.events.some((e: any) => e.description.endsWith("plus twenty chars!!"))))
    .toBe(true);
  expect(errors).toEqual([]);
});
