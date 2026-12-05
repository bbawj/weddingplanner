// The production build installs a service worker, so the app opens with no network.
import { expect, test } from "@playwright/test";

const APP = "http://localhost:4173/weddingplanner/";

test("opens offline after the first visit", async ({ page, context }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto(APP);
  await expect(page.locator(".grid")).toBeVisible({ timeout: 30_000 });
  const manifest = await page.evaluate(async () => (await fetch(document.querySelector<HTMLLinkElement>("link[rel=manifest]")!.href)).json());
  expect(manifest).toMatchObject({ display: "standalone", start_url: "./" });
  await page.waitForFunction(async () => (await navigator.serviceWorker.ready) && navigator.serviceWorker.controller !== null, null, {
    timeout: 30_000,
  });

  await context.setOffline(true);
  await page.reload();
  await expect(page.locator(".grid")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator(".chip").first()).toBeVisible();
  await expect(page.locator(".sync-btn")).toHaveText(/^● Offline · [A-Z2-9]{4}$/);
  expect(errors).toEqual([]);
});
