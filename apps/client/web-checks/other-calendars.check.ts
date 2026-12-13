import { expect, type Page, test } from "@playwright/test";
import { columnInView, describeTimeInBrowser, describeWeekday, openWeek } from "./calendar-pages";
import { accountMenu, connectAtFakeGoogle, openAccount, readGoogleNow } from "./google-calendar";
import { allCardsHeading, closeAllCards, openCard } from "./moving";
import { saveScreenshot } from "./screenshot";
import { member, signIn } from "./sign-in";
import { upToDate } from "./sync-status";
import { bundleBuildTimeout } from "./tasks";

const account = `dev:${member}`;

/** A moment on a weekday of next week, counted from Monday as 0, by the browser's clock, as the
 *  fake Google takes it. */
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

/** Signs in, connects the fake Google, gives the account a Work calendar with an event titled
 *  `title`, lets Foyer read it and shows it, and gives the event as painted. */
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
  return page.getByText(`${await describeTimeInBrowser(page, 9 * 60 + 30)} ${title}`);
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
  await saveScreenshot(page, testInfo, "other-calendar-painted");

  const shown = (await otherCalendars(page)).getByRole("checkbox", { name: "Work", exact: true });
  await shown.click();
  await expect(shown).not.toBeChecked();
  await showWednesday(page);
  await expect(painted).toHaveCount(0);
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
