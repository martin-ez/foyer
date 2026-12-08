import { expect, type Page, type TestInfo, test } from "@playwright/test";
import { expectOnAnotherDevice } from "./another-device";
import { oneViewport } from "./browser";
import {
  dayLabel,
  dayPage,
  describeMonthOfWeekday,
  describeTimeInBrowser,
  describeWeekday,
  hourOnTimeline,
  isInColumn,
  layPaper,
  onPhone,
  openDayInWeek,
  openWeek,
  show,
  showUpcomingEvents,
  tapInDay,
  tapOnTimeline,
  toHour,
} from "./calendar-pages";
import { connectAtFakeGoogle, memberOfItsOwn, readGoogleNow } from "./google-calendar";
import { allCardsHeading, closeAllCards, openCard, showAllCards } from "./moving";
import { describeDayInBrowser, describeWeekInBrowser } from "./pages";
import { saveScreenshot } from "./screenshot";
import { googleCalendarMembers, signIn } from "./sign-in";
import { upToDate } from "./sync-status";
import {
  boxOf,
  bundleBuildTimeout,
  closeItem,
  createSpace,
  drag,
  itemGone,
  moveItem,
  openDetails,
  viewTitle,
} from "./tasks";

const connectPrompt = "Connect Google Calendar to keep a Google calendar for each of your spaces.";

function memberOfItsOwnFor(testInfo: TestInfo): string {
  return memberOfItsOwn(googleCalendarMembers, testInfo);
}

async function openAccount(page: Page) {
  if ((await allCardsHeading(page).count()) === 0) await showAllCards(page);
  const account = page.getByRole("button", { name: "Account", exact: true });
  if ((await account.getAttribute("aria-expanded")) !== "true") await account.click();
  await expect(page.getByRole("dialog", { name: "Account" })).toBeVisible();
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

async function openSpaces(page: Page) {
  await openCard(page, "Inbox");
  await page.getByRole("button", { name: "Spaces", exact: true }).click();
}

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 60_000);
});

test(
  "connects Google Calendar from the Calendar's week, back to the week, makes a calendar for each space, and disconnects",
  { tag: oneViewport },
  async ({ page }, testInfo) => {
    await signInDisconnected(page, memberOfItsOwnFor(testInfo));
    await expect(page.getByText(connectPrompt)).toBeVisible();
    await saveScreenshot(page, testInfo, "google-calendar-prompt");
    await page.getByRole("radio", { name: "Week" }).click();
    await expect(page).toHaveURL(/\/calendar\?span=week$/);

    await connectAtFakeGoogle(page, /^Continue as /);
    await expect(page).toHaveURL(/\/calendar\?span=week$/);
    await expect(viewTitle(page)).toHaveText("This week");
    await expect(page.getByText(connectPrompt)).toBeHidden();
    await openAccount(page);
    await expect(page.getByText("Google Calendar: Connected")).toBeVisible();
    await saveScreenshot(page, testInfo, "google-calendar-connected");
    await hideAccount(page);

    await openSpaces(page);
    await expect(page.getByText("Calendar in your Google account").first()).toBeVisible();
    await saveScreenshot(page, testInfo, "google-calendar-spaces");

    await openAccount(page);
    await page.getByRole("button", { name: "Disconnect Google Calendar" }).click();
    await page.getByRole("button", { name: "Stay connected" }).click();
    await expect(page.getByText("Google Calendar: Connected")).toBeVisible();
    await page.getByRole("button", { name: "Disconnect Google Calendar" }).click();
    await page.getByRole("button", { name: "Disconnect", exact: true }).click();
    await expect(page.getByText("Google Calendar: Not connected")).toBeVisible();
    await hideAccount(page);
    await expect(
      page.getByText("Calendar paused until you reconnect Google Calendar").first(),
    ).toBeVisible();
    await saveScreenshot(page, testInfo, "google-calendar-paused");
  },
);

test(
  "says so when someone connects another Google account",
  { tag: oneViewport },
  async ({ page }, testInfo) => {
    await signInDisconnected(page, memberOfItsOwnFor(testInfo));

    await connectAtFakeGoogle(page, /^Continue with another account$/);

    await expect(
      page.getByText(
        "That isn't the Google account you sign in with. Connect Google Calendar with that one.",
      ),
    ).toBeVisible();
    await expect(page.getByText(connectPrompt)).toBeVisible();
    await saveScreenshot(page, testInfo, "google-calendar-other-account");
  },
);

test(
  "returns without connecting when someone cancels",
  { tag: oneViewport },
  async ({ page }, testInfo) => {
    await signInDisconnected(page, memberOfItsOwnFor(testInfo));

    await connectAtFakeGoogle(page, /^Cancel$/);

    await expect(page.getByText(connectPrompt)).toBeVisible();
    await openAccount(page);
    await expect(page.getByText("Google Calendar: Not connected")).toBeVisible();
  },
);

async function ensurePersonalSpace(page: Page, name: string) {
  await openSpaces(page);
  const missing = (await page.getByText(name, { exact: true }).count()) === 0;
  await page.getByRole("button", { name: "Hide spaces" }).click();
  if (missing) await createSpace(page, name, "personal");
}

function dayFromToday(days: number): string {
  const day = new Date();
  day.setDate(day.getDate() + days);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
}

test("adds, changes and deletes events, which reach Google Calendar and come back from it", async ({
  page,
}, testInfo) => {
  test.setTimeout(bundleBuildTimeout + 180_000);
  const email = memberOfItsOwnFor(testInfo);
  const tomorrow = dayFromToday(1);
  const title = `Dentist ${Date.now()}`;
  await signInDisconnected(page, email);
  await connectAtFakeGoogle(page, /^Continue as /);
  await ensurePersonalSpace(page, "Work");
  await showUpcomingEvents(page);
  const upcoming = page.getByRole("list", { name: "Upcoming events" });

  await page.getByRole("button", { name: "New event" }).click();
  const blank = page.getByText("A title can't be blank.");
  await expect(page.getByRole("button", { name: "Add event" })).toBeDisabled();
  await expect(blank).toBeHidden();
  await page.getByLabel("Title").fill(title);
  await page.getByLabel("First day").fill(tomorrow);
  await page.getByLabel("Starts at").fill("7pm");
  await expect(page.getByText("Times are as in 19:00.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Add event" })).toBeDisabled();
  await page.getByLabel("Starts at").fill("19:00");
  await page.getByLabel("Last day").fill(tomorrow);
  await page.getByLabel("Ends at").fill("20:00");
  await page.getByRole("checkbox", { name: "In Work" }).click();
  await saveScreenshot(page, testInfo, "event-editor");
  await page.getByRole("button", { name: "Add event" }).click();
  const listed = upcoming.getByRole("button", { name: `Event: ${title}` });
  await expect(listed).toContainText("8:00");
  await expect(listed).toContainText("Work ·");
  await saveScreenshot(page, testInfo, "events-upcoming");

  await listed.click();
  await moveItem(page, title, "Personal");
  await openDetails(page, title);
  await expect(page.getByText("In Personal")).toBeVisible();
  await page.getByLabel("Title").fill("");
  await expect(blank).toBeVisible();
  await expect(page.getByRole("button", { name: "Save" })).toBeDisabled();
  await page.getByLabel("Title").fill(`${title} with Sam`);
  await page.getByRole("checkbox", { name: "All day" }).click();
  await page.getByRole("button", { name: "Save" }).click();
  await closeItem(page, `${title} with Sam`);
  const changed = upcoming.getByRole("button", { name: `Event: ${title} with Sam` });
  await expect(changed).toContainText("all day");

  const google = await page.context().newPage();
  const calendar = google.getByRole("region", { name: `Foyer · Personal (dev:${email})` });
  await expect(async () => {
    await google.goto("/auth/dev/google/calendar");
    await expect(calendar).toContainText(`${title} with Sam`, { timeout: 1000 });
  }).toPass({ timeout: 30_000 });
  const fromGoogle = `Haircut ${Date.now()}`;
  await calendar.getByLabel("Title", { exact: true }).fill(fromGoogle);
  await calendar.getByLabel("Starts").fill(tomorrow);
  await calendar.getByLabel("Ends").fill(dayFromToday(2));
  await calendar.getByRole("button", { name: "Add event" }).click();
  await expect(calendar).toContainText(fromGoogle);
  await google.close();

  await readGoogleNow(page);
  await showUpcomingEvents(page);
  const added = upcoming.getByRole("button", { name: `Event: ${fromGoogle}` });
  await expectOnAnotherDevice(added).toContainText("added in Google Calendar");
  await saveScreenshot(page, testInfo, "events-from-google");

  await show(page, "Day");
  await page.getByRole("button", { name: "Next day" }).click();
  if (onPhone(page)) await layPaper(page, "Day page");
  const tomorrowsPage = page.getByLabel(await describeDayInBrowser(page, 1), { exact: true });
  for (const event of [`${title} with Sam`, fromGoogle]) {
    await expect(tomorrowsPage.getByRole("button", { name: `Event: ${event}` })).toBeVisible();
  }
  await saveScreenshot(page, testInfo, "events-on-their-day");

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
  await openDetails(page, fromDay);
  await expect(page.getByLabel("Title")).toHaveValue(fromDay);
  await closeItem(page, fromDay);
  await tapInDay(page, wednesday, 8);
  await page.getByRole("checkbox", { name: "New event" }).click();
  await expect(page.getByRole("checkbox", { name: "In Work" })).toBeChecked();
  await page.getByRole("button", { name: "Close" }).click();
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
  await showUpcomingEvents(page);
  const fromDayListed = upcoming.getByRole("button", { name: `Event: ${fromDay}` });
  await expect(fromDayListed).toContainText("Work ·");

  for (const [event, named] of [
    [changed, `${title} with Sam`],
    [added, fromGoogle],
    [fromDayListed, fromDay],
  ] as const) {
    await event.click();
    await openDetails(page, named);
    await page.getByRole("button", { name: "Delete event" }).click();
    await itemGone(page, named);
    await expect(event).toBeHidden();
  }
});

test("puts an event on a day page's timeline when it starts, as long as it lasts, and moves it there", async ({
  page,
}, testInfo) => {
  test.setTimeout(bundleBuildTimeout + 120_000);
  const weeks = testInfo.project.name === "ipad" ? 9 : 10;
  const title = `Piano lesson ${Date.now()}`;
  await signInDisconnected(page, memberOfItsOwnFor(testInfo));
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

  await tapOnTimeline(page, day, 10 * 60);
  await page.getByRole("checkbox", { name: "New event" }).click();
  await expect(page.getByLabel("Starts at")).toHaveValue("10:00");
  await expect(page.getByLabel("Ends at")).toHaveValue("11:00");
  await page.getByLabel("Title").fill(title);
  await page.getByRole("checkbox", { name: "In Work" }).click();
  await page.getByRole("button", { name: "Add event" }).click();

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
  expect(await toHour(page, day, event(three, four), 15 * 60)).toBeCloseTo(0, 0);

  await event(three, four).click();
  await openDetails(page, title);
  await page.getByRole("button", { name: "Delete event" }).click();
  await itemGone(page, title);
  await expect(event(three, four)).toBeHidden();
});
