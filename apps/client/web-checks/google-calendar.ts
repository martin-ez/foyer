import { expect, type Locator, type Page } from "@playwright/test";
import { allCardsHeading, showAllCards } from "./moving";
import { upToDate } from "./sync-status";

/** The account menu, among all the cards. */
export function accountMenu(page: Page): Locator {
  return page.getByRole("dialog", { name: "Account" });
}

/** The member's chip among all the cards, which opens the account menu, whatever it says beside
 *  "Account". */
export function accountButton(page: Page): Locator {
  return page.getByRole("button", { name: /^Account(, .+)?$/ });
}

/** Opens the account menu, going out to all the cards first unless they're shown. */
export async function openAccount(page: Page) {
  if ((await allCardsHeading(page).count()) === 0) await showAllCards(page);
  const account = accountButton(page);
  if ((await account.getAttribute("aria-expanded")) !== "true") await account.click();
  await expect(accountMenu(page)).toBeVisible();
}

/** Connects Google Calendar at the fake Google, from the account menu, choosing the link that
 *  matches `choice`, and waits until the household is up to date again, back in the view it left
 *  from. */
export async function connectAtFakeGoogle(page: Page, choice: RegExp) {
  await openAccount(page);
  await accountMenu(page)
    .getByRole("button", { name: "Connect Google Calendar", exact: true })
    .click();
  await expect(page.getByRole("heading", { name: "Fake Google" })).toBeVisible();
  await page.getByRole("link", { name: choice }).click();
  await upToDate(page);
}

/** Reloads the app, so the household reads Google as the device connects again, instead of within
 *  the minute it otherwise waits, and waits until the device is up to date. */
export async function readGoogleNow(page: Page) {
  await page.reload();
  await upToDate(page);
}
