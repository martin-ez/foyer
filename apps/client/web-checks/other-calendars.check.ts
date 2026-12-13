import { expect, type Locator, type Page, test } from "@playwright/test";
import {
  backToToday,
  columnInView,
  describeMonthOfWeekday,
  describeTimeInBrowser,
  describeWeekday,
  openWeek,
  show,
} from "./calendar-pages";
import { accountMenu, connectAtFakeGoogle, openAccount, readGoogleNow } from "./google-calendar";
import { allCardsHeading, closeAllCards, openCard } from "./moving";
import { describeMonthInBrowser } from "./pages";
import { saveScreenshot } from "./screenshot";
import { member, signIn } from "./sign-in";
import { upToDate } from "./sync-status";
import { bundleBuildTimeout } from "./tasks";

const account = `dev:${member}`;

function nextWeekAt(page: Page, weekday: number, minutes: number): Promise<string> {
  return page.evaluate(
    ([day, after]) => {
      const now = new Date();
      const monday = now.getDate() - ((now.getDay() + 6) % 7);
      const date = new Date(now.getFullYear(), now.getMonth(), monday + 7 + day, 0, after);
      return date.toISOString().replace(/\.\d{3}Z$/, "Z");
    },
    [weekday, minutes] as const,
  );
}

async function addWorkCalendar(page: Page, title: string) {
  const google = await page.context().newPage();
  await google.goto("/auth/dev/google/calendar");
  await google.getByLabel(`Name of a calendar for ${account}`).fill("Work");
  await google.getByRole("button", { name: `Add a calendar to ${account}` }).click();
  const work = google.getByRole("region", { name: /^Work \(/ });
  await work.getByLabel("Title", { exact: true }).fill(title);
  await work.getByLabel("Starts", { exact: true }).fill(await nextWeekAt(google, 2, 9 * 60 + 30));
  await work.getByLabel("Ends", { exact: true }).fill(await nextWeekAt(google, 2, 10 * 60 + 30));
  await work.getByRole("button", { name: "Add event" }).click();
  await expect(work.getByText(title, { exact: true })).toBeVisible();
  await google.close();
}

async function otherCalendars(page: Page) {
  await openAccount(page);
  const toggle = accountMenu(page).getByRole("button", { name: "Other calendars", exact: true });
  if (await toggle.isVisible()) await toggle.click();
  return accountMenu(page);
}

async function showWork(page: Page, title: string) {
  await signIn(page, member);
  await upToDate(page);
  await connectAtFakeGoogle(page, /^Continue as /);
  await addWorkCalendar(page, title);
  await (await otherCalendars(page)).getByRole("button", { name: "Let Foyer see them" }).click();
  await expect(page.getByRole("heading", { name: "Fake Google" })).toBeVisible();
  await page.getByRole("link", { name: /^Continue as [^,]+$/ }).click();
  await upToDate(page);
  const work = (await otherCalendars(page)).getByRole("checkbox", { name: "Work", exact: true });
  await work.click();
  await expect(work).toBeChecked();
  return page.getByText(title, { exact: true });
}

async function showWednesdayInMonth(page: Page): Promise<Locator> {
  if ((await allCardsHeading(page).count()) > 0) await closeAllCards(page);
  await openCard(page, "Calendar");
  await show(page, "Month");
  await backToToday(page);
  await expect(
    page.getByLabel(await describeMonthInBrowser(page, 0), { exact: true }),
  ).toBeVisible();
  const month = await describeMonthOfWeekday(page, 1, 2);
  if (month !== (await describeMonthInBrowser(page, 0))) {
    await page.getByRole("button", { name: "Next month" }).click();
  }
  await expect(page.getByLabel(month, { exact: true })).toBeVisible();
  const day = await describeWeekday(page, 1, 2);
  return page.getByRole("button", { name: new RegExp(`^(Pick|Open) ${day}(, |$)`) });
}

async function eventsOn(square: Locator): Promise<number> {
  const name = (await square.getAttribute("aria-label")) ?? "";
  return Number(/(\d+) events?$/.exec(name)?.[1] ?? 0);
}

async function showWednesday(page: Page) {
  if ((await allCardsHeading(page).count()) > 0) await closeAllCards(page);
  await openCard(page, "Calendar");
  await openWeek(page, 1);
  await columnInView(page, await describeWeekday(page, 1, 2));
}

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 120_000);
});

test("paints a calendar the member shows on their week, until they hide it", async ({
  page,
}, testInfo) => {
  const painted = await showWork(page, `Standup ${Date.now()}`);
  await showWednesday(page);

  await expect(painted).toBeVisible();
  const from = await describeTimeInBrowser(page, 9 * 60 + 30);
  const to = await describeTimeInBrowser(page, 10 * 60 + 30);
  await expect(page.getByText(`${from} – ${to}`, { exact: true })).toBeVisible();
  await saveScreenshot(page, testInfo, "other-calendar-painted");

  const shown = (await otherCalendars(page)).getByRole("checkbox", { name: "Work", exact: true });
  await shown.click();
  await expect(shown).not.toBeChecked();
  await showWednesday(page);
  await expect(painted).toHaveCount(0);
});

test("counts a calendar the member shows among each day's events on their month, without shading it", async ({
  page,
}) => {
  const painted = await showWork(page, `Standup ${Date.now()}`);
  const wednesday = await showWednesdayInMonth(page);
  const events = await eventsOn(wednesday);

  expect(events).toBeGreaterThan(0);
  await expect(painted).toHaveCount(0);

  const shown = (await otherCalendars(page)).getByRole("checkbox", { name: "Work", exact: true });
  await shown.click();
  await expect(shown).not.toBeChecked();
  await showWednesdayInMonth(page);
  await expect.poll(() => eventsOn(wednesday)).toBe(events - 1);
});

test("asks to read the member's other calendars again when they reconnect with some shown", async ({
  page,
}) => {
  const painted = await showWork(page, `Standup ${Date.now()}`);
  const google = await page.context().newPage();
  await google.goto("/auth/dev/google/calendar");
  await google.getByRole("button", { name: `Stop accepting ${account}'s access` }).click();
  await google.close();
  await readGoogleNow(page);

  await openAccount(page);
  await accountMenu(page)
    .getByRole("button", { name: "Reconnect Google Calendar", exact: true })
    .click();

  await expect(
    page.getByRole("link", { name: `Continue as ${account}, without reading other calendars` }),
  ).toBeVisible();
  await page.getByRole("link", { name: /^Continue as [^,]+$/ }).click();
  await upToDate(page);
  await showWednesday(page);
  await expect(painted).toBeVisible();
});
