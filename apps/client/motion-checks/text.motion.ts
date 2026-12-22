import { expect, type Locator, type Page } from "@playwright/test";
import { fingerOn } from "../web-checks/moving";
import { expectOnFreshPage, freshPage, openNotebookOf, putNotebookBack } from "../web-checks/notes";
import { boxOf } from "../web-checks/tasks";
import { showTouchKeyboard } from "../web-checks/touch-keyboard";
import { test, untilStill } from "./measure";
import { openHousehold, restingBoxOf, restingMiddleOf, slide, tap } from "./motion";

test.beforeEach(async ({ page }) => {
  await openHousehold(page);
  await openNotebookOf(page, "House");
});

test.afterEach(async ({ page }) => {
  await putNotebookBack(page);
});

async function typeOnANote(page: Page, lines: readonly string[]) {
  await page.getByRole("button", { name: "New note" }).click();
  await expectOnFreshPage(page);
  const box = await restingBoxOf(page, freshPage(page));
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
  await typeOnANote(page, ["- Bread", "Milk", "Eggs"]);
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
  await typeOnANote(page, ["- Bread", "Milk"]);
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
  await typeOnANote(page, ["- Bread", "Milk"]);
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
  await typeOnANote(page, ["Spring planting"]);
  const heading = page.getByRole("textbox", { name: "Heading 1" });
  const kinds = page.getByRole("menu", { name: "Turn into", exact: true });
  const turnInto = async () => {
    await page.keyboard.press("End");
    await page.keyboard.press("Shift+Home");
    await page
      .getByRole("toolbar", { name: "Selected words" })
      .getByRole("button", {
        name: "Turn into",
      })
      .click();
    await expect(kinds).toBeVisible();
  };
  let at = { x: 0, y: 0 };
  await measure("turns a line into a heading", {
    prepare: async () => {
      if (await heading.isVisible()) {
        await turnInto();
        await kinds.getByRole("menuitem", { name: "Text", exact: true }).click();
      }
      await expect(page.getByRole("textbox", { name: "Text" })).toBeFocused();
      await turnInto();
      at = await restingMiddleOf(page, kinds.getByRole("menuitem", { name: "Heading 1" }));
    },
    act: () => tap(page, at),
    arrived: () => expect(heading).toBeVisible(),
  });
});

test("lifts the / menu over a new line", async ({ page, measure }) => {
  await typeOnANote(page, ["Seeds", ""]);
  const menu = page.getByRole("menu", { name: "Turn into" });
  await measure("lifts the / menu", {
    prepare: async () => {
      if (await menu.isVisible()) await page.keyboard.press("Backspace");
      await expect(menu).toBeHidden();
      await untilStill(page);
    },
    act: () => page.keyboard.type("/"),
    arrived: () => expect(menu).toBeVisible(),
  });
});

test("lifts a line's menu from its grip", async ({ page, measure }, testInfo) => {
  test.skip(testInfo.project.name.startsWith("phone"), "A phone's lines show no handle.");
  await typeOnANote(page, ["Seeds"]);
  const grip = page.getByRole("button", { name: "Move Seeds, or open its menu" });
  const menu = page.getByRole("menu", { name: "This line" });
  let at = { x: 0, y: 0 };
  await measure("lifts a line's menu from its grip", {
    prepare: async () => {
      at = await restingMiddleOf(page, grip);
      if (await menu.isVisible()) await tap(page, at);
      await expect(menu).toBeHidden();
      await untilStill(page);
    },
    act: () => tap(page, at),
    arrived: () => expect(menu).toBeVisible(),
  });
});

test("lifts the strip over selected words", async ({ page, measure }) => {
  await typeOnANote(page, ["Get oat milk"]);
  const words = page.getByRole("toolbar", { name: "Selected words" });
  await measure("lifts the strip over selected words", {
    prepare: async () => {
      await page.keyboard.press("End");
      await expect(words).toBeHidden();
      await untilStill(page);
    },
    act: () => page.keyboard.press("Shift+Home"),
    arrived: () => expect(words).toBeVisible(),
  });
});

test("lifts the strip over a touch keyboard as it rises", async ({ page, measure }) => {
  await typeOnANote(page, ["Pack"]);
  const strip = page.getByRole("toolbar", { name: "Typing" });
  await measure("lifts the strip over a touch keyboard", {
    prepare: async () => {
      await showTouchKeyboard(page, 0);
      await expect(strip).toBeHidden();
      await untilStill(page);
    },
    act: () => showTouchKeyboard(page, 300),
    arrived: () => expect(strip).toBeVisible(),
  });
});

test("lifts a line with a finger held on it and lands it where the lines part", async ({
  page,
  measure,
}) => {
  await typeOnANote(page, ["- Bread", "Milk", "Eggs"]);
  let first = "";
  let from = { x: 0, y: 0 };
  let row = 0;
  let finger: Awaited<ReturnType<typeof fingerOn>> | null = null;
  await measure("lifts a line and lands it where the lines part", {
    prepare: async () => {
      first = await items(page).first().inputValue();
      from = await restingMiddleOf(page, items(page).first());
      row = (await restingBoxOf(page, items(page).first())).height;
      finger = await fingerOn(page);
      await untilStill(page);
    },
    act: async () => {
      if (!finger) return;
      await finger.down(from);
      await page.waitForTimeout(500);
      for (let step = 1; step <= 12; step++) {
        await page.waitForTimeout(16);
        await finger.move({ x: from.x, y: from.y + (row * 1.5 * step) / 12 });
      }
      await finger.up();
    },
    arrived: () => expect(items(page).first()).not.toHaveValue(first),
  });
});
