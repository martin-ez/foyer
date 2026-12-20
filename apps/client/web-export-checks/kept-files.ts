import { expect, type Page } from "@playwright/test";

const takeovers = "foyerChecksTakeovers";

/** Counts, in each page `page` opens from now on, the versions of the app that take over answering
 *  it from the files they keep: each version's service worker does, once it keeps them all. */
export async function countTakeovers(page: Page) {
  await page.addInitScript((name) => {
    let count = 0;
    navigator.serviceWorker?.addEventListener("controllerchange", () => {
      count += 1;
    });
    Object.defineProperty(window, name, { get: () => count });
  }, takeovers);
}

/** Waits until versions of the app have taken over the open page `times` times, as
 *  `countTakeovers` counts them: once its files are kept, and once more for each deploy since. */
export async function takenOver(page: Page, times = 1) {
  await expect
    .poll(() => page.evaluate((name) => Reflect.get(window, name) as number, takeovers), {
      message: `versions of the app have taken over the page ${times} times`,
      timeout: 30_000,
    })
    .toBe(times);
}

/** The scripts the open page started the app with, by their addresses, which say its version,
 *  leaving out the files the app loads as it opens views. */
export function scriptsInPage(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.scripts].flatMap((script) => (script.defer && script.getAttribute("src")) || []),
  );
}

/** Tells the open app it has come back into sight, as when someone switches back to it. */
export async function backIntoSight(page: Page) {
  await page.evaluate(() => {
    Reflect.deleteProperty(document, "visibilityState");
    Reflect.deleteProperty(document, "hidden");
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

/** Tells the open app it has gone out of sight, as when someone switches to another app, until
 *  `backIntoSight`. */
export async function outOfSight(page: Page) {
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    setTimeout(() => document.dispatchEvent(new Event("visibilitychange")));
  });
}
