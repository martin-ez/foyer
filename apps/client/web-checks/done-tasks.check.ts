import { randomUUID } from "node:crypto";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { expectOnAnotherDevice } from "./another-device";
import { oneViewport } from "./browser";
import { openToday } from "./calendar-pages";
import { saveScreenshot } from "./screenshot";
import { saved } from "./sync-status";
import {
  bundleBuildTimeout,
  createSpace,
  listLines,
  openApp,
  openSpace,
  sameMemberOnAnotherDevice,
  spaceMenu,
  taskLine,
} from "./tasks";

let space = "";

test.beforeEach(async ({ page }) => {
  test.setTimeout(bundleBuildTimeout + 120_000);
  await openApp(page);
  space = `Garden ${randomUUID().slice(0, 8)}`;
  await createSpace(page, space, "shared");
  await openSpace(page, space);
  await page.getByRole("list", { name: space }).getByRole("textbox").click();
  await expect(page.getByRole("textbox").and(page.locator(":focus"))).toBeVisible();
});

function tick(page: Page, title: string): Locator {
  return page.getByRole("checkbox", { name: `Done: ${title}`, exact: true });
}

function showDone(page: Page): Locator {
  return page.getByRole("switch", { name: "Show done tasks" });
}

function foot(page: Page, count: number): Locator {
  return page.getByRole("button", { name: `Show the ${count} done tasks` });
}

async function hideDoneTasks(page: Page) {
  await spaceMenu(page).click();
  await expect(page.getByText(`${space} · for everyone in it`)).toBeVisible();
  await expect(showDone(page)).toBeChecked();
  await showDone(page).click();
  await expect(showDone(page)).not.toBeChecked();
}

async function closeMenu(page: Page) {
  await spaceMenu(page).click();
  await expect(showDone(page)).toBeHidden();
}

async function liesUnder(upper: Locator, lower: Locator) {
  await expect
    .poll(async () => {
      const [over, under] = await Promise.all([upper.boundingBox(), lower.boundingBox()]);
      return (under?.y ?? 0) - ((over?.y ?? 0) + (over?.height ?? 0));
    })
    .toBeGreaterThanOrEqual(0);
}

async function drawnStill(shown: Locator) {
  let was: Buffer | null = null;
  await expect
    .poll(
      async () => {
        const now = await shown.screenshot();
        const still = was?.equals(now) ?? false;
        was = now;
        return still;
      },
      { intervals: [200] },
    )
    .toBe(true);
}

test("hides a space's done tasks from its menu, folds one ticked once the list is left alone, and shows them for the visit", async ({
  page,
}, testInfo) => {
  await page.keyboard.type("# Spring planting");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Order bulbs");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Build the raised bed");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Measure the east bed");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Tomato cages");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Enter");
  await page.keyboard.type("# Jobs before winter");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Clear the gutters");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Fix the fence panel");
  await page.keyboard.press("Escape");
  await saved(page);
  for (const title of ["Order bulbs", "Clear the gutters", "Fix the fence panel"]) {
    await tick(page, title).click();
  }
  await saved(page);

  await hideDoneTasks(page);
  await saveScreenshot(page, testInfo, "done-tasks-menu");
  await closeMenu(page);
  await saved(page);

  const hidden = [
    "Spring planting",
    "[ ] Build the raised bed",
    "[ ] Measure the east bed",
    "[ ] Tomato cages",
    "Jobs before winter",
  ];
  await expect(foot(page, 3)).toHaveText("3 done, hidden · Show");
  await expect.poll(() => listLines(page, space)).toEqual(hidden);
  const heading = page.getByRole("textbox", { name: "Heading 1" }).first();
  await liesUnder(heading, taskLine(page, "Build the raised bed"));
  await expect(page.getByText("all done", { exact: true })).toBeVisible();

  await tick(page, "Measure the east bed").click();
  await expect
    .poll(() => listLines(page, space))
    .toEqual(hidden.with(2, "[x] Measure the east bed"));
  await drawnStill(page.getByRole("listitem").filter({ has: tick(page, "Measure the east bed") }));
  await saveScreenshot(page, testInfo, "done-tasks-ticked");

  await expect
    .poll(() => listLines(page, space), { timeout: 10_000 })
    .toEqual(hidden.toSpliced(2, 1));
  await expect(foot(page, 4)).toBeVisible();
  await expect(taskLine(page, "Measure the east bed")).toBeHidden();
  await liesUnder(taskLine(page, "Build the raised bed"), taskLine(page, "Tomato cages"));
  await saveScreenshot(page, testInfo, "done-tasks-hidden");

  await foot(page, 4).click();
  const all = [
    "Spring planting",
    "[x] Order bulbs",
    "[ ] Build the raised bed",
    "[x] Measure the east bed",
    "[ ] Tomato cages",
    "Jobs before winter",
    "[x] Clear the gutters",
    "[x] Fix the fence panel",
  ];
  await expect.poll(() => listLines(page, space)).toEqual(all);
  await expect(page.getByRole("button", { name: /^Show the/ })).toBeHidden();

  await openToday(page);
  await openSpace(page, space);
  await expect(foot(page, 4)).toBeVisible();
  await expect.poll(() => listLines(page, space)).toEqual(hidden.toSpliced(2, 1));
});

test("keeps hidden tasks in their places as lines are written around them, hidden on another device too", {
  tag: oneViewport,
}, async ({ page }) => {
  await page.keyboard.type("[ ] Order bulbs");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Build the raised bed");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Tomato cages");
  await page.keyboard.press("Escape");
  await saved(page);
  await tick(page, "Build the raised bed").click();
  await hideDoneTasks(page);
  await closeMenu(page);
  await expect(page.getByRole("button", { name: "Show the done task" })).toBeVisible();
  await expect.poll(() => listLines(page, space)).toEqual(["[ ] Order bulbs", "[ ] Tomato cages"]);

  await taskLine(page, "Tomato cages").click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Water the seedlings");
  await page.keyboard.press("Escape");
  await taskLine(page, "Order bulbs").click();
  await page.keyboard.press("End");
  await page.keyboard.type(" for spring");
  await page.keyboard.press("Escape");
  await saved(page);

  const other = await sameMemberOnAnotherDevice(page, space);
  await expectOnAnotherDevice
    .poll(() => listLines(other, space))
    .toEqual(["[ ] Order bulbs for spring", "[ ] Tomato cages", "[ ] Water the seedlings"]);
  await expect(other.getByRole("button", { name: "Show the done task" })).toBeVisible();

  await page.getByRole("button", { name: "Show the done task" }).click();
  await expect
    .poll(() => listLines(page, space))
    .toEqual([
      "[ ] Order bulbs for spring",
      "[x] Build the raised bed",
      "[ ] Tomato cages",
      "[ ] Water the seedlings",
    ]);
});

test("keeps a task unticked before it folds, folds the ticked ones as the list is left, and shows them all again from the menu", {
  tag: oneViewport,
}, async ({ page }) => {
  await page.keyboard.type("[ ] Order bulbs");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Build the raised bed");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Tomato cages");
  await page.keyboard.press("Escape");
  await saved(page);
  await hideDoneTasks(page);
  await closeMenu(page);

  await tick(page, "Order bulbs").click();
  await expect(tick(page, "Order bulbs")).toBeChecked();
  await tick(page, "Order bulbs").click();
  await tick(page, "Tomato cages").click();
  await expect
    .poll(() => listLines(page, space), { timeout: 10_000 })
    .toEqual(["[ ] Order bulbs", "[ ] Build the raised bed"]);
  await expect(page.getByRole("button", { name: "Show the done task" })).toBeVisible();

  await tick(page, "Build the raised bed").click();
  await openToday(page);
  await openSpace(page, space);
  await expect(foot(page, 2)).toBeVisible();
  await expect.poll(() => listLines(page, space)).toEqual(["[ ] Order bulbs"]);

  await spaceMenu(page).click();
  await showDone(page).click();
  await expect(showDone(page)).toBeChecked();
  await closeMenu(page);
  await expect
    .poll(() => listLines(page, space))
    .toEqual(["[ ] Order bulbs", "[x] Build the raised bed", "[x] Tomato cages"]);
  await expect(page.getByRole("button", { name: /^Show the/ })).toBeHidden();
});

test("keeps a task ticked on another device while the caret is in its line, and folds it once the caret leaves", {
  tag: oneViewport,
}, async ({ page }) => {
  await page.keyboard.type("[ ] Order bulbs");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Tomato cages");
  await page.keyboard.press("Escape");
  await saved(page);
  await hideDoneTasks(page);
  await closeMenu(page);
  const other = await sameMemberOnAnotherDevice(page, space);
  await taskLine(page, "Tomato cages").click();
  await page.keyboard.press("End");

  await tick(other, "Tomato cages").click();
  await expect(tick(page, "Tomato cages")).toBeChecked();
  await page.waitForTimeout(6_000);
  await expect(tick(page, "Tomato cages")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Show the/ })).toBeHidden();

  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Show the done task" })).toBeVisible({
    timeout: 10_000,
  });
  await expect.poll(() => listLines(page, space)).toEqual(["[ ] Order bulbs"]);
});

test("offers to show a personal space's done tasks without saying it's for everyone", {
  tag: oneViewport,
}, async ({ page }) => {
  const personal = `Seeds ${randomUUID().slice(0, 8)}`;
  await createSpace(page, personal, "personal");
  await openSpace(page, personal);
  await spaceMenu(page).click();
  await expect(showDone(page)).toBeChecked();
  await expect(page.getByText(/for everyone in it/)).toBeHidden();
});
