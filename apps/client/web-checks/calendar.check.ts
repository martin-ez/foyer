import { expect, type Page, test } from "@playwright/test";
import { dayPage, describeHourInBrowser } from "./calendar-pages";
import { openCard } from "./moving";
import { describeDayInBrowser, describeMonthInBrowser, describeWeekInBrowser } from "./pages";
import { saveScreenshot } from "./screenshot";
import { signIn } from "./sign-in";
import { upToDate } from "./sync-status";
import { bundleBuildTimeout } from "./tasks";

test.beforeEach(async ({ page }) => {
  test.setTimeout(bundleBuildTimeout + 30_000);
  await signIn(page);
  await upToDate(page);
  await openCard(page, "Calendar");
});

function show(page: Page, span: "Day" | "Week" | "Month") {
  return page.getByRole("radio", { name: span }).click();
}

function shownPage(page: Page, name: string) {
  return page.getByLabel(name, { exact: true });
}

test("switches between day, week and month pages around the same day", async ({
  page,
}, testInfo) => {
  await expect(page.getByRole("radio", { name: "Day", checked: true })).toBeVisible();

  await show(page, "Week");
  await expect(shownPage(page, await describeWeekInBrowser(page, 0))).toBeVisible();
  await saveScreenshot(page, testInfo, "week-page");

  await show(page, "Month");
  await expect(shownPage(page, await describeMonthInBrowser(page, 0))).toBeVisible();
  const monday = await page.evaluate(() =>
    new Intl.DateTimeFormat(undefined, { weekday: "short" }).format(new Date(2026, 10, 16)),
  );
  await expect(page.getByText(monday, { exact: true })).toBeVisible();
  await saveScreenshot(page, testInfo, "month-page");

  await show(page, "Day");
  await expect(dayPage(page, await describeDayInBrowser(page, 0))).toBeVisible();
});

test("moves between months and weeks, and back to today", async ({ page }) => {
  await show(page, "Month");
  await page.getByRole("button", { name: "Next month" }).click();
  await page.getByRole("button", { name: "Next month" }).click();
  await expect(shownPage(page, await describeMonthInBrowser(page, 2))).toBeVisible();
  await page.getByRole("button", { name: "Previous month" }).click();
  await expect(shownPage(page, await describeMonthInBrowser(page, 1))).toBeVisible();

  await page.getByRole("button", { name: "Today" }).click();
  await expect(shownPage(page, await describeMonthInBrowser(page, 0))).toBeVisible();

  await show(page, "Week");
  await page.getByRole("button", { name: "Previous week" }).click();
  await expect(shownPage(page, await describeWeekInBrowser(page, -1))).toBeVisible();
  await page.getByRole("button", { name: "Next week", exact: true }).click();
  await page.getByRole("button", { name: "Next week", exact: true }).click();
  await expect(shownPage(page, await describeWeekInBrowser(page, 1))).toBeVisible();
  await page.getByRole("button", { name: "Today" }).click();
  await expect(shownPage(page, await describeWeekInBrowser(page, 0))).toBeVisible();
});

test("opens a day's page from the month and the week pages", async ({ page }) => {
  const today = await describeDayInBrowser(page, 0);
  const inAWeek = await describeDayInBrowser(page, 7);

  await show(page, "Month");
  await page.getByRole("button", { name: `Open ${today}` }).click();
  await expect(dayPage(page, today)).toBeVisible();
  await expect(page.getByRole("radio", { name: "Day", checked: true })).toBeVisible();

  await show(page, "Week");
  await page.getByRole("button", { name: "Next week", exact: true }).click();
  await page.getByRole("button", { name: `Open ${inAWeek}` }).click();
  await expect(dayPage(page, inAWeek)).toBeVisible();
});

test("shows the last days of the month before in a month's first week, which open their pages", async ({
  page,
}) => {
  await show(page, "Month");
  const { monthsBack, dayBefore } = await page.evaluate(() => {
    const now = new Date();
    const format = { weekday: "long", day: "numeric", month: "long", year: "numeric" } as const;
    for (let back = 0; ; back += 1) {
      const first = new Date(now.getFullYear(), now.getMonth() - back, 1);
      const before = new Date(first.getFullYear(), first.getMonth(), 0);
      const monday = 1;
      if (first.getDay() !== monday) {
        return {
          monthsBack: back,
          dayBefore: new Intl.DateTimeFormat(undefined, format).format(before),
        };
      }
    }
  });
  for (let step = 0; step < monthsBack; step += 1) {
    await page.getByRole("button", { name: "Previous month" }).click();
  }

  await page.getByRole("button", { name: `Open ${dayBefore}` }).click();
  await expect(dayPage(page, dayBefore)).toBeVisible();
});

test("prints the hours beside a day, and beside a week where they have room", async ({
  page,
}, testInfo) => {
  const seven = await describeHourInBrowser(page, 7 * 60);
  const day = dayPage(page, await describeDayInBrowser(page, 0));
  await expect(day.getByText(seven, { exact: true })).toBeVisible();

  await show(page, "Week");
  const week = shownPage(page, await describeWeekInBrowser(page, 0));
  await expect(week).toBeVisible();
  const hours = week.getByText(seven, { exact: true });
  if (testInfo.project.name === "ipad") await expect(hours).toBeVisible();
  else await expect(hours).toBeHidden();
});
