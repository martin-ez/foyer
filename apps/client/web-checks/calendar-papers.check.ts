import { expect, type Page, test } from "@playwright/test";
import { dayPage, layPaper, paperPile, putPaperBack, restingBoxOf } from "./calendar-pages";
import { fingerOn, openCard, stopTheClock } from "./moving";
import { describeDayInBrowser, describeWeekInBrowser } from "./pages";
import { saveScreenshot } from "./screenshot";
import { signIn } from "./sign-in";
import { upToDate } from "./sync-status";
import {
  addDatedTask,
  boxOf,
  bundleBuildTimeout,
  itemLayer,
  openSpaceOfItsOwn,
  taskRow,
  todayInBrowser,
  viewTitle,
} from "./tasks";

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "phone", "Only a phone lays papers over the day's list.");
  test.setTimeout(bundleBuildTimeout + 30_000);
  await signIn(page);
  await upToDate(page);
});

function card(page: Page, paper: "Day page" | "Week" | "Month") {
  return page.getByRole("button", { name: new RegExp(`^${paper}, `) });
}

const capture = (page: Page) => page.getByRole("button", { name: "Capture", exact: true });

test("fans the pile out, lays the week over the list, swaps it for the day's page, and pulls that off", async ({
  page,
}, testInfo) => {
  const pile = paperPile(page);
  await expect(pile).toHaveAttribute("aria-label", "Day page, week and month");
  await expect(page.getByRole("list", { name: "Tasks for today" })).toBeVisible();
  await saveScreenshot(page, testInfo, "papers-pile");

  await pile.click();
  for (const paper of ["Day page", "Week", "Month"] as const) {
    await expect(card(page, paper)).toBeVisible();
  }
  await expect(capture(page)).toBeHidden();
  await saveScreenshot(page, testInfo, "papers-fanned");

  await card(page, "Week").click();
  await expect(viewTitle(page)).toHaveText("This week");
  await expect(page).toHaveURL(/\/calendar\?span=week$/);
  await expect(pile).toHaveAttribute("aria-label", "Day page and month");
  await expect(capture(page)).toBeVisible();
  await saveScreenshot(page, testInfo, "papers-week");

  await pile.click();
  await card(page, "Day page").click();
  await expect(viewTitle(page)).toHaveText("Today");
  await expect(page).toHaveURL(/\/calendar\?paper=day$/);
  await expect(dayPage(page, await describeDayInBrowser(page, 0))).toBeVisible();
  await expect(paperPile(page)).toHaveAttribute("aria-label", "Week and month");

  await page.reload();
  await upToDate(page);
  await expect(dayPage(page, await describeDayInBrowser(page, 0))).toBeVisible();

  await putPaperBack(page);
  await expect(page.getByRole("list", { name: "Tasks for today" })).toBeVisible();
  await expect(dayPage(page, await describeDayInBrowser(page, 0))).toHaveCount(0);
  await expect(page).toHaveURL(/\/calendar$/);
});

test("puts the fanned pile back when tapped beside it", async ({ page }) => {
  await paperPile(page).click();
  await page.getByRole("button", { name: "Put them back" }).click();
  await expect(card(page, "Week")).toHaveCount(0);
  await expect(paperPile(page)).toBeVisible();
  await expect(capture(page)).toBeVisible();
});

test("lays a paper by holding the pile, sliding to its card and swiping it up", async ({
  page,
}) => {
  const pile = await boxOf(paperPile(page));
  const { width = 0, height = 0 } = page.viewportSize() ?? {};
  await page.mouse.move(pile.x + 40, pile.y + pile.height - 30);
  await page.mouse.down();
  await page.waitForTimeout(600);
  await page.mouse.move(width / 2, pile.y + pile.height - 30, { steps: 8 });
  await page.mouse.move(width / 2, height * 0.2, { steps: 12 });
  await page.mouse.up();

  await expect(viewTitle(page)).toHaveText("This week");
  await expect(paperPile(page)).toHaveAttribute("aria-label", "Day page and month");
});

test("puts the held pile back when let go before a card is swiped up", async ({ page }) => {
  const pile = await boxOf(paperPile(page));
  const { width = 0 } = page.viewportSize() ?? {};
  await page.mouse.move(pile.x + 40, pile.y + pile.height - 30);
  await page.mouse.down();
  await page.waitForTimeout(600);
  await page.mouse.move(width / 2, pile.y + pile.height - 30, { steps: 8 });
  await expect(capture(page)).toBeHidden();
  await page.mouse.up();

  await expect(page.getByRole("button", { name: "Put them back" })).toHaveCount(0);
  await expect(paperPile(page)).toHaveAttribute("aria-label", "Day page, week and month");
  await expect(viewTitle(page)).toHaveText("Today");
  await expect(capture(page)).toBeVisible();
});

test("springs a paper back over the list when it's pulled down only a little", async ({ page }) => {
  await layPaper(page, "Week");
  await restingBoxOf(page, page.getByLabel(await describeWeekInBrowser(page, 0), { exact: true }));
  const { width = 0, height = 0 } = page.viewportSize() ?? {};
  await page.mouse.move(width * 0.85, height * 0.68);
  await page.mouse.down();
  for (let step = 1; step <= 10; step += 1) {
    await page.mouse.move(width * 0.85, height * (0.68 + step * 0.01));
    await page.waitForTimeout(40);
  }
  await page.mouse.up();

  await expect(paperPile(page)).toHaveAttribute("aria-label", "Day page and month");
  await expect(viewTitle(page)).toHaveText("This week");
});

test("stops a paper flicked away under a finger that touches it, to lay it back or let it go on into the pile", async ({
  page,
}) => {
  await page.clock.install();
  await page.reload();
  await upToDate(page);
  await layPaper(page, "Week");
  const { width = 0, height = 0 } = page.viewportSize() ?? {};
  const at = { x: width * 0.85, y: height * 0.68 };
  const week = page.getByLabel(await describeWeekInBrowser(page, 0), { exact: true });
  const lying = await restingBoxOf(page, week);
  const finger = await fingerOn(page);
  const flickAndCatch = async () => {
    await stopTheClock(page);
    await finger.down(at);
    for (let step = 1; step <= 3; step++) {
      await page.clock.runFor(16);
      await finger.move({ x: at.x, y: at.y + step * 40 });
    }
    await page.clock.runFor(8);
    await finger.up(8);
    await page.clock.runFor(70);
    await finger.down(at);
  };

  await flickAndCatch();
  const caught = await boxOf(week);
  expect(caught.y).toBeGreaterThan(lying.y);
  await page.clock.runFor(500);
  expect(await boxOf(week)).toEqual(caught);
  await page.clock.resume();
  for (let step = 1; step <= 12; step++) await finger.move({ x: at.x, y: at.y - step * 40 }, 30);
  await finger.up(300);
  await expect.poll(async () => (await boxOf(week)).y).toBeCloseTo(lying.y, 0);
  await expect(paperPile(page)).toHaveAttribute("aria-label", "Day page and month");

  await flickAndCatch();
  await page.clock.resume();
  await finger.move({ x: at.x, y: at.y + 40 }, 200);
  await finger.up(300);
  await expect(paperPile(page)).toHaveAttribute("aria-label", "Day page, week and month");
  await expect(viewTitle(page)).toHaveText("Today");
});

test("moves the list a day when it's swiped sideways", async ({ page }) => {
  const list = await boxOf(page.getByRole("list", { name: "Tasks for today" }));
  const { width = 0 } = page.viewportSize() ?? {};
  const y = list.y + list.height / 2;
  const swipe = async (from: number, to: number) => {
    await page.mouse.move(from, y);
    await page.mouse.down();
    await page.mouse.move(to, y, { steps: 12 });
    await page.mouse.up();
  };

  await swipe(width * 0.85, width * 0.15);
  await expect(viewTitle(page)).toHaveText("Tomorrow");
  await expect(page.getByRole("list", { name: "Tasks for tomorrow" })).toBeVisible();

  await swipe(width * 0.15, width * 0.85);
  await expect(viewTitle(page)).toHaveText("Today");
});

test("drifts the list's printing with a finger swiping it sideways, at most 24 points, and brings it back when let go before its let-go point", async ({
  page,
}) => {
  const list = page.getByRole("list", { name: "Tasks for today" });
  const rest = await boxOf(list);
  const { width = 0 } = page.viewportSize() ?? {};
  const y = rest.y + rest.height / 2;
  await page.mouse.move(width * 0.6, y);
  await page.mouse.down();
  for (let step = 1; step <= 8; step += 1) {
    await page.mouse.move(width * (0.6 - step * 0.025), y);
    await page.waitForTimeout(30);
  }
  await expect.poll(async () => (await boxOf(list)).x).toBeCloseTo(rest.x - 24, 0);
  await page.mouse.up();

  await expect.poll(async () => (await boxOf(list)).x).toBeCloseTo(rest.x, 0);
  await expect(viewTitle(page)).toHaveText("Today");
});

test("catches the list's printing under a finger as it comes back, and moves the list a day when that finger swipes on", async ({
  page,
}) => {
  const list = page.getByRole("list", { name: "Tasks for today" });
  const rest = await boxOf(list);
  const { width = 0 } = page.viewportSize() ?? {};
  const y = rest.y + rest.height / 2;
  await page.mouse.move(width * 0.6, y);
  await page.mouse.down();
  for (let step = 1; step <= 8; step += 1) {
    await page.mouse.move(width * (0.6 - step * 0.025), y);
    await page.waitForTimeout(30);
  }
  await page.waitForTimeout(150);
  await page.mouse.up();
  await page.mouse.down();
  await page.waitForTimeout(800);
  expect((await boxOf(list)).x).toBeLessThan(rest.x - 12);
  await page.mouse.move(width * 0.1, y, { steps: 12 });
  await page.mouse.up();

  await expect(viewTitle(page)).toHaveText("Tomorrow");
  const tomorrow = page.getByRole("list", { name: "Tasks for tomorrow" });
  await expect(tomorrow).toBeVisible();
  await expect.poll(async () => (await boxOf(tomorrow)).x).toBeCloseTo(rest.x, 0);
});

test("moves the list a day when it's flicked sideways, however short the swipe", async ({
  page,
}) => {
  const list = await boxOf(page.getByRole("list", { name: "Tasks for today" }));
  const { width = 0 } = page.viewportSize() ?? {};
  const from = { x: width * 0.6, y: list.y + list.height / 2 };
  const finger = await fingerOn(page);
  await finger.down(from);
  for (let step = 1; step <= 4; step += 1) {
    await finger.move({ x: from.x - step * width * 0.04, y: from.y }, 12);
  }
  await finger.up(12);

  await expect(viewTitle(page)).toHaveText("Tomorrow");
  await expect(page.getByRole("list", { name: "Tasks for tomorrow" })).toBeVisible();
});

test("moves the list a day when it's swiped sideways from a task, without lifting or opening the task", async ({
  page,
}) => {
  await openSpaceOfItsOwn(page);
  const title = await addDatedTask(page, await todayInBrowser(page));
  await openCard(page, "Calendar");
  const row = await boxOf(taskRow(page, title));
  const { width = 0 } = page.viewportSize() ?? {};
  await page.mouse.move(width * 0.85, row.y + row.height / 2);
  await page.mouse.down();
  await page.mouse.move(width * 0.15, row.y + row.height / 2, { steps: 12 });
  await page.mouse.up();

  await expect(viewTitle(page)).toHaveText("Tomorrow");
  await expect(page.getByRole("list", { name: "Tasks for tomorrow" })).toBeVisible();
  await expect(itemLayer(page, title)).toHaveCount(0);
});
