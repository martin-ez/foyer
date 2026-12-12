import { expect, type Locator, type Page, test } from "@playwright/test";
import {
  dayLabel,
  dayPage,
  describeDayOfMonth,
  describeHourInBrowser,
  layPaper,
  openToday,
  openWeek,
} from "./calendar-pages";
import { expectAt, type Measure, moveFingersApart, still, zoomTo } from "./fingers";
import { onPhone, openCard } from "./moving";
import { describeDayInBrowser, describeMonthInBrowser, describeWeekInBrowser } from "./pages";
import { saveScreenshot } from "./screenshot";
import { boxOf, bundleBuildTimeout, openApp } from "./tasks";

test.beforeEach(async ({ page }) => {
  test.setTimeout(bundleBuildTimeout + 60_000);
  await openApp(page);
  await openCard(page, "Calendar");
});

test("zooms the week edge to edge with a double tap and closer with two fingers, keeping the week, and lays it back with the strip", async ({
  page,
}, testInfo) => {
  await openWeek(page, 1);
  const week = page.getByLabel(await describeWeekInBrowser(page, 1), { exact: true });
  await expect(week).toBeVisible();
  const zoom = await hoursApart(page, week);
  const where = onPhone(page) ? "over the list" : "under its title";
  const stripBack = page.getByRole("button", { name: `Lay the week back ${where}` });
  const stripToEdge = page.getByRole("button", { name: "Lay the week back edge to edge" });
  const fitted = await still(zoom);

  await week.dblclick();
  await expect(stripBack).toBeVisible();
  const edge = await still(zoom);
  expect(edge).toBeGreaterThan(fitted);
  expect((await boxOf(week)).width).toBeCloseTo(page.viewportSize()?.width ?? 0);
  await saveScreenshot(page, testInfo, "week-zoom-edge");

  await zoomTo(page, week, zoom, edge * 1.5);
  await expect(stripToEdge).toBeVisible();
  await expect(week).toBeVisible();
  expectAt(await still(zoom), edge * 1.5);

  await stripToEdge.click();
  await expect(stripBack).toBeVisible();
  expectAt(await still(zoom), edge);

  await stripBack.click();
  await expect(stripBack).toHaveCount(0);
  expectAt(await still(zoom), fitted);
});

test("pinches the day's page into its week and the week into its month, springing back from a small pinch, and opens the day spread on the month", async ({
  page,
}, testInfo) => {
  await openToday(page);
  if (onPhone(page)) await layPaper(page, "Day page");
  const day = dayPage(page, await describeDayInBrowser(page, 0));
  const week = page.getByLabel(await describeWeekInBrowser(page, 0), { exact: true });
  const month = page.getByLabel(await describeMonthInBrowser(page, 0), { exact: true });
  const zoom = await hoursApart(page, day);
  const fitted = await still(zoom);

  await moveFingersApart(page, day, 150, 125);
  expectAt(await still(zoom), fitted);
  await expect(week).toBeHidden();

  await moveFingersApart(page, day, 150, 60);
  await expect(week).toBeVisible();
  await expect(day).toBeHidden();
  await saveScreenshot(page, testInfo, "pinched-day-into-week");

  await moveFingersApart(page, week, 150, 60);
  await expect(month).toBeVisible();
  await expect(week).toBeHidden();
  await saveScreenshot(page, testInfo, "pinched-week-into-month");

  const fifteenth = await describeDayOfMonth(page, 0, 15);
  const onIt = page
    .getByRole("button", { name: `Pick ${fifteenth}` })
    .or(dayLabel(page, fifteenth));
  await moveFingersApart(page, onIt, 30, 120);
  await expect(dayPage(page, fifteenth)).toBeVisible();
  await expect(month).toBeHidden();
  await saveScreenshot(page, testInfo, "spread-month-into-day");
});

async function hoursApart(page: Page, sheet: Locator): Promise<Measure> {
  const ten = sheet.getByText(await describeHourInBrowser(page, 10 * 60), { exact: true });
  const eleven = sheet.getByText(await describeHourInBrowser(page, 11 * 60), { exact: true });
  return async () => (await boxOf(eleven)).y - (await boxOf(ten)).y;
}
