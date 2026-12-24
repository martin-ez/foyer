import { expect, type Page, test } from "@playwright/test";
import { oneViewport } from "../browser";
import { goTo, idOf, menuOf, titleOf, untilNothingMoves } from "../documents/new-app";
import { connectAtFakeGoogle, openAccount, readGoogleNow } from "../google-calendar";
import { saveScreenshot } from "../screenshot";
import { member, signIn } from "../sign-in";
import { notSavedYet, saved, upToDate } from "../sync-status";
import { bundleBuildTimeout, captureTask, openSpace, openSpaceOfItsOwn, taskRow } from "../tasks";
import { convert, takeStep } from "./steps";

const changesOverIn = 20_000;
const newAppsMenu = (page: Page) => page.getByRole("button", { name: "Open the menu" });

test.beforeEach(() => {
  test.setTimeout(2 * bundleBuildTimeout + 90_000);
});

test(
  "moves an open tab to the new app and back, and lists what it never sent",
  { tag: oneViewport },
  async ({ page, browser }, testInfo) => {
    const space = await openSpaceOfItsOwn(page);
    await captureTask(page, "Water the plants");
    await saved(page);

    await takeStep(page, "freeze");
    await expect(page.getByText(/^Foyer is moving to its new app/)).toBeVisible();
    await captureTask(page, "Buy milk");
    await notSavedYet(page);
    await saveScreenshot(page, testInfo, "switch-frozen");
    await convert(page);
    await takeStep(page, "switch");

    await expect(newAppsMenu(page)).toBeVisible({ timeout: bundleBuildTimeout });
    await expect(titleOf(page, space)).toBeVisible();
    await expect(page.getByRole("link", { name: "Water the plants" })).toBeVisible();
    await expect(page).not.toHaveURL(/\/new/);
    await goTo(page, "Today");
    await expect(page).toHaveURL("/today");
    const row = page.getByRole("link", { name: "1 change wasn’t sent before the switch" });
    await untilNothingMoves(page);
    await saveScreenshot(page, testInfo, "switch-today");
    await row.click();
    await expect(titleOf(page, "Not sent")).toBeVisible();
    await expect(page.getByRole("listitem")).toContainText(["Adding “Buy milk”"]);
    await untilNothingMoves(page);
    await saveScreenshot(page, testInfo, "switch-not-sent");
    await page.getByRole("button", { name: "Tick Adding “Buy milk”" }).click();
    await page.goBack();
    await expect(titleOf(page, "Today")).toBeVisible();
    await expect(row).toBeHidden();
    await page.reload();
    await expect(titleOf(page, "Today")).toBeVisible();
    await expect(row).toBeHidden();

    const another = await browser.newContext(testInfo.project.use);
    const opened = await another.newPage();
    await signIn(opened, member);
    await expect(newAppsMenu(opened)).toBeVisible({ timeout: bundleBuildTimeout });
    await opened.goto("/calendar");
    await expect(titleOf(opened, "Today")).toBeVisible();
    await expect(opened).toHaveURL("/today");
    await newAppsMenu(opened).click();
    await menuOf(opened).getByRole("button", { name: "Calendar" }).click();
    await expect(opened).toHaveURL("/calendar");
    await opened.reload();
    await expect(newAppsMenu(opened)).toBeVisible();
    await expect(opened).toHaveURL("/calendar");
    await opened.goBack();
    await expect(titleOf(opened, "Today")).toBeVisible();
    await another.close();

    await takeStep(page, "go-back");
    await upToDate(page, changesOverIn);
    await openSpace(page, space);
    await expect(taskRow(page, "Water the plants")).toBeVisible();
    await expect(taskRow(page, "Buy milk")).toBeHidden();
  },
);

test(
  "turns on Google Calendar after the switch for who had it, and goes back to today's calendars",
  { tag: oneViewport },
  async ({ page }, testInfo) => {
    const space = await openSpaceOfItsOwn(page);
    const todays = { name: new RegExp(space) };
    const foyers = { name: `Foyer (dev:${member})`, exact: true };
    await captureTask(page, "Water the plants");
    await saved(page);
    await connectAtFakeGoogle(page, /^Continue as /);
    await inGoogle(page, async (google) => {
      const calendar = google.getByRole("region", todays);
      await calendar.getByLabel("Title", { exact: true }).fill("Dentist");
      const day = new Date(Date.now() + 24 * 60 * 60_000).toISOString().slice(0, 10);
      await calendar.getByLabel("Starts").fill(`${day}T10:00:00Z`);
      await calendar.getByLabel("Ends").fill(`${day}T11:00:00Z`);
      await calendar.getByRole("button", { name: "Add event" }).click();
      await calendar.getByLabel("New description of Dentist").fill("Second floor");
      await calendar.getByRole("button", { name: "Change description" }).click();
    });
    await readGoogleNow(page);
    await takeStep(page, "freeze");
    await convert(page);
    await takeStep(page, "switch");
    await expect(newAppsMenu(page)).toBeVisible({ timeout: bundleBuildTimeout });

    await takeStep(page, "google");

    await goTo(page, "Settings");
    const theSwitch = page.getByRole("switch", { name: "Google Calendar" });
    await expect(theSwitch).toBeChecked();
    await theSwitch.scrollIntoViewIfNeeded();
    await untilNothingMoves(page);
    await saveScreenshot(page, testInfo, "switch-google-on");
    await page.goto(`/${await idOf(page, "Dentist")}`);
    await expect(page.getByRole("note")).toContainText("Second floor");
    await untilNothingMoves(page);
    await saveScreenshot(page, testInfo, "switch-google-event");
    await inGoogle(page, async (google) => {
      for (const calendar of [todays, foyers]) {
        await expect(google.getByRole("region", calendar)).toContainText("Dentist");
      }
      await saveScreenshot(google, testInfo, "switch-google-calendars");
    });

    await takeStep(page, "go-back");

    await upToDate(page, changesOverIn);
    await openAccount(page);
    await expect(page.getByText("Google Calendar: Connected")).toBeVisible();
    await inGoogle(page, async (google) => {
      await expect(google.getByRole("region", todays)).toContainText("Dentist");
      await expect(google.getByRole("region", foyers)).toHaveCount(0);
    });
  },
);

test("sends what was changed while today's Foyer was frozen once it's unfrozen", {
  tag: oneViewport,
}, async ({ page }) => {
  await openSpaceOfItsOwn(page);
  await takeStep(page, "freeze");
  await captureTask(page, "Buy milk");
  await notSavedYet(page);

  await takeStep(page, "unfreeze");

  await upToDate(page, changesOverIn);
  await saved(page);
  await expect(page.getByText(/^Foyer is moving to its new app/)).toBeHidden();
});

async function inGoogle(page: Page, act: (google: Page) => Promise<void>) {
  const google = await page.context().newPage();
  await google.goto("/auth/dev/google/calendar");
  await act(google);
  await google.close();
}
