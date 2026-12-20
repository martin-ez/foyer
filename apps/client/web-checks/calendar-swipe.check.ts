import { expect, type Locator, type Page, test } from "@playwright/test";
import {
  dayLabel,
  dayPage,
  layPaper,
  putPaperBack,
  restingBoxOf,
  show,
  weekdayDateInBrowser,
} from "./calendar-pages";
import { fingerOn, middleOf, onPhone, openCard } from "./moving";
import {
  dayTitleInBrowser,
  describeDayInBrowser,
  describeMonthInBrowser,
  describeWeekInBrowser,
  weekdayInBrowser,
} from "./pages";
import { saveScreenshot } from "./screenshot";
import { addTaskOnDay, bundleBuildTimeout, openApp, openSpaceOfItsOwn, viewTitle } from "./tasks";

test.beforeEach(async ({ page }) => {
  test.setTimeout(bundleBuildTimeout + 90_000);
  await openApp(page);
});

type Touch = { x: number; y: number };

async function restingMiddleOf(page: Page, sheet: Locator): Promise<Touch> {
  const box = await restingBoxOf(page, sheet);
  const screen = page.viewportSize() ?? { width: 0, height: 0 };
  const left = Math.max(box.x, 0);
  const right = Math.min(box.x + box.width, screen.width);
  return { x: (left + right) / 2, y: box.y + Math.min(box.height, screen.height - box.y) / 2 };
}

function edgeBeside(page: Page, side: "left" | "right", at: Touch): Touch {
  return { x: side === "left" ? 4 : (page.viewportSize()?.width ?? 0) - 4, y: at.y };
}

async function swipe(
  page: Page,
  from: Touch,
  shareOfWidth: number,
  { flick = false, meanwhile }: { flick?: boolean; meanwhile?: () => Promise<void> } = {},
) {
  const width = page.viewportSize()?.width ?? 0;
  const touch = await page.context().newCDPSession(page);
  const start = Date.now();
  const send = (type: "touchStart" | "touchMove" | "touchEnd", x: number | null, afterMs: number) =>
    touch.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: x === null ? [] : [{ x, y: from.y, id: 1 }],
      timestamp: (start + afterMs) / 1000,
    });
  const steps = flick ? 3 : 12;
  const stepMs = 16;
  await send("touchStart", from.x, 0);
  for (let step = 1; step <= steps; step++) {
    await send("touchMove", from.x + (width * shareOfWidth * step) / steps, step * stepMs);
  }
  await meanwhile?.();
  await send("touchEnd", null, steps * stepMs + (flick ? stepMs / 2 : 200));
  await touch.detach();
}

async function swipeUntilBrought(page: Page, from: Touch, shareOfWidth: number, brought: Locator) {
  await expect(async () => {
    await swipe(page, from, shareOfWidth);
    await expect(brought).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 30_000 });
}

function dayTasks(page: Page, day: string) {
  return page.getByRole("list", { name: `Tasks for ${day}` });
}

test("swipes the Calendar's day page along to the next day and back, the next day's page coming in with its date, the list printing the day it shows, and lets it fall back when let go early", async ({
  page,
}, testInfo) => {
  const phone = onPhone(page);
  await openSpaceOfItsOwn(page);
  const task = await addTaskOnDay(page, 0);
  await openCard(page, "Calendar");
  if (phone) await layPaper(page, "Day page");
  else await show(page, "Day");
  const today = dayPage(page, await describeDayInBrowser(page, 0));
  await expect(today).toBeVisible();
  if (!phone) await expect(dayTasks(page, "today").getByText(task)).toBeVisible();
  const middle = await restingMiddleOf(page, today);
  const fromRight = phone ? edgeBeside(page, "right", middle) : middle;

  const tomorrowsWeekday = page.getByText(await weekdayInBrowser(page, 1), { exact: true });
  await swipe(page, fromRight, -0.25, {
    meanwhile: async () => {
      await expect(tomorrowsWeekday).toBeVisible();
      await saveScreenshot(page, testInfo, "calendar-swipe-day");
    },
  });
  await expect(today).toBeVisible();
  await expect(viewTitle(page)).toHaveText(await dayTitleInBrowser(page, 0));

  await swipe(page, fromRight, -0.6);
  const tomorrow = dayPage(page, await describeDayInBrowser(page, 1));
  await expect(tomorrow).toBeVisible();
  await expect(today).toBeHidden();
  await expect(viewTitle(page)).toHaveText(await dayTitleInBrowser(page, 1));
  if (!phone) {
    await expect(dayTasks(page, "tomorrow")).toBeVisible();
    await expect(page.getByText(task)).toBeHidden();
  }
  await saveScreenshot(page, testInfo, "calendar-swipe-tomorrow");

  await swipe(page, middle, 0.2, { flick: true });
  await expect(today).toBeVisible();
  await expect(viewTitle(page)).toHaveText(await dayTitleInBrowser(page, 0));
  if (!phone) await expect(dayTasks(page, "today").getByText(task)).toBeVisible();
});

test("catches the Calendar's day page under a finger as it goes along, so a quick swipe back keeps the day", async ({
  page,
}) => {
  const phone = onPhone(page);
  await openCard(page, "Calendar");
  if (phone) await layPaper(page, "Day page");
  else await show(page, "Day");
  const today = dayPage(page, await describeDayInBrowser(page, 0));
  await expect(today).toBeVisible();
  const middle = await restingMiddleOf(page, today);

  await swipe(page, phone ? edgeBeside(page, "right", middle) : middle, -0.6);
  await swipe(page, phone ? edgeBeside(page, "left", middle) : middle, 0.6);
  await expect(today).toBeVisible();
  await expect(viewTitle(page)).toHaveText(await dayTitleInBrowser(page, 0));
});

test("swipes the Calendar's week and month along, to the next and back, from anywhere on them, a day's date too, the next week coming in with its dates on an iPad", async ({
  page,
}) => {
  const phone = onPhone(page);
  await openCard(page, "Calendar");
  await show(page, "Week");
  const week = page.getByLabel(await describeWeekInBrowser(page, 0), { exact: true });
  await expect(week).toBeVisible();
  const onWeek = await restingMiddleOf(page, week);
  if (!phone) {
    const nextMonday = String(Number((await weekdayDateInBrowser(page, 1, 0)).slice(8)));
    await swipe(page, onWeek, -0.25, {
      meanwhile: () => expect(page.getByText(nextMonday, { exact: true })).toBeVisible(),
    });
    await expect(week).toBeVisible();
  }
  const nextWeek = page.getByLabel(await describeWeekInBrowser(page, 1), { exact: true });
  await swipeUntilBrought(page, phone ? edgeBeside(page, "right", onWeek) : onWeek, -0.6, nextWeek);
  await swipe(page, phone ? edgeBeside(page, "left", onWeek) : onWeek, 0.6);
  await expect(week).toBeVisible();

  await show(page, "Month");
  const month = page.getByLabel(await describeMonthInBrowser(page, 0), { exact: true });
  await expect(month).toBeVisible();
  const onMonth = phone
    ? await restingMiddleOf(page, month)
    : await restingMiddleOf(page, dayLabel(page, await describeDayInBrowser(page, 0)));
  const lastMonth = page.getByLabel(await describeMonthInBrowser(page, -1), { exact: true });
  await swipeUntilBrought(
    page,
    phone ? edgeBeside(page, "left", onMonth) : onMonth,
    0.6,
    lastMonth,
  );
  await swipe(page, phone ? edgeBeside(page, "right", onMonth) : onMonth, -0.2, { flick: true });
  await expect(month).toBeVisible();
});

test("moves the Calendar's day page under a finger that swipes from a task's tick, which a tap still ticks", async ({
  page,
}) => {
  const phone = onPhone(page);
  await openSpaceOfItsOwn(page);
  const task = await addTaskOnDay(page, 0, "10:00");
  await openCard(page, "Calendar");
  if (phone) await layPaper(page, "Day page");
  else await show(page, "Day");
  const today = dayPage(page, await describeDayInBrowser(page, 0));
  await expect(today).toBeVisible();
  const tick = today.getByRole("checkbox", { name: `Done: ${task}` });
  const before = await restingBoxOf(page, tick);

  await swipe(page, middleOf(before), -0.6);
  if (phone) {
    await expect(viewTitle(page)).toHaveText(await dayTitleInBrowser(page, 0));
    expect((await restingBoxOf(page, tick)).x).toBeLessThan(before.x - 40);
  } else {
    await expect(dayPage(page, await describeDayInBrowser(page, 1))).toBeVisible();
    await expect(today).toBeHidden();
    await swipe(page, middleOf(before), 0.6);
    await expect(today).toBeVisible();
  }
  await expect(tick).not.toBeChecked();

  const finger = await fingerOn(page);
  await finger.down(middleOf(await restingBoxOf(page, tick)));
  await finger.up(60);
  await expect(tick).toBeChecked();
});

test("on a phone, a swipe from the middle of the day's page first moves it to show the rest of it, and a new swipe moves along, the list under it then listing that day", async ({
  page,
}) => {
  test.skip(!onPhone(page), "Only a phone's day page is wider than the screen.");
  await openSpaceOfItsOwn(page);
  const task = await addTaskOnDay(page, 1);
  await openCard(page, "Calendar");
  await layPaper(page, "Day page");
  const today = dayPage(page, await describeDayInBrowser(page, 0));
  await expect(today).toBeVisible();
  const middle = await restingMiddleOf(page, today);

  await swipe(page, middle, -0.6);
  await expect(viewTitle(page)).toHaveText(await dayTitleInBrowser(page, 0));
  await expect(today).toBeVisible();

  await swipe(page, middle, -0.6);
  await expect(dayPage(page, await describeDayInBrowser(page, 1))).toBeVisible();
  await expect(viewTitle(page)).toHaveText(await dayTitleInBrowser(page, 1));

  await putPaperBack(page);
  await expect(dayTasks(page, "tomorrow").getByRole("button", { name: task })).toBeVisible();
});
