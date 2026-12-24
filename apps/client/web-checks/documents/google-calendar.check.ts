import { expect, type Page, test } from "@playwright/test";
import { oneViewport } from "../browser";
import { saveScreenshot } from "../screenshot";
import { member, signIn } from "../sign-in";
import {
  bundleBuildTimeout,
  fingerOn,
  goTo,
  menuOf,
  openAddress,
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
  const theSwitch = switchOf(page, "Google Calendar");
  const others = othersRow(page);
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
  await continueAtGoogle(page);
  await expect(theSwitch).toBeChecked();
  await expect(others).toContainText("0 of 0 shown");

  await addCalendars(page, "Ana’s work", "Football", "Holidays in Spain");
  await inGoogle(page, async (google) => {
    await expect(google.getByLabel("New title of Carol rehearsal")).toBeVisible();
  });
  await page.reload();
  await expect(others).toContainText("0 of 3 shown");
  await others.click();
  await expect(titleOf(page, "Other calendars")).toBeVisible();
  await switchOf(page, "Football").click();
  await expect(switchOf(page, "Football")).toBeChecked();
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
  await continueAtGoogle(page);
  await expect(others).toContainText("1 of 3 shown");

  await openAddressOf(page, "Carol rehearsal");
  await expect(page.getByRole("note")).toContainText("Bring the blue folder.");
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "new-app-google-description");

  await page.goto("/settings");
  await theSwitch.click();
  await expect(theSwitch).not.toBeChecked();
  await expect(others).toHaveCount(0);
  await inGoogle(page, async (google) => {
    await expect(google.getByRole("region", { name: `Foyer (${account})` })).toHaveCount(0);
    await google.getByRole("button", { name: "Refuse new calendars" }).click();
    await expect(google.getByRole("button", { name: "Make new calendars" })).toBeVisible();
  });

  await theSwitch.click();
  await continueAtGoogle(page);
  await expect(page.getByRole("alert")).toHaveText(
    "Google hasn’t let Foyer make its calendar yet. Foyer keeps trying.",
  );
  await expect(theSwitch).toBeChecked();
  await expect(others).toContainText("0 of 3 shown");
  await untilNothingMoves(page);
  await theSwitch.scrollIntoViewIfNeeded();
  await saveScreenshot(page, testInfo, "new-app-google-refused");
  await openMenu(page);
  await expect(menuOf(page).getByRole("button", { name: "Settings", exact: true })).toBeVisible();
});

test("the calendar shows events from other Google calendars, only to read", async ({
  page,
}, testInfo) => {
  test.setTimeout(bundleBuildTimeout + 60_000);
  const { iso, title, longDay } = tomorrow();
  await openNewApp(page);
  await page.goto("/auth/dev/allow-google-calendar");
  await switchOf(page, "Google Calendar").click();
  await continueAtGoogle(page);
  await expect(othersRow(page)).toContainText("0 of 0 shown");
  await addCalendars(page, "Ana’s work");
  await inGoogle(page, async (google) => {
    await addEvent(google, "Office closed", iso, dayAfter(iso, 3));
    await addEvent(google, "Call with Lisbon", `${iso}T13:30:00Z`, `${iso}T14:30:00Z`);
  });
  await page.goto("/other-calendars");
  await switchOf(page, "Ana’s work").click();
  await expect(switchOf(page, "Ana’s work")).toBeChecked();
  const inMonth = switchOf(page, "Show them in the month");
  await expect(inMonth).not.toBeChecked();

  const theDay = page.getByRole("link", { name: longDay });
  await openMonth(page);
  await expect(theDay).toHaveAccessibleName(/1 event$/);
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "new-app-month-without-other-calendars");

  await page.goto("/other-calendars");
  await inMonth.click();
  await expect(inMonth).toBeChecked();
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "new-app-other-calendars-in-month");
  await openMonth(page);
  await expect(theDay).toHaveAccessibleName(/2 events$/);
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "new-app-month-other-calendars");
  await openAddress(page, iso);
  await expect(titleOf(page, title)).toBeVisible();
  const call = page
    .getByRole("button", { name: /^Call with Lisbon, .* from Ana’s work calendar$/ })
    .first();
  const closed = page.getByRole("button", { name: /^Office closed, day 1 of 3/i });
  await expect(closed).toBeVisible();
  await call.scrollIntoViewIfNeeded();
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "new-app-day-other-calendars");

  const spoken = (await call.getAttribute("aria-label")) ?? "";
  const { x = 0, y = 0 } = (await call.boundingBox()) ?? {};
  const finger = await fingerOn(page);
  await finger.down(x + 80, y + 12);
  await page.waitForTimeout(400);
  await finger.slideTo(x + 80, y - 80);
  await finger.up();
  await expect(page.getByRole("button", { name: spoken, exact: true }).first()).toBeVisible();
  await expect(page.getByRole("status")).toBeEmpty();

  await call.click();
  const card = page.getByRole("dialog", { name: "Call with Lisbon" });
  await expect(card).toContainText("From Ana’s work calendar. Foyer only shows it.");
  const [year, month, day] = iso.split("-").map(Number);
  await expect(card.getByRole("link", { name: "Change it in Google Calendar" })).toHaveAttribute(
    "href",
    `https://calendar.google.com/calendar/r/day/${year}/${month}/${day}`,
  );
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "new-app-other-event");
  await card.getByRole("button", { name: "Close" }).click();
  await expect(card).toBeHidden();

  await closed.click();
  await expect(page.getByRole("dialog", { name: "Office closed" })).toContainText("all day");
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(titleOf(page, title)).toBeVisible();
});

test("the page of other calendars says why it can't show them, and puts back what didn't work", {
  tag: oneViewport,
}, async ({ page }) => {
  await signIn(page, member, "/auth/dev/allow-google-calendar");
  const theSwitch = switchOf(page, "Google Calendar");
  await expect(theSwitch).not.toBeChecked({ timeout: bundleBuildTimeout });
  const inMonth = switchOf(page, "Show them in the month");
  await page.goto("/other-calendars");
  await expect(page.getByText("Google Calendar is off. Turn it on in Settings.")).toBeVisible();
  await expect(inMonth).toHaveCount(0);

  await page.goto("/settings");
  await theSwitch.press("Enter");
  await page.getByRole("link", { name: /without reading other calendars$/ }).click();
  await othersRow(page).click();
  await expect(page.getByRole("alert")).toContainText("Google doesn’t let Foyer see them");
  await expect(inMonth).toHaveCount(0);
  await page.getByRole("button", { name: "Connect again" }).click();
  await continueAtGoogle(page);
  await othersRow(page).click();
  await expect(page.getByText("There are no others in your Google account.")).toBeVisible();
  await expect(inMonth).toHaveCount(0);

  await addCalendars(page, "Football");
  await page.reload();
  const football = switchOf(page, "Football");
  await football.press("Space");
  await expect(football).toBeChecked();
  await inMonth.press("Space");
  await expect(inMonth).toBeChecked();
  await inMonth.press("Space");
  await expect(inMonth).not.toBeChecked();
  const calls = "**/foyer.documents.v1.GoogleCalendarService/*";
  await page.route(calls, (route) => route.abort());
  await football.press("Space");
  await expect(page.getByRole("status")).toContainText("Google couldn’t be reached");
  await expect(football).toBeChecked();
  await inMonth.press("Space");
  await expect(page.getByRole("status")).toContainText("Foyer couldn’t be reached");
  await expect(inMonth).not.toBeChecked();
  await page.reload();
  await expect(page.getByText("Foyer couldn’t read them just now.")).toBeVisible();
});

const switchOf = (page: Page, name: string) => page.getByRole("switch", { name });

const othersRow = (page: Page) => page.getByRole("link", { name: /^Other calendars/ });

async function openMonth(page: Page) {
  await openAddress(page, "today");
  await openMenu(page);
  await menuOf(page).getByRole("button", { name: "Calendar" }).click();
  await page.getByRole("button", { name: "Month", exact: true }).click();
}

async function continueAtGoogle(page: Page) {
  await page.getByRole("link", { name: `Continue as ${account}`, exact: true }).click();
}

async function addCalendars(page: Page, ...names: string[]) {
  await inGoogle(page, async (google) => {
    for (const name of names) {
      await google.getByLabel(`Name of a calendar for ${account}`).fill(name);
      await google.getByRole("button", { name: `Add a calendar to ${account}` }).click();
      await expect(google.getByRole("heading", { name })).toBeVisible();
    }
  });
}

async function addEvent(google: Page, title: string, starts: string, ends: string) {
  const calendar = google.getByRole("region", { name: /not Foyer's/ });
  await calendar.getByLabel("Title", { exact: true }).fill(title);
  await calendar.getByLabel("Starts").fill(starts);
  await calendar.getByLabel("Ends").fill(ends);
  await calendar.getByRole("button", { name: /^Add/ }).click();
  await expect(calendar.getByText(title, { exact: true })).toBeVisible();
}

function tomorrow() {
  const day = new Date();
  day.setDate(day.getDate() + 1);
  const two = (part: number) => String(part).padStart(2, "0");
  const title = `${day.toLocaleString("en-GB", { weekday: "long" })} ${day.getDate()}`;
  return {
    iso: `${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}`,
    title,
    longDay: new RegExp(`^${title} ${day.toLocaleString("en-GB", { month: "long" })}, `),
  };
}

function dayAfter(iso: string, days: number): string {
  const day = new Date(`${iso}T00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

async function inGoogle(page: Page, act: (google: Page) => Promise<void>) {
  const google = await page.context().newPage();
  await google.goto("/auth/dev/google/calendar");
  await act(google);
  await google.close();
}
