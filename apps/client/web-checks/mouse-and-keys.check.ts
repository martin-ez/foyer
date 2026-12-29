import { expect, type Page, test } from "@playwright/test";
import {
  bundleBuildTimeout,
  fingerOn,
  goTo,
  openAddressOf,
  openApp,
  pageOf,
  reopenWithTextOf,
  rowOf,
  stopTyping,
  titleOf,
  untilNothingMoves,
  valuesOf,
  wordsPast,
} from "./app";
import { onlyPhone, onlyWide } from "./browser";
import { dayFromNow } from "./days";
import { saveScreenshot } from "./screenshot";
import { openCalendar } from "./week";

const seeds = "Order seeds for spring";
const pots = "Bring the lemon pots inside";

test.beforeEach(async ({ page }) => {
  test.setTimeout(bundleBuildTimeout + 30_000);
  await openApp(page);
  await goTo(page, "Garden");
});

test("the keyboard goes from line to line, and moves, opens, dates and finds things", {
  tag: onlyWide,
}, async ({ page }) => {
  const typedIn = page.locator("textarea:focus");
  await clickIn(page, seeds);
  await page.keyboard.press("ArrowUp");
  await expect(typedIn).toHaveValue(pots);
  await page.keyboard.press("ArrowDown");
  await expect(typedIn).toHaveValue(seeds);

  await page.keyboard.press("Alt+ArrowUp");
  await expect.poll(() => tasksOn(page)).toEqual([seeds, pots]);
  await page.keyboard.press("Alt+ArrowDown");
  await expect.poll(() => tasksOn(page)).toEqual([pots, seeds]);

  await page.keyboard.press("Control+d");
  await expect(page.getByRole("dialog", { name: "Date" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Date" })).toBeHidden();
  await page.keyboard.press("ArrowUp");
  await expect(typedIn).toHaveValue(pots);
  await page.keyboard.press("Control+Enter");
  await expect(titleOf(page, pots)).toBeVisible();

  await page.keyboard.press("Control+k");
  const search = page.getByRole("dialog", { name: "Search" });
  await expect(search.getByRole("textbox", { name: "Search" })).toBeFocused();
  await page.keyboard.type("order the goose");
  await expect(search.getByText("Order the goose").first()).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(titleOf(page, "Order the goose")).toBeVisible();
});

test("the arrow keys go by the lines' new order while one still glides to its place", {
  tag: onlyWide,
}, async ({ page, context }) => {
  const typedIn = page.locator("textarea:focus");
  await clickIn(page, seeds);
  const animations = await context.newCDPSession(page);
  await animations.send("Animation.enable");
  await animations.send("Animation.setPlaybackRate", { playbackRate: 0.02 });

  await page.keyboard.press("Alt+ArrowUp");
  await expect.poll(() => tasksOn(page)).toEqual([seeds, pots]);
  await page.keyboard.press("ArrowDown");
  await expect(typedIn).toHaveValue(pots);
  await page.keyboard.press("ArrowUp");
  await expect(typedIn).toHaveValue(seeds);
});

test("closing a panel gives the keyboard back to what opened it", async ({ page }) => {
  await openAddressOf(page, seeds);
  const addDate = page.getByRole("button", { name: "Add a date" });
  const date = page.getByRole("dialog", { name: "Date" });
  const space = page.getByRole("dialog", { name: "Space" });

  await addDate.press("Enter");
  await expect(date).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(date).toBeHidden();
  await expect(addDate).toBeFocused();

  await addDate.press("Enter");
  const tools = page.getByRole("toolbar", { name: "Tools" });
  await tools.getByRole("button", { name: "Space: Garden" }).press("Enter");
  await expect(space).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(addDate).toBeFocused();

  const menu = page.getByRole("button", { name: "More for this page" });
  await menu.press("Enter");
  await page.getByRole("button", { name: "Space: Garden" }).press("Enter");
  await expect(space).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();
});

test("Enter is done with an amount, and gives the keyboard back to it", async ({ page }) => {
  await goTo(page, "Budget");
  const amount = page.getByRole("button", { name: /^Amount of Phone/ });
  const panel = page.getByRole("dialog", { name: "Amount" });
  await amount.press("Enter");
  await expect(panel).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(panel).toBeHidden();
  await expect(amount).toBeFocused();
});

test("a panel opened for something else takes the keyboard, and gives it back there", async ({
  page,
}) => {
  await goTo(page, "Budget");
  const panel = page.getByRole("dialog", { name: "Amount" });
  const salary = page.getByRole("button", { name: /^Amount of Salary/ });
  await page.getByRole("button", { name: /^Amount of Phone/ }).press("Enter");
  await expect(panel).toBeFocused();
  await salary.press("Enter");
  await expect(panel).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(salary).toBeFocused();
});

test("typing stays stopped once it's stopped from a panel", { tag: onlyPhone }, async ({
  page,
}) => {
  await openAddressOf(page, seeds);
  await titleOf(page, seeds).click();
  await expect(page.locator("textarea:focus")).toHaveValue(seeds);
  await page.keyboard.press("Control+d");
  await expect(page.getByRole("dialog", { name: "Date" })).toBeFocused();
  await stopTyping(page);
  await untilNothingMoves(page);
  await expect(page.locator("textarea:focus")).toHaveCount(0);
  await expect(page.getByRole("toolbar", { name: "Tools" })).toBeHidden();
});

test(
  "the date stands over its line's column, and the wheel turns its month",
  {
    tag: onlyWide,
  },
  async ({ page }, testInfo) => {
    await clickIn(page, seeds);
    await page.getByRole("button", { name: "Give it a date" }).click();
    const panel = page.getByRole("dialog", { name: "Date" });
    const month = panel.locator('[role="grid"]:not([inert] *)');
    await expect(month).toBeVisible();
    const before = (await month.getAttribute("aria-label")) ?? "";
    await saveScreenshot(page, testInfo, "date-in-column");
    await month.hover();
    await page.mouse.wheel(0, 120);
    await expect(month).not.toHaveAccessibleName(before);
    await page.waitForTimeout(600);
    await page.mouse.wheel(0, -120);
    await expect(month).toHaveAccessibleName(before);
  },
);

test("a trackpad's swipe turns the date's month either way, and the browser stays on the page", {
  tag: onlyWide,
}, async ({ page }) => {
  const { month, name } = await openMonthOfDate(page);
  await month.hover();

  expect(await isLeftToBrowser(page, () => page.mouse.wheel(-120, 0))).toBe(false);
  await expect(month).not.toHaveAccessibleName(name);
  await untilNothingMoves(page);
  expect(await isLeftToBrowser(page, () => page.mouse.wheel(120, 0))).toBe(false);
  await expect(month).toHaveAccessibleName(name);
});

test("a trackpad's pinch over the date's month is the browser's, and turns nothing", {
  tag: onlyWide,
}, async ({ page }) => {
  const { month, name } = await openMonthOfDate(page);
  await month.hover();

  await page.keyboard.down("Control");
  expect(await isLeftToBrowser(page, () => page.mouse.wheel(0, 120))).toBe(true);
  await page.keyboard.up("Control");
  await untilNothingMoves(page);
  await expect(month).toHaveAccessibleName(name);
});

test("the date's month still turns by a swipe, and not by a short drag, after its list of months", {
  tag: onlyWide,
}, async ({ page }) => {
  const { panel, month, name } = await openMonthOfDate(page);
  const months = panel.getByRole("button", { name: /pick another month$/ });
  await months.click();
  await expect(month).toBeHidden();
  await months.click();
  await expect(month).toBeVisible();

  const { x = 0, y = 0, width = 0 } = (await month.boundingBox()) ?? {};
  const middle = { x: x + width / 2, y: y + 100 };
  const finger = await fingerOn(page);
  await finger.down(middle.x, middle.y);
  await finger.slideTo(middle.x + 20, middle.y);
  await finger.up();
  await untilNothingMoves(page);
  await expect(month).toHaveAccessibleName(name);

  await month.hover();
  expect(await isLeftToBrowser(page, () => page.mouse.wheel(-120, 0))).toBe(false);
  await expect(month).not.toHaveAccessibleName(name);
});

test("a swipe too short to turn the date's month picks no day", { tag: onlyWide }, async ({
  page,
}) => {
  const { month, name } = await openMonthOfDate(page);
  const { x = 0, y = 0, width = 0 } = (await month.boundingBox()) ?? {};
  const finger = await fingerOn(page);
  await finger.down(x + width / 2, y + 100);
  await finger.moveTo(x + width / 2 + 6, y + 100);
  await finger.moveTo(x + width / 2 + 12, y + 100);
  await finger.up();
  await untilNothingMoves(page);
  await expect(month).toHaveAccessibleName(name);
  await expect(month.getByRole("gridcell", { selected: true })).toHaveCount(0);
});

test("a trackpad's swipe turns the week either way, and the browser still scrolls its hours", {
  tag: onlyWide,
}, async ({ page }) => {
  await openCalendar(page);
  const hours = page.getByRole("button", { name: /^Add something at an hour/ });
  const today = page.getByRole("button", {
    name: `Add something at an hour of ${dayFromNow(0).long}`,
  });
  await hours.nth(2).hover();

  expect(await isLeftToBrowser(page, () => page.mouse.wheel(0, 120))).toBe(true);
  await expect(today).toBeVisible();

  expect(await isLeftToBrowser(page, () => page.mouse.wheel(-120, 0))).toBe(false);
  await expect(today).toBeHidden();
  await untilNothingMoves(page);
  expect(await isLeftToBrowser(page, () => page.mouse.wheel(120, 0))).toBe(false);
  await expect(today).toBeVisible();
});

test("a click on a line's dots chooses it, and one on its arrow opens it", {
  tag: onlyWide,
}, async ({ page }) => {
  await rowOf(page, seeds).hover();
  await page.locator("[data-dots]").last().click();
  const chosen = page.getByRole("toolbar", { name: "Chosen lines" });
  await expect(chosen).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(chosen).toBeHidden();
  await rowOf(page, seeds).hover();
  await page.getByRole("button", { name: `Open ${seeds}` }).click();
  await expect(titleOf(page, seeds)).toBeVisible();
});

test("a number key sends the line being sorted to that space", { tag: onlyWide }, async ({
  page,
}) => {
  await goTo(page, "Inbox");
  await page.getByRole("button", { name: /^Sort all/ }).click();
  const bar = page.getByRole("toolbar", { name: "Sort this line" });
  const second = bar.getByRole("button", { name: /^Move to / }).nth(1);
  const name = (await second.getAttribute("aria-label"))?.replace("Move to ", "") ?? "";
  await page.keyboard.press("2");
  await expect(page.getByText(`is in ${name}`)).toBeVisible();
});

test("the arrow keys and Space pick how something repeats, and Space from the lists of Custom", {
  tag: onlyWide,
}, async ({ page }) => {
  await clickIn(page, seeds);
  await page.getByRole("button", { name: "Give it a date" }).click();
  const panel = page.getByRole("dialog", { name: "Date" });
  await panel.getByRole("tab", { name: "Repeats: Never" }).click();

  await panel.getByRole("radio", { name: "Every weekday" }).press("Space");
  await expect(panel.getByRole("radio", { name: "Every weekday" })).toBeChecked();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(panel.getByRole("button", { name: "Custom" })).toBeFocused();
  await page.keyboard.press("Space");
  await panel.getByRole("button", { name: "Unit: week" }).press("Space");
  await panel.getByRole("option", { name: "Year" }).press("Space");

  await expect(panel.getByRole("listbox")).toBeHidden();
  await expect(panel.getByRole("tab", { name: "Repeats: Yearly" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(panel.getByRole("radio", { name: /^Yearly on / })).toBeChecked();
});

test("the arrow keys and Space pick a field, a day and a month of the date", {
  tag: onlyWide,
}, async ({ page }) => {
  const { panel, month } = await openMonthOfDate(page);
  await panel.getByRole("tab", { name: /^Date: / }).focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Space");
  await expect(panel.getByRole("tab", { name: /^Time: / })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Space");

  const days = month.getByRole("gridcell");
  const noDate = panel.getByRole("button", { name: "No date" });
  await expect(noDate).toBeDisabled();
  await noDate.focus();
  await page.keyboard.press("Tab");
  await expect(month.getByRole("gridcell", { name: dayFromNow(0).long })).toBeFocused();
  await days.nth(10).focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowRight");
  await expect(days.nth(18)).toBeFocused();
  await page.keyboard.press("Space");
  await expect(days.nth(18)).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Shift+Tab");
  await expect(noDate).toBeFocused();
  await expect(noDate).toBeEnabled();
  await page.keyboard.press("Tab");
  await expect(days.nth(18)).toBeFocused();

  await panel.getByRole("button", { name: /pick another month$/ }).press("Enter");
  const months = panel.getByRole("option");
  const below = (await months.nth(6).getAttribute("aria-label")) ?? "";
  await months.nth(2).focus();
  await page.keyboard.press("ArrowDown");
  await expect(months.nth(6)).toBeFocused();
  await page.keyboard.press("Space");
  await expect(month).toHaveAccessibleName(below);

  await noDate.press("Enter");
  await expect(noDate).toBeDisabled();
  await expect(noDate).toBeFocused();
});

test("the keyboard stays on the days as their month turns, and goes to the name of one it picks", {
  tag: onlyWide,
}, async ({ page }) => {
  const { panel, month } = await openMonthOfDate(page);
  const name = panel.getByRole("button", { name: /pick another month$/ });
  await name.press("Enter");
  await panel.getByRole("option", { name: /^January / }).focus();
  await page.keyboard.press("Space");
  await expect(name).toBeFocused();
  await expect(name).toHaveAccessibleName(/^January /);

  const days = month.getByRole("gridcell");
  await days.last().focus();
  await page.keyboard.press("PageDown");
  await expect(month).toHaveAccessibleName(/^February /);
  await expect(days.last()).toBeFocused();
  await page.keyboard.press("PageUp");
  await page.keyboard.press("PageUp");
  await expect(month).toHaveAccessibleName(/^December /);
  await expect(month.locator(":focus")).toHaveText(/^2[89]$/);
  await page.keyboard.press("ArrowRight");
  await expect(month.locator(":focus")).toHaveText(/^(29|30)$/);
});

test("the keyboard goes no further back than the first day a repeat can end on", {
  tag: onlyWide,
}, async ({ page }) => {
  const { panel, month } = await openMonthOfDate(page);
  await panel.getByRole("tab", { name: "Repeats: Never" }).click();
  await panel.getByRole("button", { name: "Custom" }).click();
  await panel.getByRole("button", { name: "Ends: never" }).click();
  await panel.getByRole("option", { name: "On a date" }).click();
  const today = dayFromNow(0);
  const thisMonth = `${today.month} ${today.iso.slice(0, 4)}`;

  await month.getByRole("gridcell").first().focus();
  await expect(async () => {
    await page.keyboard.press("PageUp");
    await expect(month).toHaveAccessibleName(thisMonth, { timeout: 1_000 });
  }).toPass();
  await expect(month.getByRole("gridcell", { name: today.long })).toBeFocused();
  await page.keyboard.press("PageUp");
  await expect(panel.getByRole("button", { name: /pick another month$/ })).toBeFocused();
});

test("the date stays on the month someone turned to when a mouse takes over from a finger", {
  tag: onlyWide,
}, async ({ page }) => {
  await openAddressOf(page, seeds);
  await page.getByRole("button", { name: "Add a date" }).tap();
  const panel = page.getByRole("dialog", { name: "Date" });
  const month = panel.locator('[role="grid"]:not([inert] *)');
  const name = panel.getByRole("button", { name: /pick another month$/ });
  await name.tap();
  await panel.getByRole("button", { name: "The year after" }).tap();
  const picked = panel.getByRole("option", { name: /^March / });
  const march = (await picked.getAttribute("aria-label")) ?? "";
  await picked.tap();
  await expect(month).toHaveAccessibleName(march);
  const wide = (await panel.boundingBox())?.width;

  await page.mouse.move(300, 300);
  await page.mouse.move(320, 310);
  await expect.poll(async () => (await panel.boundingBox())?.width).not.toBe(wide);
  await expect(month).toHaveAccessibleName(march);

  await panel.getByRole("tab", { name: /^Time: / }).click();
  await panel.getByRole("tab", { name: /^Date: / }).click();
  await expect(month).not.toHaveAccessibleName(march);
});

test("the date stays on its field when a mouse takes over from a finger", {
  tag: onlyWide,
}, async ({ page }) => {
  await openAddressOf(page, seeds);
  await page.getByRole("button", { name: "Add a date" }).tap();
  const panel = page.getByRole("dialog", { name: "Date" });
  await panel.getByRole("tab", { name: "Repeats: Never" }).tap();
  await panel.getByRole("button", { name: "Custom" }).tap();
  const typedWithMouse = panel.getByRole("textbox", { name: "How many weeks" });
  await expect(panel.getByRole("button", { name: "Unit: week" })).toBeVisible();
  await expect(typedWithMouse).toBeHidden();

  await page.mouse.move(300, 300);
  await page.mouse.move(320, 310);
  await expect(typedWithMouse).toBeVisible();
});

test.describe("with a mouse and no touch", () => {
  test.use({ hasTouch: false, isMobile: false });

  test("how many weeks something repeats every can be typed, up to 99", {
    tag: onlyWide,
  }, async ({ page }) => {
    await clickIn(page, seeds);
    await page.getByRole("button", { name: "Give it a date" }).click();
    const panel = page.getByRole("dialog", { name: "Date" });
    await panel.getByRole("tab", { name: "Repeats: Never" }).click();
    await panel.getByRole("button", { name: "Custom" }).click();
    const weeks = panel.getByRole("textbox", { name: "How many weeks" });

    await weeks.fill("6");
    await weeks.press("Enter");
    await expect(panel.getByRole("tab", { name: "Repeats: 6 weeks" })).toBeVisible();
    await weeks.fill("250");
    await weeks.press("Enter");
    await expect(panel.getByRole("tab", { name: "Repeats: 99 weeks" })).toBeVisible();
    await weeks.fill("often");
    await weeks.press("Enter");
    await expect(weeks).toHaveValue("99");
  });

  test("in a narrow window, the tools for chosen words are all within their toolbar", {
    tag: onlyWide,
  }, async ({ page }) => {
    await page.setViewportSize({ width: 700, height: 1000 });
    await goTo(page, "Today");
    await rowOf(page, "Boiler service").click();
    await expect(titleOf(page, "Boiler service")).toBeVisible();
    await untilNothingMoves(page);
    const beside = pageOf(page, "Boiler service");
    await beside.getByRole("textbox", { name: "Text", exact: true }).first().click();
    await page.keyboard.press("Shift+Home");
    await expect(page.getByRole("button", { name: "Bold" })).toBeVisible();
    expect(await wordsPast(page.getByRole("toolbar", { name: "Tools" }))).toBe(0);
  });

  test(
    "in the largest text in a narrow window, Undo and the days of the month have room",
    {
      tag: onlyWide,
    },
    async ({ page }, testInfo) => {
      await page.setViewportSize({ width: 700, height: 1000 });
      await goTo(page, "Today");
      await reopenWithTextOf(page, 32, "Today");
      await rowOf(page, "Boiler service").click();
      await expect(titleOf(page, "Boiler service")).toBeVisible();
      await untilNothingMoves(page);
      await page.getByRole("textbox", { name: "Title" }).last().click();
      await page.getByRole("button", { name: /^Date: / }).click();
      const { month } = await monthOfDate(page);
      await expect(page.getByRole("button", { name: "Undo the last thing" })).toBeInViewport({
        ratio: 1,
      });
      for (const day of await month.getByRole("gridcell").all()) {
        expect(await wordsPast(day)).toBe(0);
      }
      await saveScreenshot(page, testInfo, "largest-text-narrow-window-date");
    },
  );
});

async function openMonthOfDate(page: Page) {
  await clickIn(page, seeds);
  await page.getByRole("button", { name: "Give it a date" }).click();
  return monthOfDate(page);
}

async function monthOfDate(page: Page) {
  const panel = page.getByRole("dialog", { name: "Date" });
  const month = panel.locator('[role="grid"]:not([inert] *)');
  await expect(month).toBeVisible();
  await untilNothingMoves(page);
  return { panel, month, name: (await month.getAttribute("aria-label")) ?? "" };
}

async function isLeftToBrowser(page: Page, act: () => Promise<void>): Promise<boolean> {
  const heard = page.evaluate(
    () =>
      new Promise<boolean>((tell) => {
        const hear = (event: WheelEvent) => tell(!event.defaultPrevented);
        window.addEventListener("wheel", hear, { once: true });
      }),
  );
  await page.evaluate(() => {});
  await act();
  return heard;
}

async function clickIn(page: Page, name: string) {
  await rowOf(page, name).click({ position: { x: 60, y: 12 } });
  await expect(page.locator("textarea:focus")).toHaveValue(name);
}

function tasksOn(page: Page): Promise<string[]> {
  return valuesOf(pageOf(page, "Garden").getByRole("textbox", { name: "Task" }));
}
