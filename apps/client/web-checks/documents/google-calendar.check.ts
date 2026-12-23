import { newAppAddress } from "@foyer/shared/documents";
import { expect, type Page, test } from "@playwright/test";
import { saveScreenshot } from "../screenshot";
import { member } from "../sign-in";
import {
  bundleBuildTimeout,
  goTo,
  menuOf,
  openAddressOf,
  openMenu,
  openNewApp,
  titleOf,
  untilNothingMoves,
} from "./new-app";

const account = `dev:${member}`;

test("Google Calendar turns on and off, with a person's other calendars and Google's description", async ({
  page,
}, testInfo) => {
  test.setTimeout(bundleBuildTimeout + 60_000);
  const theSwitch = page.getByRole("switch", { name: "Google Calendar" });
  const others = page.getByRole("link", { name: /^Other calendars/ });
  await openNewApp(page);
  await goTo(page, "Settings");
  await expect(theSwitch).toHaveCount(0);

  await page.goto("/auth/dev/allow-google-calendar");
  await expect(theSwitch).not.toBeChecked();
  await theSwitch.scrollIntoViewIfNeeded();
  await saveScreenshot(page, testInfo, "new-app-google-off");

  await theSwitch.click();
  await page.getByRole("link", { name: "Continue with another account" }).click();
  await expect(page.getByRole("alert")).toHaveText(/another Google account/);
  await expect(theSwitch).not.toBeChecked();
  await saveScreenshot(page, testInfo, "new-app-google-other-account");

  await theSwitch.click();
  await page.getByRole("link", { name: `Continue as ${account}`, exact: true }).click();
  await expect(theSwitch).toBeChecked();
  await expect(others).toContainText("0 of 0 shown");

  await inGoogle(page, async (google) => {
    for (const name of ["Ana’s work", "Football", "Holidays in Spain"]) {
      await google.getByLabel(`Name of a calendar for ${account}`).fill(name);
      await google.getByRole("button", { name: `Add a calendar to ${account}` }).click();
    }
    await expect(google.getByLabel("New title of Carol rehearsal")).toBeVisible();
  });
  await page.reload();
  await expect(others).toContainText("0 of 3 shown");
  await others.click();
  await expect(titleOf(page, "Other calendars")).toBeVisible();
  await page.getByRole("switch", { name: "Football" }).click();
  await expect(page.getByRole("switch", { name: "Football" })).toBeChecked();
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "new-app-other-calendars");
  await page.goBack();
  await expect(others).toContainText("1 of 3 shown");
  await untilNothingMoves(page);
  await theSwitch.scrollIntoViewIfNeeded();
  await saveScreenshot(page, testInfo, "new-app-google-on");

  await inGoogle(page, async (google) => {
    await google
      .getByLabel("New description of Carol rehearsal")
      .fill("Bring the blue folder. Doors open at 18:15.");
    await google
      .getByRole("listitem")
      .filter({ hasText: "Carol rehearsal" })
      .getByRole("button", { name: "Change description" })
      .click();
    await google.getByRole("button", { name: `Stop accepting ${account}'s access` }).click();
  });
  await page.reload();
  await expect(page.getByText("Google has stopped letting Foyer in")).toBeVisible();
  await expect(others).toHaveCount(0);
  await theSwitch.scrollIntoViewIfNeeded();
  await saveScreenshot(page, testInfo, "new-app-google-stopped");
  await openMenu(page);
  const gear = menuOf(page).getByRole("button", { name: /^Settings.*needs connecting again/ });
  await expect(gear).toBeVisible();
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "new-app-menu-google-stopped");
  await gear.click();
  await page.getByRole("button", { name: "Connect again" }).click();
  await page.getByRole("link", { name: `Continue as ${account}`, exact: true }).click();
  await expect(others).toContainText("1 of 3 shown");

  await openAddressOf(page, "Carol rehearsal");
  await expect(page.getByRole("note")).toContainText("Bring the blue folder.");
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "new-app-google-description");

  await page.goto(`${newAppAddress}/settings`);
  await theSwitch.click();
  await expect(theSwitch).not.toBeChecked();
  await expect(others).toHaveCount(0);
  await inGoogle(page, async (google) => {
    await expect(google.getByRole("region", { name: `Foyer (${account})` })).toHaveCount(0);
  });
});

async function inGoogle(page: Page, act: (google: Page) => Promise<void>) {
  const google = await page.context().newPage();
  await google.goto("/auth/dev/google/calendar");
  await act(google);
  await google.close();
}
