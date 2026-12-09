import { expect, type Page, type TestInfo, test } from "@playwright/test";
import {
  backToToday,
  dayLabel,
  dayPage,
  describeHourInBrowser,
  describeWeekday,
  layPaper,
  paperPile,
  show,
} from "./calendar-pages";
import { onPhone, openCard } from "./moving";
import { describeDayInBrowser, describeMonthInBrowser, describeWeekInBrowser } from "./pages";
import { saveScreenshot } from "./screenshot";
import { signIn } from "./sign-in";
import { upToDate } from "./sync-status";
import { bundleBuildTimeout, viewTitle } from "./tasks";

test.beforeEach(async ({ page }) => {
  test.setTimeout(bundleBuildTimeout + 30_000);
  await signIn(page);
  await upToDate(page);
  await openCard(page, "Calendar");
});

function shownPage(page: Page, name: string) {
  return page.getByLabel(name, { exact: true });
}

async function expectToday(page: Page, testInfo: TestInfo) {
  await expect(viewTitle(page)).toHaveText("Today");
  const day = dayPage(page, await describeDayInBrowser(page, 0));
  if (testInfo.project.name === "phone") {
    await expect(page.getByRole("list", { name: "Tasks for today" })).toBeVisible();
    await expect(day).toHaveCount(0);
    await expect(paperPile(page)).toHaveAttribute("aria-label", "Day page, week and month");
  } else {
    await expect(day).toBeVisible();
    await expect(page.getByRole("radio", { name: "Day", checked: true })).toBeVisible();
  }
}

test("switches between day, week and month pages around the same day", async ({
  page,
}, testInfo) => {
  await expectToday(page, testInfo);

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
  await expectToday(page, testInfo);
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

test("opens a day's page from the month and the week pages", async ({ page }, testInfo) => {
  const today = await describeDayInBrowser(page, 0);
  const inAWeek = await describeDayInBrowser(page, 7);

  await show(page, "Month");
  await page.getByRole("button", { name: `Open ${today}` }).click();
  await expectToday(page, testInfo);

  await show(page, "Week");
  await page.getByRole("button", { name: "Next week", exact: true }).click();
  await page.getByRole("button", { name: `Open ${inAWeek}` }).click();
  if (testInfo.project.name === "phone") await layPaper(page, "Day page");
  await expect(dayPage(page, inAWeek)).toBeVisible();
});

test("slides the next week in from the right and the week before from the left, and counts every quick tap", async ({
  page,
}) => {
  await show(page, "Week");
  await backToToday(page);
  const next = page.getByRole("button", { name: "Next week", exact: true });
  const before = page.getByRole("button", { name: "Previous week" });

  const coming = await placesWhile(page, await describeWeekInBrowser(page, 1), () => next.click());
  expect(furthestRight(coming)).toBeGreaterThan(rightEdge);
  expect(furthestLeft(coming)).toBeGreaterThan(-rightEdge);

  const going = await placesWhile(page, await describeWeekInBrowser(page, 0), () => before.click());
  expect(furthestLeft(going)).toBeLessThan(-rightEdge);
  expect(furthestRight(going)).toBeLessThan(rightEdge);

  await next.click();
  await next.click();
  await next.click();
  await before.click();
  await expect(shownPage(page, await describeWeekInBrowser(page, 2))).toBeVisible();
});

test("grows a day's page out of its column on the week, and shrinks the week back around it", async ({
  page,
}) => {
  test.skip(onPhone(page), "A phone lays its papers over the list.");
  await show(page, "Week");
  await backToToday(page);
  const wednesday = await describeWeekday(page, 0, 2);

  const opened = await placesWhile(page, wednesday, () => dayLabel(page, wednesday).click());
  expect(smallest(opened)).toBeLessThan(0.5);
  await expect(dayPage(page, wednesday)).toBeVisible();

  const week = await describeWeekInBrowser(page, 0);
  const shut = await placesWhile(page, week, () => show(page, "Week"));
  expect(largest(shut)).toBeGreaterThan(1.2);
  await expect(shownPage(page, week)).toBeVisible();
});

/** Where the page labelled `label` lay, once laid out, in each frame drawn for a while from when
 *  `act` starts, against where it came to rest: how far right of there, in its widths, and how
 *  wide. */
async function placesWhile(page: Page, label: string, act: () => Promise<void>) {
  const recording = page.evaluate(
    ([label, milliseconds]) =>
      new Promise<{ x: number; width: number }[]>((done) => {
        const places: { x: number; width: number }[] = [];
        const until = performance.now() + milliseconds;
        const record = () => {
          const laidOut = [...document.querySelectorAll("[aria-label]")]
            .filter((element) => element.getAttribute("aria-label") === label)
            .map((element) => element.getBoundingClientRect())
            .find(({ width }) => width > 0);
          if (laidOut) places.push(laidOut);
          if (performance.now() < until) requestAnimationFrame(record);
          else done(places.map(({ x, width }) => ({ x, width })));
        };
        requestAnimationFrame(record);
      }),
    [label, recordedMilliseconds] as const,
  );
  await act();
  const places = await recording;
  const rest = places.at(-1);
  if (!rest) throw new Error(`${label} isn't shown.`);
  return places.map(({ x, width }) => ({
    right: (x - rest.x) / rest.width,
    width: width / rest.width,
  }));
}

/** Long enough for a move to end, even while the app is built for development. */
const recordedMilliseconds = 3_000;

/** How far a page, in its widths, lies off its place at most while it comes in from a side. */
const rightEdge = 0.25;

type Place = { right: number; width: number };
const furthestRight = (places: Place[]) => Math.max(...places.map(({ right }) => right));
const furthestLeft = (places: Place[]) => Math.min(...places.map(({ right }) => right));
const smallest = (places: Place[]) => Math.min(...places.map(({ width }) => width));
const largest = (places: Place[]) => Math.max(...places.map(({ width }) => width));

test("shows the last days of the month before in a month's first week, which open their pages", async ({
  page,
}, testInfo) => {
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
  if (testInfo.project.name === "phone") await layPaper(page, "Day page");
  await expect(dayPage(page, dayBefore)).toBeVisible();
});

test("prints the hours beside a day, and beside a week where they have room", async ({
  page,
}, testInfo) => {
  const seven = await describeHourInBrowser(page, 7 * 60);
  if (testInfo.project.name === "phone") await layPaper(page, "Day page");
  const day = dayPage(page, await describeDayInBrowser(page, 0));
  await expect(day.getByText(seven, { exact: true })).toBeVisible();

  await show(page, "Week");
  await backToToday(page);
  const week = shownPage(page, await describeWeekInBrowser(page, 0));
  await expect(week).toBeVisible();
  const hours = week.getByText(seven, { exact: true });
  if (testInfo.project.name === "ipad") await expect(hours).toBeVisible();
  else await expect(hours).toBeHidden();
});
