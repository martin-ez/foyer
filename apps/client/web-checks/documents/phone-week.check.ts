import { expect, type Page, test } from "@playwright/test";
import { onlyPhone } from "../browser";
import { saveScreenshot } from "../screenshot";
import { type DayWords, dayFromNow } from "./days";
import {
  bundleBuildTimeout,
  fingerOn,
  menuOf,
  middleOf,
  openMenu,
  openNewApp,
  rowOf,
  titleOf,
  untilNothingMoves,
} from "./new-app";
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
  await openNewApp(page);
  await openMenu(page);
  await menuOf(page).getByRole("button", { name: "Calendar" }).click();
  await expect(titleOf(page, today.month)).toBeVisible();
});

test(
  "a phone's calendar goes from the month to three days, which turn by three, and back",
  { tag: onlyPhone },
  async ({ page }, testInfo) => {
    await saveScreenshot(page, testInfo, "new-app-phone-month-with-week");
    await show(page, "Week");
    await expectDays(page, [yesterday, today, tomorrow]);
    await saveScreenshot(page, testInfo, "new-app-phone-week");

    const { width = 0, height = 0 } = page.viewportSize() ?? {};
    const finger = await fingerOn(page);
    await finger.down(width - 60, height / 2);
    await finger.slideTo(60, height / 2);
    await finger.up();
    await expectDays(page, [2, 3, 4].map(dayFromNow));
    await page.getByRole("button", { name: "Today", exact: true }).click();
    await expectDays(page, [yesterday, today, tomorrow]);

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

test(
  "something named at an hour of a phone's three days goes with a finger, and past the screen's edge",
  { tag: onlyPhone },
  async ({ page }, testInfo) => {
    await show(page, "Week");
    const free = await pointAt(page, tomorrow, 8);
    await page.touchscreen.tap(free.x, free.y + 5);
    await expect(page.getByRole("textbox", { name: "Name" })).toBeFocused();
    await page.keyboard.type("Dentist");
    await untilNothingMoves(page);
    await saveScreenshot(page, testInfo, "new-app-phone-week-named");
    await page.keyboard.press("Enter");
    const dentist = rowOf(page, "Dentist, 8:00 to 9:00");
    await expect(dentist).toBeVisible();
    await expectDays(page, [yesterday, today, tomorrow]);

    const finger = await fingerOn(page);
    const from = await middleOf(dentist);
    await finger.down(from.x, from.y);
    await page.waitForTimeout(400);
    const { x } = await headingOf(page, yesterday);
    await finger.slideTo(x, from.y + hourTall);
    await finger.up();
    await expect(page.getByRole("status")).toContainText("“Dentist” is on");

    const { width = 0 } = page.viewportSize() ?? {};
    const moved = await middleOf(rowOf(page, "Dentist, 9:00 to 10:00"));
    await finger.down(moved.x, moved.y);
    await page.waitForTimeout(400);
    await finger.slideTo(width - 6, moved.y);
    await expectDays(page, [2, 3, 4].map(dayFromNow));
    const next = await pointAt(page, third, 9.5);
    await finger.slideTo(next.x, next.y);
    await saveScreenshot(page, testInfo, "new-app-phone-week-held");
    await finger.up();
    await expect(rowOf(page, "Dentist, 9:00 to 10:00")).toBeInViewport();
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(rowOf(page, "Dentist, 9:00 to 10:00")).not.toBeInViewport();
  },
);

async function show(page: Page, what: "Week" | "Month") {
  await page.getByRole("button", { name: what, exact: true }).click();
  await expect(page.getByRole("button", { name: what, exact: true, pressed: true })).toBeVisible();
  await untilNothingMoves(page);
}

async function expectDays(page: Page, days: DayWords[]) {
  for (const { long } of days) await expect(rowOf(page, long)).toBeInViewport({ ratio: 0.9 });
  await untilNothingMoves(page);
}
