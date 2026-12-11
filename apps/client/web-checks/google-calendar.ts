import { expect, type Page } from "@playwright/test";
import { openCard } from "./moving";
import { upToDate } from "./sync-status";

/** Connects Google Calendar at the fake Google, from the Calendar's prompt unless the button is
 *  already shown, choosing the link that matches `choice`, and waits until the household is up to
 *  date again, back in the view it left from. */
export async function connectAtFakeGoogle(page: Page, choice: RegExp) {
  const connect = page.getByRole("button", { name: "Connect Google Calendar" });
  if (!(await connect.isVisible())) await openCard(page, "Calendar");
  await connect.click();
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
