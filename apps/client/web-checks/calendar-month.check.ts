import { Tool } from "@foyer/shared/gen/foyer/ink/v1/ink_pb";
import type { DeviceMessage } from "@foyer/shared/gen/foyer/sync/v1/sync_pb";
import { expect, type Locator, type Page, test } from "@playwright/test";
import {
  backToToday,
  dayLabel,
  dayPage,
  describeDayOfMonth,
  layPaper,
  paperPile,
  pickDayInMonth,
  show,
} from "./calendar-pages";
import { framesSentBy, inkDevice, inkPixels, line } from "./ink";
import { openCard } from "./moving";
import { describeMonthInBrowser } from "./pages";
import { saveScreenshot } from "./screenshot";
import { signIn } from "./sign-in";
import { upToDate } from "./sync-status";
import { boxOf, bundleBuildTimeout, createSpaceOfItsOwn, itemGone, openDetails } from "./tasks";

type Sent = () => DeviceMessage["message"][];

test.beforeEach(async ({ page }) => {
  test.setTimeout(bundleBuildTimeout + 60_000);
  await signIn(page);
  await upToDate(page);
  await openCard(page, "Calendar");
});

test("picks a day on the month, which shows its page with the month, and opens the day picked", async ({
  page,
}, testInfo) => {
  await showMonth(page, 1);
  const tenth = await describeDayOfMonth(page, 1, 10);
  const twentieth = await describeDayOfMonth(page, 1, 20);

  await pickDayInMonth(page, tenth);
  await expect(dayPage(page, tenth)).toBeVisible();
  await page.getByRole("button", { name: `Pick ${twentieth}` }).click();
  await expect(dayPage(page, twentieth)).toBeVisible();
  await expect(dayPage(page, tenth)).toHaveCount(0);
  await expect(page.getByRole("button", { name: `Pick ${tenth}` })).toBeVisible();
  if (testInfo.project.name !== "phone") {
    await expect(page.getByRole("radio", { name: "Month", checked: true })).toBeVisible();
  }
  await saveScreenshot(page, testInfo, "month-day-picked");

  await dayLabel(page, twentieth).click();
  if (testInfo.project.name === "phone") {
    await expect(paperPile(page)).toHaveAttribute("aria-label", "Day page, week and month");
    await layPaper(page, "Day page");
    await expect(dayPage(page, twentieth), "once the page it was under has gone").toHaveCount(1);
  } else {
    await expect(page.getByRole("radio", { name: "Day", checked: true })).toBeVisible();
  }
  await expect(dayPage(page, twentieth)).toBeVisible();
});

test("lays the day picked over its list on a phone, from its page under the month", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "phone", "Only a phone shows the day under the month.");
  await showMonth(page, 1);
  const tenth = await describeDayOfMonth(page, 1, 10);
  await pickDayInMonth(page, tenth);
  const day = await boxOf(dayPage(page, tenth));

  await page.mouse.click(day.x + day.width / 2, day.y + day.height / 2);

  await expect(paperPile(page)).toHaveAttribute("aria-label", "Week and month");
  await expect(dayPage(page, tenth), "once the month is back in the pile").toHaveCount(1);
  await expect(dayPage(page, tenth)).toBeVisible();
});

test("adds to the day beside the month on a desktop where it's tapped, and opens what's on it", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "ipad", "Only a desktop shows the day beside the month.");
  const space = await createSpaceOfItsOwn(page);
  await showMonth(page, 2);
  const tenth = await describeDayOfMonth(page, 2, 10);
  await pickDayInMonth(page, tenth);
  const day = await boxOf(dayPage(page, tenth));

  await page.mouse.click(day.x + day.width / 2, day.y + day.height / 2);
  await expect(page.getByText(new RegExp(`^Add to ${tenth} at `))).toBeVisible();
  const title = `Water the plants ${Date.now()}`;
  await page.getByLabel("Title").fill(title);
  await page.getByRole("checkbox", { name: `In ${space}` }).click();
  await page.getByRole("button", { name: "Add task" }).click();
  const sticker = dayPage(page, tenth).getByRole("button", { name: `Task: ${title}` });
  await expect(sticker).toBeVisible();
  await expect(dayLabel(page, tenth)).toHaveAccessibleName(/, 1 task$/);
  await saveScreenshot(page, testInfo, "month-day-added-to");

  await sticker.click();
  await openDetails(page, title);
  await page.getByRole("button", { name: "Delete task" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await itemGone(page, title);
  await expect(sticker).toBeHidden();
});

test("shows the ink on the month and on the day picked as it's written, and is on the page last pointed at", async ({
  page,
}, testInfo) => {
  const sent = framesSentBy(page);
  await page.reload();
  await upToDate(page);
  const months = testInfo.project.name === "ipad" ? 14 : 15;
  const { monthId, dayId } = await pageIdsOf(page, months, 15);
  const iPad = await inkDevice(page);
  await iPad.makeCalendarPage(monthId);
  await iPad.makeCalendarPage(dayId);
  await iPad.addStrokes(monthId, [thick(line({ x: 60, y: 60 }, { x: 1600, y: 600 }))]);
  await iPad.addStrokes(dayId, [thick(line({ x: 120, y: 80 }, { x: 260, y: 230 }))]);

  await showMonth(page, months);
  const name = await describeDayOfMonth(page, months, 15);
  await pickDayInMonth(page, name);
  const month = page.getByLabel(await describeMonthInBrowser(page, months), { exact: true });
  const day = dayPage(page, name);
  await expect.poll(() => inkPixels(page, month)).toBeGreaterThan(100);
  await expect.poll(() => inkPixels(page, day)).toBeGreaterThan(100);
  await expect.poll(() => lastEntered(sent)).toBe(monthId);
  await saveScreenshot(page, testInfo, "month-ink");

  const onDay = await inkPixels(page, day);
  await iPad.addStrokes(dayId, [thick(line({ x: 260, y: 80 }, { x: 120, y: 230 }))]);
  await expect.poll(() => inkPixels(page, day)).toBeGreaterThan(onDay + 50);
  expect(lastEntered(sent)).toBe(monthId);

  await pointAt(page, day);
  await expect.poll(() => lastEntered(sent)).toBe(dayId);
  const onMonth = await inkPixels(page, month);
  await iPad.addStrokes(monthId, [thick(line({ x: 60, y: 600 }, { x: 1600, y: 60 }))]);
  await expect.poll(() => inkPixels(page, month)).toBeGreaterThan(onMonth + 50);

  await pointAt(page, month);
  await expect.poll(() => lastEntered(sent)).toBe(monthId);
});

async function showMonth(page: Page, months: number) {
  await show(page, "Month");
  await backToToday(page);
  for (let step = 0; step < months; step += 1) {
    await page.getByRole("button", { name: "Next month" }).click();
  }
  const name = await describeMonthInBrowser(page, months);
  await expect(page.getByLabel(name, { exact: true })).toBeVisible();
}

function pageIdsOf(page: Page, months: number, day: number) {
  return page.evaluate(
    ([ahead, of]) => {
      const now = new Date();
      const date = new Date(now.getFullYear(), now.getMonth() + ahead, of);
      const pad = (value: number) => String(value).padStart(2, "0");
      const month = `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
      return { monthId: `month:${month}`, dayId: `day:${month}-${pad(date.getDate())}` };
    },
    [months, day] as const,
  );
}

function thick(samples: ReturnType<typeof line>) {
  return { samples, tool: Tool.MONOLINE, size: 12 };
}

async function pointAt(page: Page, sheet: Locator) {
  const box = await boxOf(sheet);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 4 });
}

function lastEntered(sent: Sent): string {
  const enter = sent().findLast(({ case: kind }) => kind === "enter");
  return enter?.case === "enter" ? enter.value.pageId : "";
}
