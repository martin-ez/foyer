import { expect, type Locator, type Page } from "@playwright/test";
import { openDayInWeek } from "../web-checks/calendar-pages";
import { fingerOn } from "../web-checks/moving";
import { choosePageTool } from "../web-checks/pages";
import { boxOf } from "../web-checks/tasks";
import {
  inView,
  openHousehold,
  restingBoxOf,
  restingMiddleOf,
  slide,
  tap,
  test,
  untilStill,
} from "./motion";

test.beforeEach(async ({ page }) => {
  await openHousehold(page);
  await inView(page, "Calendar");
});

async function typeOnADay(page: Page, weeks: number, lines: readonly string[]) {
  const day = await openDayInWeek(page, weeks, 2);
  const sheet = page.getByLabel(day, { exact: true }).last();
  await choosePageTool(page, "Add text");
  const box = await restingBoxOf(page, sheet);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.3);
  await expect(page.getByRole("textbox", { name: "Text" })).toBeFocused();
  for (const [index, line] of lines.entries()) {
    if (index > 0) await page.keyboard.press("Enter");
    await page.keyboard.type(line);
  }
}

function items(page: Page): Locator {
  return page.getByRole("textbox", { name: "Bulleted item" });
}

async function leftOf(line: Locator): Promise<number> {
  return (await boxOf(line)).x;
}

async function outdented(page: Page): Promise<number> {
  const second = items(page).nth(1);
  await second.click();
  const outer = await leftOf(items(page).first());
  if ((await leftOf(second)) > outer + 1) await page.keyboard.press("Shift+Tab");
  await untilStill(page);
  return outer;
}

test("parts the lines for a new line", async ({ page, measure }) => {
  await typeOnADay(page, 30, ["- Bread", "Milk", "Eggs"]);
  let count = 0;
  await measure("parts the lines for a new line", {
    prepare: async () => {
      count = await items(page).count();
      await items(page).first().click();
      await page.keyboard.press("End");
      await untilStill(page);
    },
    act: () => page.keyboard.press("Enter"),
    arrived: () => expect(items(page)).toHaveCount(count + 1),
  });
});

test("slides a line in with Tab", async ({ page, measure }) => {
  await typeOnADay(page, 32, ["- Bread", "Milk"]);
  let outer = 0;
  await measure("slides a line in with Tab", {
    prepare: async () => {
      outer = await outdented(page);
    },
    act: () => page.keyboard.press("Tab"),
    arrived: () => expect.poll(() => leftOf(items(page).nth(1))).toBeGreaterThan(outer + 1),
  });
});

test("steps a line in with a finger swiped along it", async ({ page, measure }) => {
  await typeOnADay(page, 34, ["- Bread", "Milk"]);
  let outer = 0;
  let from = { x: 0, y: 0 };
  let finger: Awaited<ReturnType<typeof fingerOn>> | null = null;
  await measure("steps a line in with a swipe", {
    prepare: async () => {
      outer = await outdented(page);
      const box = await restingBoxOf(page, items(page).nth(1));
      from = { x: box.x + box.width / 3, y: box.y + box.height / 2 };
      finger = await fingerOn(page);
    },
    act: async () => {
      if (finger) await slide(page, finger, from, { x: from.x + 80, y: from.y });
    },
    arrived: () => expect.poll(() => leftOf(items(page).nth(1))).toBeGreaterThan(outer + 1),
  });
});

test("turns a line into a heading", async ({ page, measure }) => {
  await typeOnADay(page, 36, ["Spring planting"]);
  const heading = page.getByRole("textbox", { name: "Heading 1" });
  let at = { x: 0, y: 0 };
  await measure("turns a line into a heading", {
    prepare: async () => {
      if (await heading.isVisible()) {
        await heading.click();
        await page.getByRole("radio", { name: "Text" }).click();
      }
      await expect(page.getByRole("textbox", { name: "Text" })).toBeFocused();
      at = await restingMiddleOf(page, page.getByRole("radio", { name: "Heading 1" }));
    },
    act: () => tap(page, at),
    arrived: () => expect(heading).toBeVisible(),
  });
});
