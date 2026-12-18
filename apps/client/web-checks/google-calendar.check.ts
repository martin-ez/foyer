import { expect, type Locator, type Page, test } from "@playwright/test";
import { expectOnAnotherDevice } from "./another-device";
import { oneViewport } from "./browser";
import {
  columnInView,
  dayLabel,
  dayPage,
  describeMonthOfWeekday,
  describeTimeInBrowser,
  describeWeekday,
  doubleTapOnTimeline,
  hourOnTimeline,
  isInColumn,
  openDayInWeek,
  openWeek,
  openWeekdayPage,
  restingBoxOf,
  show,
  stickWith,
  tapInDay,
  toHour,
} from "./calendar-pages";
import { addCapturedEvent, captureEvent, pickDay, pickSpace, sendButton } from "./capture";
import {
  accountButton,
  accountMenu,
  connectAtFakeGoogle,
  openAccount,
  readGoogleNow,
} from "./google-calendar";
import { dayOnMonth, shownOnMonth } from "./month-picker";
import { card, closeAllCards, openCard, showAllCards } from "./moving";
import { describeMonthInBrowser, describeWeekInBrowser } from "./pages";
import { saveScreenshot } from "./screenshot";
import { member, signIn } from "./sign-in";
import { upToDate } from "./sync-status";
import {
  boxOf,
  bundleBuildTimeout,
  closeItem,
  createSpace,
  drag,
  itemGone,
  itemLayer,
  moveItem,
  openDetails,
  openSpaceMenu,
  spaceMenu,
  viewTitle,
} from "./tasks";

const whyConnect = "Connect it to keep a Google calendar for each of your spaces.";
const otherAccount =
  "That isn't the Google account you sign in with. Connect Google Calendar with that one.";

function connectButton(page: Page): Locator {
  return page.getByRole("button", { name: "Connect Google Calendar", exact: true });
}

function connectingMessage(page: Page): Locator {
  return page.getByRole("status").filter({ hasText: /Google/ });
}

async function hideAccount(page: Page) {
  await closeAllCards(page);
}

async function signInDisconnected(page: Page, email: string) {
  await signIn(page, email);
  await upToDate(page);
  await openAccount(page);
  const disconnect = page.getByRole("button", { name: "Disconnect Google Calendar" });
  if (await disconnect.isVisible()) {
    await disconnect.click();
    await page.getByRole("button", { name: "Disconnect", exact: true }).click();
  }
  await expect(page.getByText("Google Calendar: Not connected")).toBeVisible();
  await hideAccount(page);
  await openCard(page, "Calendar");
}

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 60_000);
});

test("asks to connect Google Calendar in the account menu, not on the Calendar's day, week or month", async ({
  page,
}, testInfo) => {
  await signInDisconnected(page, member);
  await expect(viewTitle(page)).toHaveText("Today");
  await expect(connectButton(page)).toHaveCount(0);
  await show(page, "Week");
  await expect(
    page.getByLabel(await describeWeekInBrowser(page, 0), { exact: true }),
  ).toBeVisible();
  await expect(connectButton(page)).toHaveCount(0);
  await show(page, "Month");
  await expect(
    page.getByLabel(await describeMonthInBrowser(page, 0), { exact: true }),
  ).toBeVisible();
  await expect(connectButton(page)).toHaveCount(0);

  await openAccount(page);
  await expect(accountMenu(page).getByText(whyConnect)).toBeVisible();
  await expect(connectButton(page)).toBeVisible();
  await saveScreenshot(page, testInfo, "google-calendar-account-menu");
});

test(
  "connects Google Calendar from the account menu, back to the Calendar's week, makes a calendar for each space, and disconnects",
  { tag: oneViewport },
  async ({ page }, testInfo) => {
    await signInDisconnected(page, member);
    await page.getByRole("radio", { name: "Week" }).click();
    await expect(page).toHaveURL(/\/calendar\?span=week$/);

    await connectAtFakeGoogle(page, /^Continue as /);
    await expect(page).toHaveURL(/\/calendar\?span=week$/);
    await expect(viewTitle(page)).toHaveText("This week");
    await openAccount(page);
    await expect(page.getByText("Google Calendar: Connected")).toBeVisible();
    await expect(accountMenu(page).getByText(whyConnect)).toBeHidden();
    await saveScreenshot(page, testInfo, "google-calendar-connected");
    await hideAccount(page);

    await openSpaceMenu(page, "Personal");
    await expect(page.getByText("Calendar in your Google account")).toBeVisible();
    await saveScreenshot(page, testInfo, "google-calendar-space-menu");
    await spaceMenu(page).click();

    await openAccount(page);
    await page.getByRole("button", { name: "Disconnect Google Calendar" }).click();
    await page.getByRole("button", { name: "Stay connected" }).click();
    await expect(page.getByText("Google Calendar: Connected")).toBeVisible();
    await page.getByRole("button", { name: "Disconnect Google Calendar" }).click();
    await page.getByRole("button", { name: "Disconnect", exact: true }).click();
    await expect(page.getByText("Google Calendar: Not connected")).toBeVisible();
    await hideAccount(page);
    await openSpaceMenu(page, "Personal");
    await expect(
      page.getByText("Calendar paused until you reconnect Google Calendar"),
    ).toBeVisible();
    await saveScreenshot(page, testInfo, "google-calendar-paused");
    await spaceMenu(page).click();
  },
);

test("marks the member's chip among the cards while Google stops accepting Foyer's access, until they reconnect", async ({
  page,
}, testInfo) => {
  const needsYou = "Account, Google Calendar needs reconnecting";
  await signInDisconnected(page, member);
  await connectAtFakeGoogle(page, /^Continue as /);
  await showAllCards(page);
  await expect(accountButton(page)).toHaveAccessibleName("Account");
  await closeAllCards(page);

  const google = await page.context().newPage();
  await google.goto("/auth/dev/google/calendar");
  await google.getByRole("button", { name: `Stop accepting dev:${member}'s access` }).click();
  await expect(google.getByText(`dev:${member}: access no longer accepted`)).toBeVisible();
  await google.close();
  await readGoogleNow(page);
  await expect(viewTitle(page)).toHaveText("Today");
  await expect(connectButton(page)).toHaveCount(0);

  await showAllCards(page);
  await expect(accountButton(page)).toHaveAccessibleName(needsYou);
  await saveScreenshot(page, testInfo, "google-calendar-chip-marked");
  await openAccount(page);
  await expect(
    accountMenu(page).getByText(
      "Google Calendar: Needs reconnecting. Google stopped accepting Foyer's access.",
    ),
  ).toBeVisible();
  await saveScreenshot(page, testInfo, "google-calendar-reconnect");

  await accountMenu(page)
    .getByRole("button", { name: "Reconnect Google Calendar", exact: true })
    .click();
  await expect(page.getByRole("heading", { name: "Fake Google" })).toBeVisible();
  await page.getByRole("link", { name: /^Continue as / }).click();
  await upToDate(page);
  await showAllCards(page);
  await expect(accountButton(page)).toHaveAccessibleName("Account");
});

test(
  "says once when someone connects another Google account, and not again on reloading",
  { tag: oneViewport },
  async ({ page }, testInfo) => {
    await signInDisconnected(page, member);

    await connectAtFakeGoogle(page, /^Continue with another account$/);

    await expect(connectingMessage(page)).toHaveText(otherAccount);
    await expect(connectButton(page)).toHaveCount(0);
    await saveScreenshot(page, testInfo, "google-calendar-other-account");
    await openAccount(page);
    await expect(accountMenu(page).getByText(otherAccount)).toBeVisible();
    await expect(accountMenu(page).getByText("Google Calendar: Not connected")).toBeVisible();
    await expect(connectButton(page)).toBeVisible();
    await saveScreenshot(page, testInfo, "google-calendar-other-account-menu");

    await expect(page).not.toHaveURL(/google-calendar-error/);
    await page.reload();
    await upToDate(page);
    await expect(connectingMessage(page)).toHaveCount(0);
    await openAccount(page);
    await expect(accountMenu(page).getByText("Google Calendar: Not connected")).toBeVisible();
    await expect(accountMenu(page).getByText(otherAccount)).toHaveCount(0);
  },
);

test("returns without connecting when someone cancels", { tag: oneViewport }, async ({ page }) => {
  await signInDisconnected(page, member);

  await connectAtFakeGoogle(page, /^Cancel$/);

  await expect(connectingMessage(page)).toHaveCount(0);
  await openAccount(page);
  await expect(page.getByText("Google Calendar: Not connected")).toBeVisible();
  await expect(connectButton(page)).toBeVisible();
});

async function ensurePersonalSpace(page: Page, name: string) {
  await showAllCards(page);
  const missing = (await card(page, name).count()) === 0;
  await closeAllCards(page);
  if (missing) await createSpace(page, name, "personal");
}

function weekdayFromToday(weeks: number, weekday: number): string {
  const day = new Date();
  day.setDate(day.getDate() - ((day.getDay() + 6) % 7) + 7 * weeks + weekday);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
}

test("adds, changes and deletes events, which reach Google Calendar and come back from it", async ({
  page,
}, testInfo) => {
  test.setTimeout(bundleBuildTimeout + 180_000);
  const email = member;
  const itsWeeks = testInfo.project.name === "ipad" ? 27 : 28;
  const itsDate = weekdayFromToday(itsWeeks, 3);
  const title = `Dentist ${Date.now()}`;
  await signInDisconnected(page, email);
  await connectAtFakeGoogle(page, /^Continue as /);
  await ensurePersonalSpace(page, "Work");

  await captureEvent(page);
  const blank = page.getByText("A title can't be blank.");
  await expect(sendButton(page)).toBeDisabled();
  await page.getByLabel("Title").fill(title);
  await pickDay(page, itsDate);
  await page.getByLabel("Starts at").fill("10:00");
  await page.getByLabel("Ends at").fill("11:00");
  await pickSpace(page, "Work");
  await saveScreenshot(page, testInfo, "event-editor");
  await addCapturedEvent(page, title);
  const itsPage = await openWeekdayPage(page, itsWeeks, 3);
  const listed = itsPage.getByRole("button", { name: `Event: ${title}` });
  await expect(listed).toHaveAccessibleName(/ to 11:00/);
  await saveScreenshot(page, testInfo, "event-on-its-day");

  await listed.click();
  await expect(itemLayer(page, title).getByRole("button", { name: "In Work" })).toBeVisible();
  await moveItem(page, title, "Personal");
  await openDetails(page, title);
  await expect(page.getByText("In Personal")).toBeVisible();
  await page.getByLabel("Title").fill("");
  await expect(blank).toBeVisible();
  await expect(page.getByRole("button", { name: "Save" })).toBeDisabled();
  await page.getByLabel("Title").fill(`${title} with Sam`);
  const details = page.getByRole("dialog", { name: /^Event: / });
  const lastDay = details.getByRole("button", { name: /^Last day: / });
  const lastDayHeading = details.getByRole("heading", { name: "Last day" });
  const oneDay = (await lastDay.getAttribute("aria-label")) ?? "";
  await lastDay.click();
  await expect(lastDayHeading).toBeVisible();
  if (!itsDate.endsWith("-01")) {
    await expect(await dayOnMonth(page, details, `${itsDate.slice(0, 8)}01`)).toBeDisabled();
  }
  await (await shownOnMonth(page, details, weekdayFromToday(itsWeeks, 4))).click();
  await expect(lastDayHeading).toBeHidden();
  await expect(lastDay).not.toHaveAccessibleName(oneDay);
  const twoDays = (await lastDay.getAttribute("aria-label")) ?? "";
  await details.getByRole("checkbox", { name: "All day" }).click();
  await expect(lastDay).toHaveAccessibleName(twoDays);
  await lastDay.click();
  await (await shownOnMonth(page, details, itsDate)).click();
  await expect(lastDay).toHaveAccessibleName(oneDay);
  await page.getByRole("button", { name: "Save" }).click();
  await closeItem(page, `${title} with Sam`);
  const changed = itsPage.getByRole("button", {
    name: `Event: ${title} with Sam`,
    exact: true,
  });
  await expect(changed).toBeVisible();

  const google = await page.context().newPage();
  const calendar = google.getByRole("region", { name: `Foyer · Personal (dev:${email})` });
  await expect(async () => {
    await google.goto("/auth/dev/google/calendar");
    await expect(calendar).toContainText(`${title} with Sam`, { timeout: 1000 });
  }).toPass({ timeout: 30_000 });
  const fromGoogle = `Haircut ${Date.now()}`;
  await calendar.getByLabel("Title", { exact: true }).fill(fromGoogle);
  await calendar.getByLabel("Starts").fill(itsDate);
  await calendar.getByLabel("Ends").fill(weekdayFromToday(itsWeeks, 4));
  await calendar.getByRole("button", { name: "Add event" }).click();
  await expect(calendar).toContainText(fromGoogle);
  await google.close();

  await readGoogleNow(page);
  await openWeekdayPage(page, itsWeeks, 3);
  const added = itsPage.getByRole("button", { name: `Event: ${fromGoogle}` });
  await expectOnAnotherDevice(added).toBeVisible();
  await expect(changed).toBeVisible();
  await saveScreenshot(page, testInfo, "events-on-their-day");
  await added.click();
  await openDetails(page, fromGoogle);
  await expect(page.getByText("Added in Google Calendar", { exact: true })).toBeVisible();
  await saveScreenshot(page, testInfo, "event-from-google");
  await closeItem(page, fromGoogle);

  await page.getByRole("button", { name: "Today" }).click();

  const fromDay = `Swimming ${Date.now()}`;
  const weeks = 5;
  await openWeek(page, weeks);
  const wednesday = await describeWeekday(page, weeks, 2);
  await tapInDay(page, wednesday, 4);
  await page.getByRole("checkbox", { name: "New event" }).click();
  await page.getByLabel("Title").fill(fromDay);
  await page.getByRole("checkbox", { name: "All day" }).click();
  await page.getByRole("checkbox", { name: "In Work" }).click();
  await page.getByRole("button", { name: "Add event" }).click();
  const onItsDay = page
    .getByLabel(await describeWeekInBrowser(page, weeks), { exact: true })
    .getByRole("button", { name: `Event: ${fromDay}` });
  await expect(onItsDay).toBeVisible();
  expect(await isInColumn(page, onItsDay, wednesday)).toBe(true);
  await saveScreenshot(page, testInfo, "event-added-to-day");
  await onItsDay.click();
  await expect(itemLayer(page, fromDay).getByRole("button", { name: "In Work" })).toBeVisible();
  await openDetails(page, fromDay);
  await expect(page.getByLabel("Title")).toHaveValue(fromDay);
  await closeItem(page, fromDay);
  await tapInDay(page, wednesday, 8);
  await page.getByRole("checkbox", { name: "New event" }).click();
  await expect(page.getByRole("checkbox", { name: "In Work" })).toBeChecked();
  await page.getByLabel("Starts at").fill("07:30");
  await expect(page.getByLabel("Ends at")).toHaveValue("08:30");
  await page.getByRole("button", { name: "Close" }).click();
  await columnInView(page, wednesday);
  await dayLabel(page, wednesday).click();
  await show(page, "Month");
  const month = page.getByLabel(await describeMonthOfWeekday(page, weeks, 2), { exact: true });
  if (testInfo.project.name === "ipad") {
    await expect(month.getByRole("button", { name: `Event: ${fromDay}` })).toBeVisible();
  } else {
    const itsDay = month.getByRole("button", { name: `Open ${wednesday},` });
    await expect(itsDay).toHaveAccessibleName(/\d+ events?$/);
  }
  await saveScreenshot(page, testInfo, "event-on-its-month");
  await page.getByRole("button", { name: "Today" }).click();

  const deleteEvent = async (event: Locator, named: string) => {
    await event.click();
    await openDetails(page, named);
    await page.getByRole("button", { name: "Delete event" }).click();
    await itemGone(page, named);
    await expect(event).toBeHidden();
  };
  await openWeekdayPage(page, itsWeeks, 3);
  await deleteEvent(changed, `${title} with Sam`);
  await deleteEvent(added, fromGoogle);
  await openWeek(page, weeks);
  await columnInView(page, wednesday);
  await deleteEvent(onItsDay, fromDay);
});

test("puts an event on a day page's timeline when it starts, as long as it lasts, and moves it there", async ({
  page,
}, testInfo) => {
  test.setTimeout(bundleBuildTimeout + 120_000);
  const weeks = testInfo.project.name === "ipad" ? 9 : 10;
  const title = `Piano lesson ${Date.now()}`;
  await signInDisconnected(page, member);
  await connectAtFakeGoogle(page, /^Continue as /);
  await ensurePersonalSpace(page, "Work");
  await openCard(page, "Calendar");
  const day = await openDayInWeek(page, weeks, 2);
  const [ten, eleven, three, four] = [
    await describeTimeInBrowser(page, 10 * 60),
    await describeTimeInBrowser(page, 11 * 60),
    await describeTimeInBrowser(page, 15 * 60),
    await describeTimeInBrowser(page, 16 * 60),
  ];
  const event = (from: string, to: string) =>
    dayPage(page, day).getByRole("button", { name: `Event: ${title}, ${from} to ${to}` });

  await doubleTapOnTimeline(page, day, 10 * 60);
  await stickWith(page, title, `New event “${title}”`);

  await expect(event(ten, eleven)).toBeVisible();
  expect(await toHour(page, day, event(ten, eleven), 10 * 60)).toBeCloseTo(0, 0);
  const anHour =
    (await hourOnTimeline(page, day, 11 * 60)).y - (await hourOnTimeline(page, day, 10 * 60)).y;
  expect((await boxOf(event(ten, eleven))).height).toBeCloseTo(anHour, 0);
  await saveScreenshot(page, testInfo, "event-on-timeline");

  await drag(page, event(ten, eleven), {
    x: 0,
    y: await toHour(page, day, event(ten, eleven), 15 * 60),
  });
  await expect(event(three, four)).toBeVisible();
  await restingBoxOf(page, event(three, four));
  expect(await toHour(page, day, event(three, four), 15 * 60)).toBeCloseTo(0, 0);

  await event(three, four).click();
  await openDetails(page, title);
  await page.getByRole("button", { name: "Delete event" }).click();
  await itemGone(page, title);
  await expect(event(three, four)).toBeHidden();
});
