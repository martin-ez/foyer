import { expect, type Page, test } from "@playwright/test";
import {
  bundleBuildTimeout,
  fingerOn,
  menuOf,
  middleOf,
  openApp,
  openMenu,
  rowOf,
  titleOf,
  untilNothingMoves,
} from "./app";
import { onlyPhone } from "./browser";
import { type DayWords, dayFromNow, wordsOf } from "./days";
import { holdingFingerOn } from "./fingers";
import { saveScreenshot } from "./screenshot";
import { headingOf, hourTall, pointAt } from "./week";

const [yesterday, today, tomorrow, after, third] = [-1, 0, 1, 2, 3].map(dayFromNow) as [
  DayWords,
  DayWords,
  DayWords,
  DayWords,
  DayWords,
];

test.beforeEach(async ({ page }) => {
  test.setTimeout(bundleBuildTimeout + 30_000);
  await openApp(page);
  await openMenu(page);
  await menuOf(page).getByRole("button", { name: "Calendar" }).click();
  await expect(titleOf(page, today.month)).toBeVisible();
});

test(
  "a phone's calendar goes from the month to three days, which turn by three with an arrow, and back",
  { tag: onlyPhone },
  async ({ page }, testInfo) => {
    await saveScreenshot(page, testInfo, "phone-month-with-week");
    await show(page, "Week");
    await expectDays(page, [yesterday, today, tomorrow]);
    await saveScreenshot(page, testInfo, "phone-week");

    await page.getByRole("button", { name: "The days before" }).click();
    await expectDays(page, [-4, -3, -2].map(dayFromNow));
    await page.getByRole("button", { name: "The days after" }).click();
    await expectDays(page, [yesterday, today, tomorrow]);

    await rowOf(page, tomorrow.long).click({ position: { x: 14, y: 14 } });
    await expect(titleOf(page, tomorrow.title)).toBeVisible();
    await untilNothingMoves(page);
    await page.getByRole("button", { name: "The day after" }).click();
    await expect(titleOf(page, after.title)).toBeVisible();
    await untilNothingMoves(page);
    await page.goBack();
    await expect(rowOf(page, after.long)).toBeInViewport();

    await show(page, "Month");
    await expect(page.getByRole("button", { name: "The month after" })).toBeVisible();
    await expect(page.getByRole("link", { name: /^\w+ 15 \w+/ })).toBeVisible();
  },
);

test("a finger moves a phone's days by as many as it goes, and by three with a flick", {
  tag: onlyPhone,
}, async ({ page }) => {
  await show(page, "Week");
  const swipe = await swipesByDays(page);

  await swipe.slowly(-1.1);
  await expectDays(page, [today, tomorrow, after]);
  await rowOf(page, tomorrow.long).click({ position: { x: 14, y: 14 } });
  await expect(titleOf(page, tomorrow.title)).toBeVisible();
  await untilNothingMoves(page);
  await page.goBack();
  await expectDays(page, [today, tomorrow, after]);
  await swipe.slowly(-1.9);
  await expectDays(page, [after, third, dayFromNow(4)]);
  await swipe.slowly(0.3);
  await expectDays(page, [after, third, dayFromNow(4)]);
  await page.getByRole("button", { name: "Today", exact: true }).click();
  await expectDays(page, [yesterday, today, tomorrow]);

  await swipe.quickly(-0.5);
  await expectDays(page, [after, third, dayFromNow(4)]);
  await swipe.quickly(2);
  await expectDays(page, [yesterday, today, tomorrow]);

  await swipe.quickly(-0.5);
  await swipe.quickly(-0.5);
  await expectDays(page, [5, 6, 7].map(dayFromNow));
});

test("a tap right after a hard flick over a phone's calendar still counts", {
  tag: onlyPhone,
}, async ({ page }) => {
  const { width = 0, height = 0 } = page.viewportSize() ?? {};
  const finger = await fingerOn(page);
  const flickThenTap = async (name: string) => {
    await untilNothingMoves(page);
    const { x, y } = await middleOf(page.getByRole("button", { name }));
    await finger.down(width - 40, height / 2);
    await finger.flickTo(40, height / 2);
    await finger.up();
    await page.touchscreen.tap(x, y);
  };
  await flickThenTap("The month after");
  await expect(titleOf(page, monthFromNow(2))).toBeVisible();
  await untilNothingMoves(page);
  await page.getByRole("button", { name: "Today", exact: true }).click();
  await expect(titleOf(page, today.month)).toBeVisible();

  await show(page, "Week");
  await flickThenTap("The days after");
  await expectDays(page, [5, 6, 7].map(dayFromNow));
});

test("a swipe on a trackpad turns a narrow week by three days", { tag: onlyPhone }, async ({
  page,
}) => {
  await show(page, "Week");
  const { x, y } = await pointAt(page, today, 12, 0);
  await page.mouse.move(x, y);
  await page.mouse.wheel(300, 0);
  await expectDays(page, [after, third, dayFromNow(4)]);
  await page.mouse.wheel(-300, 0);
  await expectDays(page, [yesterday, today, tomorrow]);
});

test("a phone's week keeps the hours in sight as other days come in", { tag: onlyPhone }, async ({
  page,
}) => {
  await show(page, "Week");
  const { width = 0, height = 0 } = page.viewportSize() ?? {};
  const finger = await fingerOn(page);
  await finger.down(width / 2, height - 200);
  await finger.slideTo(width / 2, height - 200 - 4 * hourTall);
  await finger.up();
  await untilNothingMoves(page);
  const noon = (await pointAt(page, today, 12, 0)).y;
  const noonMovedOn = async (day: DayWords) => Math.abs((await pointAt(page, day, 12, 0)).y - noon);

  const swipe = await swipesByDays(page);
  await swipe.slowly(-1);
  await expectDays(page, [today, tomorrow, after]);
  expect(await noonMovedOn(today)).toBeLessThan(hourTall);
  await swipe.quickly(-0.5);
  await expectDays(page, [3, 4, 5].map(dayFromNow));
  expect(await noonMovedOn(third)).toBeLessThan(hourTall);
});

test("only the three days in sight of a phone's week can be reached", { tag: onlyPhone }, async ({
  page,
}) => {
  await show(page, "Week");
  const swipe = await swipesByDays(page);
  await swipe.slowly(-1);
  await expectDays(page, [today, tomorrow, after]);
  for (const { long } of [yesterday, third]) await expect(rowOf(page, long)).toHaveCount(0);
});

test("a phone's title stays as the calendar moves under it, and changes with the month", {
  tag: onlyPhone,
}, async ({ page }) => {
  const next = monthFromNow(1);
  const { width = 0, height = 0 } = page.viewportSize() ?? {};
  const finger = await fingerOn(page);
  await untilNothingMoves(page);
  const place = await titleOf(page, today.month).boundingBox();

  await finger.down(width - 60, height / 2);
  await finger.slideTo(60, height / 2);
  expect(await titleOf(page, today.month).boundingBox()).toEqual(place);
  await finger.up();
  await expect(titleOf(page, next)).toBeVisible();
  await expect(titleOf(page, today.month)).toHaveCount(0);
  await untilNothingMoves(page);

  await page.getByRole("button", { name: "Today", exact: true }).click();
  await expect(titleOf(page, today.month)).toBeVisible();
  await untilNothingMoves(page);
  await show(page, "Week");
  const swipe = await swipesByDays(page);
  for (let days = 0; !(await titleOf(page, next).isVisible()); days += 3) {
    expect(days).toBeLessThan(33);
    await swipe.quickly(-0.5);
    await untilNothingMoves(page);
  }
  expect((await titleOf(page, next).boundingBox())?.y).toBe(place?.y);
});

test(
  "something named at an hour of a phone's three days goes with a finger, and past the screen's edge",
  { tag: onlyPhone },
  async ({ page }, testInfo) => {
    await show(page, "Week");
    const free = await pointAt(page, tomorrow, 8, 0);
    await page.touchscreen.tap(free.x, free.y + 5);
    await expect(page.getByRole("textbox", { name: "Name" })).toBeFocused();
    await page.keyboard.type("Dentist");
    await untilNothingMoves(page);
    await saveScreenshot(page, testInfo, "phone-week-named");
    await page.keyboard.press("Enter");
    const dentist = rowOf(page, "Dentist, 8:00 to 9:00");
    await expect(dentist).toBeVisible();
    await expectDays(page, [yesterday, today, tomorrow]);

    const finger = await holdingFingerOn(page);
    const from = await middleOf(dentist);
    await finger.hold(from, "Dentist");
    const { x } = await headingOf(page, yesterday);
    await finger.slideTo({ x, y: from.y + hourTall });
    await finger.lift();
    await expect(rowOf(page, "Dentist, 9:00 to 10:00")).toBeVisible();
    await untilNothingMoves(page);

    const { width = 0 } = page.viewportSize() ?? {};
    const moved = await middleOf(rowOf(page, "Dentist, 9:00 to 10:00"));
    await finger.hold(moved, "Dentist");
    await finger.slideTo({ x: width - 6, y: moved.y });
    await expectDays(page, [2, 3, 4].map(dayFromNow));
    await finger.slideTo(await pointAt(page, third, 9.5, 0));
    await saveScreenshot(page, testInfo, "phone-week-held");
    await finger.lift();
    await expect(rowOf(page, "Dentist, 9:00 to 10:00")).toBeInViewport();
    await page.keyboard.press("Control+z");
    await expect(rowOf(page, "Dentist, 9:00 to 10:00")).not.toBeInViewport();
  },
);

async function swipesByDays(page: Page) {
  const finger = await fingerOn(page);
  const { width = 0, height = 0 } = page.viewportSize() ?? {};
  const swipe = async (daysToTheRight: number, goes: (to: number, y: number) => Promise<void>) => {
    const hours = page.getByRole("button", { name: /^Add something at an hour of / }).first();
    const far = daysToTheRight * ((await hours.boundingBox())?.width ?? 0);
    const from = far < 0 ? width - 40 : 60;
    await finger.down(from, height / 2);
    await goes(from + far, height / 2);
    await finger.up();
  };
  return {
    slowly: (days: number) => swipe(days, finger.slideTo),
    quickly: (days: number) => swipe(days, finger.flickTo),
  };
}

function monthFromNow(months: number): string {
  const day = new Date();
  return wordsOf(new Date(day.getFullYear(), day.getMonth() + months, 1)).month;
}

async function show(page: Page, what: "Week" | "Month") {
  await page.getByRole("button", { name: what, exact: true }).click();
  await expect(page.getByRole("button", { name: what, exact: true, pressed: true })).toBeVisible();
  await untilNothingMoves(page);
}

async function expectDays(page: Page, days: DayWords[]) {
  for (const { long } of days) await expect(rowOf(page, long)).toBeInViewport({ ratio: 0.9 });
  await untilNothingMoves(page);
}
