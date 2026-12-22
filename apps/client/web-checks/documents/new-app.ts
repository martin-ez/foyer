import { newAppAddress } from "@foyer/shared/documents";
import { expect, type Page } from "@playwright/test";
import { member, signIn } from "../sign-in";

/** How long Expo's server may take to build the new app the first time a check asks for it. */
export const bundleBuildTimeout = 120_000;

/** Signs in and opens the new app, on Today. */
export async function openNewApp(page: Page) {
  await signIn(page, member, newAppAddress);
  await expect(titleOf(page, "Today")).toBeVisible({ timeout: bundleBuildTimeout });
}

/** The title of the page someone is on. */
export function titleOf(page: Page, name: string) {
  return page.getByRole("heading", { level: 1, name, exact: true });
}

/** The row of the item `name` on the page someone is on. */
export function rowOf(page: Page, name: string) {
  return page.getByRole("link", { name }).first();
}

/** Opens the menu. */
export async function openMenu(page: Page) {
  await page.getByRole("button", { name: "Open the menu" }).click();
  await expect(menuOf(page)).toBeVisible();
}

/** The menu, once it's open. */
export function menuOf(page: Page) {
  return page.getByRole("navigation", { name: "Menu" });
}

/** Goes to a place by the menu. */
export async function goTo(page: Page, name: string) {
  await openMenu(page);
  await menuOf(page).getByRole("button", { name }).click();
  await expect(titleOf(page, name)).toBeVisible();
}

/** Waits until nothing on the page moves. */
export async function untilNothingMoves(page: Page) {
  await page.waitForFunction(
    () => !document.getAnimations().some(({ playState }) => playState === "running"),
  );
}
