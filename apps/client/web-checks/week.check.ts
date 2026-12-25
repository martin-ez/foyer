import { expect, type Locator, type Page, test } from "@playwright/test";
import {
  brokenWords,
  bundleBuildTimeout,
  drag,
  dragByDots,
  menuOf,
  middleOf,
  openAddress,
  openApp,
  pageOf,
  reopenWithTextOf,
  rowOf,
  titleOf,
  untilNothingMoves,
} from "./app";
import { onlyWide } from "./browser";
import { type DayWords, dayFromNow, weekFromNow } from "./days";
import { holdingFingerOn } from "./fingers";
import { saveScreenshot } from "./screenshot";
import { headingOf, hourTall, openCalendar, pointAt } from "./week";

const upright = { width: 834, height: 1194 };

const [monday, tuesday, wednesday, thursday, friday] = weekFromNow(1) as [
  DayWords,
  DayWords,
  DayWords,
  DayWords,
  DayWords,
];

test.beforeEach(async ({ page }) => {
  test.setTimeout(bundleBuildTimeout + 30_000);
  await openApp(page);
});

test(
  "something drawn on the week is named there, and goes where it's dragged",
  { tag: onlyWide },
  async ({ page }, testInfo) => {
    await goToNextWeek(page);
    await drag(page, await pointAt(page, tuesday, 9), await pointAt(page, tuesday, 10.5));
    await nameIt(page, "Dentist");
    await expect(rowOf(page, "Dentist, 9:00 to 10:30")).toBeVisible();

    await drag(
      page,
      await middleOf(rowOf(page, "Dentist")),
      await pointAt(page, thursday, 11.75),
      () => saveScreenshot(page, testInfo, "week-held"),
    );
    await expect(rowOf(page, "Dentist, 11:00 to 12:30")).toBeVisible();
    await expect(says(page)).toBeEmpty();

    const box = await rowOf(page, "Dentist").boundingBox();
    const edge = { x: (box?.x ?? 0) + 30, y: (box?.y ?? 0) + (box?.height ?? 0) - 3 };
    await drag(page, edge, { ...edge, y: edge.y + hourTall });
    await expect(rowOf(page, "Dentist, 11:00 to 13:30")).toBeVisible();

    await drag(page, await middleOf(rowOf(page, "Dentist")), await headingOf(page, friday));
    await expect(rowOf(page, "Dentist, 11:00")).toHaveCount(0);
    await page.keyboard.press("Control+z");
    await expect(rowOf(page, "Dentist, 11:00 to 13:30")).toBeVisible();
  },
);

test(
  "something drawn over days lasts them all, and ends where its right end is dragged",
  { tag: onlyWide },
  async ({ page }, testInfo) => {
    await goToNextWeek(page);
    await drag(page, await headingOf(page, monday), await headingOf(page, wednesday));
    await nameIt(page, "Trip to Porto");
    const trip = rowOf(page, "Trip to Porto");
    const box = await trip.boundingBox();
    const end = {
      x: (box?.x ?? 0) + (box?.width ?? 0) - 4,
      y: (box?.y ?? 0) + (box?.height ?? 0) / 2,
    };
    await drag(page, end, { ...end, x: (await headingOf(page, friday)).x });
    await expect.poll(async () => (await trip.boundingBox())?.width).toBeGreaterThan(400);

    await show(page, "Month");
    await expect(trip).toBeVisible();
    await saveScreenshot(page, testInfo, "wide-month");
  },
);

test(
  "in larger text with a day open beside the week, words are whole and days say what fits",
  { tag: onlyWide },
  async ({ page }, testInfo) => {
    const [today, week] = [dayFromNow(0), weekFromNow(0)];
    await reopenWithTextOf(page, 28, "Today");
    await openCalendar(page);
    const { x, y } = await headingOf(page, today);
    await page.touchscreen.tap(x, y);
    await expect(titleOf(page, today.title)).toBeVisible();
    await untilNothingMoves(page);

    for (const title of await page.getByRole("heading", { level: 1 }).all()) {
      expect(await brokenWords(title)).toEqual([]);
    }
    for (const { long } of week) {
      const names = page.getByText(new RegExp(`^${long[0]}(${long[1]}${long[2]}?)?$`));
      expect(await isAnyInside(names, rowOf(page, long)), `${long} says its name`).toBe(true);
    }
    await saveScreenshot(page, testInfo, "week-and-day-larger-text");

    await reopenWithTextOf(page, 32, today.title);
    const row = pageOf(page, today.title).getByRole("link", { name: "Boiler service" });
    await row.hover();
    await expect(page.getByRole("button", { name: "Open Boiler service" })).toBeVisible();
    await expect(page.getByText("6 to do", { exact: true })).toHaveCount(0);
    const day = pageOf(page, today.title);
    await expect(day.getByText("every year", { exact: true })).toBeVisible();
    expect(await brokenWords(day)).toEqual([]);
    await saveScreenshot(page, testInfo, "week-and-day-largest-text");
  },
);

test("something moved in the month is on its new day by its name, without a message", {
  tag: onlyWide,
}, async ({ page }) => {
  await goToNextWeek(page);
  await drag(page, await pointAt(page, tuesday, 9), await pointAt(page, tuesday, 10));
  await nameIt(page, "Dentist");
  await show(page, "Month");
  const dentist = rowOf(page, "Dentist");
  const before = await middleOf(dentist);

  await drag(page, before, await headingOf(page, thursday));

  await expect.poll(async () => (await middleOf(dentist)).x).toBeGreaterThan(before.x + 100);
  await expect(page.getByText("“Dentist” is on Thu")).toBeAttached();
  await expect(says(page)).toBeEmpty();
});

test("the week turns with a swipe, and a held finger moves something on it", {
  tag: onlyWide,
}, async ({ page }) => {
  await openCalendar(page);
  const finger = await holdingFingerOn(page);
  const heading = page.getByRole("link", { name: new RegExp(`^${monday.long}`) });
  await finger.press({ x: 900, y: 600 });
  await finger.slideTo({ x: 400, y: 600 });
  await finger.lift();
  await expect(heading.first()).toBeInViewport();
  await untilNothingMoves(page);

  const there = await pointAt(page, tuesday, 9);
  await page.touchscreen.tap(there.x, there.y + 5);
  await nameIt(page, "Dentist");
  const dentist = await middleOf(rowOf(page, "Dentist, 9:00 to 10:00"));
  await finger.hold(dentist, "Dentist");
  await finger.slideTo({ ...dentist, y: dentist.y + 2 * hourTall });
  await finger.lift();
  await expect(rowOf(page, "Dentist, 11:00 to 12:00")).toBeVisible();
});

test(
  "a task from Today's list gets its time from the hours beside it, and loses it on the list",
  { tag: onlyWide },
  async ({ page }, testInfo) => {
    const hours = pageOf(page, "Today, hour by hour");
    const plumber = hours.getByRole("link", { name: "Pay the plumber" });
    await expect(hours).toBeVisible();
    await dragByDots(page, "Pay the plumber", await pointAt(page, dayFromNow(0), 13.1), () =>
      saveScreenshot(page, testInfo, "given-an-hour"),
    );
    await expect(plumber).toHaveAccessibleName(/13:00/);

    await drag(page, await middleOf(plumber), await middleOf(pageOf(page, "Today")));
    await expect(plumber).toHaveCount(0);
    await page.keyboard.press("Control+z");
    await expect(plumber).toBeVisible();

    await plumber.click();
    await expect(titleOf(page, "Pay the plumber")).toBeVisible();
    await expect(hours).toHaveCount(0);
    await page.getByRole("button", { name: "Close Pay the plumber" }).click();
    await expect(hours).toBeVisible();
  },
);

test(
  "a message leaves the tools in reach for what someone names at an hour of today, and its Undo too",
  { tag: onlyWide },
  async ({ page }, testInfo) => {
    const today = dayFromNow(0);
    const trip = menuOf(page).getByRole("button", { name: "Kyoto trip" });
    await dragByDots(page, "Pay the plumber", trip);
    await expect(says(page)).toContainText(
      "“Pay the plumber” is in Kyoto trip, which only you see",
    );
    const free = await pointAt(page, today, 11.6);
    await page.mouse.click(free.x, free.y);
    await expect(page.getByRole("textbox", { name: "Name" })).toBeFocused();
    await untilNothingMoves(page);
    await saveScreenshot(page, testInfo, "message-over-naming");

    const space = page.getByRole("button", { name: "Space: Inbox" });
    await space.click({ trial: true, timeout: 1000 });
    await says(page).getByRole("button", { name: "Undo" }).click();
    await expect(says(page)).toBeEmpty();
  },
);

test(
  "a day opens beside the week, of which an upright iPad then shows three days",
  { tag: onlyWide },
  async ({ page }, testInfo) => {
    await page.setViewportSize(upright);
    await goToNextWeek(page);
    await rowOf(page, wednesday.long).click({ position: { x: 14, y: 14 } });
    await expect(titleOf(page, wednesday.title)).toBeVisible();
    await untilNothingMoves(page);
    const days = pageOf(page, "Calendar").getByRole("button", { name: /^Add something at/ });
    await expect(days).toHaveCount(3);
    await saveScreenshot(page, testInfo, "three-days");

    await page.getByRole("button", { name: `Close ${wednesday.title}` }).click();
    await expect(days).toHaveCount(7);
  },
);

test("a line dragged from a page to the week gets that day", { tag: onlyWide }, async ({
  page,
}) => {
  await openAddress(page, tuesday.iso);
  await expect(titleOf(page, tuesday.title)).toBeVisible();
  await page.getByRole("button", { name: "Add something", exact: true }).click();
  await page.keyboard.type("Buy ice");
  await page.keyboard.press("Escape");
  await untilNothingMoves(page);

  await dragByDots(page, "Buy ice", await headingOf(page, thursday));

  await expect(says(page)).toContainText("“Buy ice” is on Thu");
  await expect(pageOf(page, tuesday.title).getByRole("textbox")).toHaveCount(0);
});

const says = (page: Page) => page.getByRole("status");

async function show(page: Page, what: "Week" | "Month") {
  await page.getByRole("button", { name: what, exact: true }).click();
  await untilNothingMoves(page);
}

async function isAnyInside(things: Locator, around: Locator): Promise<boolean> {
  const all = await Promise.all((await things.all()).map((thing) => thing.boundingBox()));
  const { x = 0, y = 0, width = 0, height = 0 } = (await around.boundingBox()) ?? {};
  return all.some(
    (it) =>
      it !== null &&
      it.x >= x &&
      it.y >= y &&
      it.x + it.width <= x + width &&
      it.y + it.height <= y + height,
  );
}

async function goToNextWeek(page: Page) {
  await openCalendar(page);
  await page.getByRole("button", { name: "The week after" }).click();
  await expect(rowOf(page, monday.long)).toBeInViewport();
  await untilNothingMoves(page);
}

async function nameIt(page: Page, name: string) {
  await expect(page.getByRole("textbox", { name: "Name" })).toBeFocused();
  await page.keyboard.type(name);
  await page.keyboard.press("Enter");
  await expect(rowOf(page, name)).toBeVisible();
}
