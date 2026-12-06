import { expect, type Page } from "@playwright/test";
import { bundleBuildTimeout } from "./tasks";

/** How the open tab stands with the household, which only all the cards show, as the app tells
 *  checks. */
function syncOf(page: Page) {
  return page.evaluate(() => window.foyerTest?.sync?.() ?? null);
}

/** Waits until the open tab is up to date with the household, which takes a while on the first
 *  visit, as Expo builds the app's bundle. */
export async function upToDate(page: Page, timeout = bundleBuildTimeout) {
  await expect.poll(async () => (await syncOf(page))?.status, { timeout }).toBe("up-to-date");
}

/** Waits until the household has saved every change the open tab made. */
export async function saved(page: Page) {
  await expect.poll(async () => (await syncOf(page))?.unsaved).toBe(0);
  await expect(page.getByText(/Couldn't save/)).toBeHidden();
}

/** Waits until the open tab holds changes the household hasn't saved yet. */
export async function notSavedYet(page: Page) {
  await expect.poll(async () => (await syncOf(page))?.unsaved ?? 0).toBeGreaterThan(0);
}

/** Waits until the open tab knows it's offline. */
export async function offline(page: Page, timeout?: number) {
  await expect.poll(async () => (await syncOf(page))?.status, { timeout }).toBe("offline");
}
