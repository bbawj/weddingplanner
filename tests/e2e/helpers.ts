import { expect, type Page } from "@playwright/test";

/** Opens the app and waits for the timeline. Collects page errors into the returned array. */
export async function openApp(page: Page, path = "/"): Promise<string[]> {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(path);
  await expect(page.locator(".grid")).toBeVisible({ timeout: 30_000 });
  return errors;
}

/**
 * Runs `fn` in the page with the app's store module (the same instance the UI uses).
 * `fn` is serialized, so it can only use its arguments.
 */
export function withStore<R, A = undefined>(page: Page, fn: (store: any, arg: A) => R | Promise<R>, arg?: A): Promise<R> {
  return page.evaluate(
    async ({ src, arg }) => {
      // After a file edit, Vite serves the app's store as /src/store.ts?t=…; importing the plain
      // path would give a second, empty module instance. Use the URL the page actually loaded.
      const path =
        performance
          .getEntriesByType("resource")
          .map((e) => e.name)
          .filter((n) => new URL(n).pathname === "/src/store.ts")
          .pop() ?? "/src/store.ts";
      const store = await import(/* @vite-ignore */ path);
      return new Function("store", "arg", `return (${src})(store, arg)`)(store, arg);
    },
    { src: fn.toString(), arg },
  );
}

/** Snapshot of the store used to compare state across reloads. */
export const snapshot = (page: Page) =>
  withStore(page, (s) => {
    const items = s.events.flatMap((e: any) => s.itemsForEvent(e.id));
    return {
      sections: s.sections.length,
      timeBlocks: s.timeBlocks.length,
      events: s.events.length,
      items: items.length,
      descriptions: s.events.map((e: any) => e.description).sort(),
      resolved: items.filter((a: any) => a.status === "resolved").map((a: any) => `${a.text} / ${a.signedOffBy}`).sort(),
      prep: s.prepItems().map((a: any) => a.text).sort(),
    };
  });
