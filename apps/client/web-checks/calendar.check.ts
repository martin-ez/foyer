import { expect, type Locator, type Page, test } from "@playwright/test";
import {
  bundleBuildTimeout,
  closeMenuOf,
  fingerOn,
  menuOf,
  openAddress,
  openAddressOf,
  openApp,
  openMenu,
  rowOf,
  stopTyping,
  titleOf,
  turnInto,
  untilNothingMoves,
} from "./app";
import { onlyPhone } from "./browser";
import { dayFromNow, wordsOf } from "./days";
import { holdingFingerOn } from "./fingers";
import { saveScreenshot } from "./screenshot";

const hourTall = 44;

test.beforeEach(async ({ page }) => {
  test.setTimeout(bundleBuildTimeout + 30_000);
  await openApp(page);
});

test(
  "the month turns with a swipe, and a day opens from it and turns too",
  { tag: onlyPhone },
  async ({ page }, testInfo) => {
    const [today, tomorrow] = [dayFromNow(0), dayFromNow(1)];
    await goToCalendar(page, today.month);
    await saveScreenshot(page, testInfo, "month");

    const { width = 0 } = page.viewportSize() ?? {};
    const middle = (page.viewportSize()?.height ?? 0) / 2;
    const finger = await fingerOn(page);
    await finger.down(width - 60, middle);
    await finger.slideTo(60, middle);
    await finger.up();
    const now = new Date();
    const last = wordsOf(new Date(now.getFullYear(), now.getMonth() + 2, 0));
    await expect(titleOf(page, last.month)).toBeVisible();
    await expect(page.getByRole("link", { name: new RegExp(`^${last.long}`) })).toBeVisible();
    await page.getByRole("button", { name: "Today", exact: true }).click();
    await expect(titleOf(page, today.month)).toBeVisible();
    await untilNothingMoves(page);

    await page.getByRole("link", { name: new RegExp(`^${today.long}`) }).click();
    await expect(titleOf(page, today.title)).toBeVisible();
    await untilNothingMoves(page);
    await saveScreenshot(page, testInfo, "day");
    const next = page.getByRole("button", { name: "The day after" });
    await next.click();
    await expect(titleOf(page, tomorrow.title)).toBeVisible();
    for (let tap = 0; tap < 3; tap += 1) await next.click();
    await expect(titleOf(page, dayFromNow(4).title)).toBeVisible();
    await page.goBack();
    await expect(titleOf(page, today.month)).toBeVisible();
  },
);

test("a swipe on the month lets go of the page of the day it started on", {
  tag: onlyPhone,
}, async ({ page }) => {
  await goToCalendar(page, dayFromNow(0).month);
  const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
  const dayTitles = page.getByRole("heading", {
    level: 1,
    name: /^[A-Z][a-z]+day \d+$/,
    includeHidden: true,
  });
  const finger = await fingerOn(page);

  await finger.down(width - 60, height / 2);
  await expect(dayTitles).not.toHaveCount(0);
  await finger.slideTo(60, height / 2);
  await expect(dayTitles).toHaveCount(0);
  await finger.up();
  await expect(titleOf(page, monthFromNow(1))).toBeVisible();
  await untilNothingMoves(page);

  await finger.down(width - 60, height / 2);
  await finger.slideTo(60, height / 2);
  await finger.up();
  await expect(titleOf(page, monthFromNow(2))).toBeVisible();
  await untilNothingMoves(page);
  await expect(dayTitles).toHaveCount(0);
});

test("a swipe still opens the menu after a second finger lands while the first turns the month", {
  tag: onlyPhone,
}, async ({ page }) => {
  await goToCalendar(page, dayFromNow(0).month);
  const session = await page.context().newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", ...touchPoints: object[]) =>
    session.send("Input.dispatchTouchEvent", { type, touchPoints } as never);
  const { height } = page.viewportSize() ?? { height: 0 };
  const first = (x: number) => ({ id: 1, x, y: height / 2 });
  const second = { id: 2, x: 200, y: height / 2 + 100 };

  await touch("touchStart", first(330));
  for (const x of [300, 270, 240]) await touch("touchMove", first(x));
  await touch("touchStart", first(240), second);
  await touch("touchEnd", first(240));
  await touch("touchEnd");
  await untilNothingMoves(page);

  const finger = await fingerOn(page);
  await finger.down(10, height / 2);
  await finger.slideTo(300, height / 2);
  await finger.up();
  await expect(closeMenuOf(page)).toBeVisible();
});

test("a day of the next month turns the month once it's opened, not when it's only touched", {
  tag: onlyPhone,
}, async ({ page }) => {
  await goToCalendar(page, dayFromNow(0).month);
  const { month, turns, firstOfNext } = nearestMonthEndingMidweek();
  for (let turn = 0; turn < turns; turn += 1) {
    await page.getByRole("button", { name: "The month after" }).click();
    await untilNothingMoves(page);
  }
  await expect(titleOf(page, month)).toBeVisible();
  const day = page.getByRole("link", { name: new RegExp(`^${firstOfNext.long}`) });
  await expect(day).toBeVisible();

  const { x = 0, y = 0 } = (await day.boundingBox()) ?? {};
  const finger = await fingerOn(page);
  await finger.down(x + 20, y + 40);
  await finger.slideTo(x + 20, y - 40);
  await finger.up();
  await page.waitForTimeout(500);
  await expect(titleOf(page, month)).toBeVisible();

  await day.click();
  await expect(titleOf(page, firstOfNext.title)).toBeVisible();
  await page.goBack();
  await expect(titleOf(page, firstOfNext.month)).toBeVisible();
});

test(
  "something held goes with the finger, to the next day too, and once when it repeats",
  { tag: onlyPhone },
  async ({ page }, testInfo) => {
    const [tomorrow, after] = [dayFromNow(1), dayFromNow(2)];
    await openAddress(page, tomorrow.iso);
    await expect(titleOf(page, tomorrow.title)).toBeVisible();
    const swimming = rowOf(page, "Leo’s swimming, 17:00 to 18:00");
    await swimming.scrollIntoViewIfNeeded();
    await untilNothingMoves(page);
    const { x, y } = await middleOf(swimming);
    const { width = 0 } = page.viewportSize() ?? {};

    const finger = await holdingFingerOn(page);
    await finger.hold({ x, y }, "Leo’s swimming");
    await finger.slideTo({ x, y: y - 2 * hourTall });
    await finger.lift();
    await expect(rowOf(page, "Leo’s swimming, 15:00 to 16:00")).toBeVisible();
    await expect(page.getByRole("status")).toContainText("is tomorrow, 15:00, just this once");
    await expect(page.getByRole("button", { name: "Move them all" })).toBeVisible();
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(swimming).toBeVisible();

    await finger.hold({ x, y }, "Leo’s swimming");
    await finger.slideTo({ x: width - 6, y });
    await expect(titleOf(page, after.title)).toBeVisible();
    await saveScreenshot(page, testInfo, "event-held");
    await finger.slideTo({ x, y });
    await finger.lift();
    await expect(rowOf(page, "Leo’s swimming")).toBeVisible();
    await expect(page.getByRole("status")).toContainText(/is on .*, just this once/);
  },
);

test(
  "a tap on an hour starts something there, for someone to name, and the month counts it",
  { tag: onlyPhone },
  async ({ page }, testInfo) => {
    const day = dayFromNow(3);
    await openAddress(page, day.iso);
    await expect(titleOf(page, day.title)).toBeVisible();
    await untilNothingMoves(page);
    const hours = page.getByRole("button", { name: "Add something at an hour" }).first();
    const box = await hours.boundingBox();

    await page.touchscreen.tap((box?.x ?? 0) + 120, (box?.y ?? 0) + 150);
    await expect(page.getByRole("textbox", { name: "Name" })).toBeFocused();
    await page.keyboard.type("Dentist");
    await saveScreenshot(page, testInfo, "named-at-an-hour");
    await page.keyboard.press("Enter");

    await expect(rowOf(page, "Dentist, 10:00 to 11:00")).toBeVisible();
    const above = page.getByRole("navigation", { name: "Pages above" });
    await above.getByRole("button", { name: `Back to ${day.month}` }).click();
    await expect(page.getByRole("link", { name: `${day.long}, 2 events` })).toBeVisible();
  },
);

test("something held by its lower edge ends later, and Escape leaves it as it was", {
  tag: onlyPhone,
}, async ({ page }) => {
  const tomorrow = dayFromNow(1);
  await openAddress(page, tomorrow.iso);
  await expect(titleOf(page, tomorrow.title)).toBeVisible();
  const swimming = rowOf(page, "Leo’s swimming, 17:00 to 18:00");
  await expect(swimming).toBeVisible();
  await swimming.evaluate((block) => block.scrollIntoView({ block: "center" }));
  await untilNothingMoves(page);
  const { x = 0, y = 0, height = 0 } = (await swimming.boundingBox()) ?? {};
  const edge = { x: x + 80, y: y + height - 5 };

  const finger = await holdingFingerOn(page);
  await finger.hold(edge, "Leo’s swimming");
  await finger.slideTo({ ...edge, y: edge.y + hourTall });
  await page.keyboard.press("Escape");
  await finger.lift();
  await expect(titleOf(page, tomorrow.title)).toBeVisible();
  await expect(swimming).toBeVisible();

  await finger.hold(edge, "Leo’s swimming");
  await finger.slideTo({ ...edge, y: edge.y + hourTall });
  await finger.lift();
  await expect(rowOf(page, "Leo’s swimming, 17:00 to 19:00")).toBeVisible();
});

test("a day's tasks unfold above its hours, to be ticked", { tag: onlyPhone }, async ({ page }) => {
  const today = dayFromNow(0);
  await openAddress(page, today.iso);
  await expect(titleOf(page, today.title)).toBeVisible();
  const toDo = page.getByRole("button", { name: /^\d+ to do$/ }).first();
  const before = Number.parseInt((await toDo.textContent()) ?? "", 10);
  const tick = page.getByRole("button", { name: "Tick Pay the plumber" });
  await expect(tick).toBeHidden();

  await toDo.click();
  await tick.click();

  await expect(page.getByRole("button", { name: `${before - 1} to do` })).toBeVisible();
  await expect(page.getByRole("button", { name: "Untick Pay the plumber" })).toBeVisible();
});

test("a task carried to the next day goes there without a time, let go above its hours", {
  tag: onlyPhone,
}, async ({ page }) => {
  const [today, tomorrow] = [dayFromNow(0), dayFromNow(1)];
  await openAddress(page, today.iso);
  await expect(titleOf(page, today.title)).toBeVisible();
  const toDo = page.getByRole("button", { name: /^\d+ to do$/ }).first();
  const aboveHours = await middleOf(toDo);
  await toDo.click();
  const plumber = rowOf(page, "Pay the plumber");
  await plumber.scrollIntoViewIfNeeded();
  await untilNothingMoves(page);
  const { x, y } = await middleOf(plumber);
  const { width = 0 } = page.viewportSize() ?? {};

  const finger = await holdingFingerOn(page);
  await finger.hold({ x, y }, "Pay the plumber");
  await finger.slideTo({ x: width - 6, y });
  await expect(titleOf(page, tomorrow.title)).toBeVisible();
  await finger.slideTo({ x, y: aboveHours.y });
  await finger.lift();

  await expect(page.getByRole("button", { name: "Tick Pay the plumber" })).toBeVisible();
});

test("a task that loses its time says where it is only while the day's tasks are folded", {
  tag: onlyPhone,
}, async ({ page }) => {
  const day = dayFromNow(3);
  await openAddress(page, day.iso);
  await expect(titleOf(page, day.title)).toBeVisible();
  await untilNothingMoves(page);
  const hours = page.getByRole("button", { name: "Add something at an hour" }).first();
  const box = await hours.boundingBox();
  await page.touchscreen.tap((box?.x ?? 0) + 120, (box?.y ?? 0) + 150);
  await expect(page.getByRole("textbox", { name: "Name" })).toBeFocused();
  await page.keyboard.type("Ring the bank");
  await turnInto(page, "Task");
  await stopTyping(page);
  const atHour = rowOf(page, "Ring the bank, 10:00 to 11:00");
  await expect(atHour).toBeVisible();

  const finger = await holdingFingerOn(page);
  const takeItsTime = async () => {
    await untilNothingMoves(page);
    const { x, y } = await middleOf(atHour);
    await finger.hold({ x, y }, "Ring the bank");
    await finger.slideTo({ x, y: (await middleOf(titleOf(page, day.title))).y + 60 });
    await finger.lift();
    await expect(atHour).toHaveCount(0);
  };
  const says = page.getByRole("status");
  await takeItsTime();
  await expect(says).toContainText("“Ring the bank” is on");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(atHour).toBeVisible();

  await page
    .getByRole("button", { name: /^(\d+|Nothing) to do$/ })
    .first()
    .click();
  await takeItsTime();
  await expect(page.getByRole("button", { name: "Tick Ring the bank" })).toBeVisible();
  await expect(says).toBeEmpty();
});

test(
  "a bill carried to the next day is due then from then on, and never at an hour",
  { tag: onlyPhone },
  async ({ page }, testInfo) => {
    const [due, after, monthAfter] = [rentDay(0), rentDay(1), rentDay(1, 1)];
    const toDo = page.getByRole("button", { name: /^\d+ to do$/ }).first();
    await openAddress(page, due.iso);
    await expect(titleOf(page, due.title)).toBeVisible();
    await toDo.click();
    const rent = rowOf(page, "Rent");
    await expect(rent).toBeVisible();
    await expect(page.getByText("2,100").first()).toBeVisible();
    await untilNothingMoves(page);
    await saveScreenshot(page, testInfo, "bill-on-its-day");
    const { x, y } = await middleOf(rent);
    const { width = 0 } = page.viewportSize() ?? {};

    const finger = await holdingFingerOn(page);
    await finger.hold({ x, y }, "Rent");
    await finger.slideTo({ x: width - 6, y: y + 5 * hourTall });
    await expect(titleOf(page, after.title)).toBeVisible();
    await finger.slideTo({ x, y: y + 5 * hourTall });
    await saveScreenshot(page, testInfo, "bill-held");
    await finger.lift();

    await expect(page.getByRole("status")).toContainText(/“Rent” is due .*, then every month/);
    await expect(rent).toBeVisible();
    await saveScreenshot(page, testInfo, "bill-moved");
    await openAddress(page, monthAfter.iso);
    await expect(titleOf(page, monthAfter.title)).toBeVisible();
    await toDo.click();
    await expect(rent).toBeVisible();
  },
);

test("a space's page says what's next in it, which is a line of it too", async ({
  page,
}, testInfo) => {
  await openAddressOf(page, "Garden");
  const comingUp = page.getByRole("heading", { name: "Coming up" });
  const pots = page.getByRole("link", { name: /^Bring the lemon pots inside/ });
  await expect(comingUp).toBeVisible();
  await expect(pots).toHaveCount(2);
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "coming-up");

  await pots.first().click();
  await expect(titleOf(page, "Bring the lemon pots inside")).toBeVisible();
  await page.goBack();
  await expect(titleOf(page, "Bring the lemon pots inside")).toBeHidden();
  await expect(pots.first()).toBeFocused();

  await page.getByRole("button", { name: "Tick Bring the lemon pots inside" }).first().click();
  await expect(comingUp).toBeHidden();
  await expect(pots).toHaveCount(1);
});

async function goToCalendar(page: Page, month: string) {
  await openMenu(page);
  await menuOf(page).getByRole("button", { name: "Calendar" }).click();
  await expect(titleOf(page, month)).toBeVisible();
  await untilNothingMoves(page);
}

function monthFromNow(away: number): string {
  const now = new Date();
  return wordsOf(new Date(now.getFullYear(), now.getMonth() + away, 1)).month;
}

async function middleOf(block: Locator) {
  const { x = 0, y = 0, height = 0 } = (await block.boundingBox()) ?? {};
  return { x: x + 80, y: y + height / 3 };
}

function nearestMonthEndingMidweek() {
  const now = new Date();
  const firstAfter = (turns: number) => new Date(now.getFullYear(), now.getMonth() + turns + 1, 1);
  const monday = 1;
  const turns = [0, 1].find((each) => firstAfter(each).getDay() !== monday) ?? 0;
  const shown = new Date(now.getFullYear(), now.getMonth() + turns, 1);
  return { month: wordsOf(shown).month, turns, firstOfNext: wordsOf(firstAfter(turns)) };
}

function rentDay(daysAfter: number, monthsAfter = 0) {
  const now = new Date();
  const next = now.getDate() === 1 ? 0 : 1;
  return wordsOf(new Date(now.getFullYear(), now.getMonth() + next + monthsAfter, 1 + daysAfter));
}
