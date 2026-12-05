// Prep checklist: grouping by actor, sign-off prompt, done filter, open-in-modal, delete confirm.
import { expect, test, type Page } from "@playwright/test";
import { openApp } from "./helpers";

async function addPrep(page: Page, chipText: string | RegExp, items: string[]) {
  await page.locator("button.chip", { hasText: chipText }).first().click();
  for (const t of items) {
    await page.locator(".phase-prep button.add").click();
    await page.keyboard.type(t);
  }
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog.modal[open]")).toHaveCount(0);
}

test("desktop checklist flow", async ({ page }) => {
  const errors = await openApp(page);

  await page.click(".to-prep");
  await expect(page.locator(".check-count")).toHaveText("0 open · 0 done");
  await page.click(".check-head .back");

  await addPrep(page, "Live saxophone", ["Prepare song list", "Confirm sax player's arrival time"]);
  await addPrep(page, /^Floral installation/, ["Finalise arch flowers with florist"]);
  await addPrep(page, "7:40 Veiling", ["Steam veil the night before"]);

  await page.click(".to-prep");
  await expect(page.locator(".check-count")).toHaveText("4 open · 0 done");
  await expect(page.locator(".check-group h2")).toHaveText(["Bride 1 open", "Vendors & Venue 2 open", "Florist 1 open"]);

  // Ticking prompts for a name; "Mark done" stays disabled until one is typed.
  await page.locator(".check-row", { hasText: "Prepare song list" }).locator("input[type=checkbox]").check();
  await expect(page.locator(".signoff-form [type=submit]")).toBeDisabled();
  await page.keyboard.type("Groom");
  await page.keyboard.press("Enter");
  await expect(page.locator(".check-count")).toHaveText("3 open · 1 done");
  await expect(page.locator(".check-row", { hasText: "Prepare song list" })).toHaveCount(0); // done hidden by default

  await page.locator(".toggle input").check();
  await expect(page.locator(".check-row.done .check-signed").first()).toContainText("Signed off by Groom");

  // Row opens the event modal at that item.
  await page.locator(".check-row", { hasText: "Finalise arch flowers" }).locator(".check-body").click();
  await expect(page.locator(".item.flash")).toHaveCount(1);

  // In-page delete confirm (native confirm() is blocked in some hosts).
  await page.locator(".item.flash button[title='Delete action item']").click();
  await expect(page.locator("dialog.confirm[open]")).toHaveCount(1);
  await page.locator("dialog.confirm .primary").click();
  await page.keyboard.press("Escape");
  await expect(page.locator(".check-count")).toHaveText("2 open · 1 done");

  expect(errors).toEqual([]);
});

test.describe("phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test("one actor at a time, prep tab, sign-off form", async ({ page }) => {
    const errors = await openApp(page);
    await expect(page.locator(".col-head:not(.corner)")).toHaveCount(1);

    await page.locator(".actor-tabs button", { hasText: "Vendors" }).click();
    await expect(page.locator(".col-head:not(.corner)")).toHaveText("Vendors & Venue");
    await addPrep(page, "Live saxophone", ["Confirm sax player's arrival time"]);

    await page.click(".prep-tab");
    await page.locator(".check-row", { hasText: "Confirm sax" }).locator("input[type=checkbox]").check();
    await expect(page.locator(".signoff-form")).toBeVisible();
    expect(errors).toEqual([]);
  });
});
