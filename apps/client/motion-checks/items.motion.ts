import { expect, type Locator, type Page } from "@playwright/test";
import {
  captureButton,
  captureField,
  captureSheet,
  closeCapture,
  openCapture,
} from "../web-checks/capture";
import { closeItem, itemGone, itemLayer, openFromList, taskLine } from "../web-checks/tasks";
import { inView, openHousehold, restingMiddleOf, spaces, tap, test, untilStill } from "./motion";

const task = spaces.House[0];

test.beforeEach(async ({ page }) => {
  await openHousehold(page);
  await inView(page, "House");
});

test("opens a task from its line", async ({ page, measure }) => {
  let at = { x: 0, y: 0 };
  await measure("opens a task from its line", {
    prepare: async () => {
      if (await itemLayer(page, task).isVisible()) await closeItem(page, task);
      await taskLine(page, task).click();
      const open = page.getByRole("button", { name: `Open ${task}`, exact: true });
      at = await restingMiddleOf(page, open);
    },
    act: () => tap(page, at),
    arrived: () => expect(itemLayer(page, task)).toBeVisible(),
  });
});

test("closes a task back to its list", async ({ page, measure }) => {
  let at = { x: 0, y: 0 };
  await measure("closes a task back to its list", {
    prepare: async () => {
      await openFromList(page, task);
      const close = page.getByRole("button", { name: `Close ${task}`, exact: true });
      at = await restingMiddleOf(page, close);
    },
    act: () => tap(page, at),
    arrived: () => itemGone(page, task),
  });
});

test("opens the capture", async ({ page, measure }) => {
  let at = { x: 0, y: 0 };
  await measure("opens the capture", {
    budget: { ipad: 80 },
    prepare: async () => {
      if (await captureSheet(page).isVisible()) await closeCapture(page);
      at = await restingMiddleOf(page, captureButton(page, false));
    },
    act: () => tap(page, at),
    arrived: () => expect(captureSheet(page)).toBeVisible(),
  });
});

test("adds a task with the capture, which lands in its list", async ({ page, measure }) => {
  let title = "";
  let added = 0;
  await measure("adds a task with the capture", {
    budget: { phone: 55 },
    prepare: async () => {
      if (!(await captureSheet(page).isVisible())) await openCapture(page);
      added += 1;
      title = `Fold the laundry ${added}`;
      await captureField(page).fill(title);
    },
    act: () => captureField(page).press("Enter"),
    arrived: () =>
      expect(captureSheet(page).getByRole("status")).toContainText(`“${title}” is in House`),
  });
  await closeCapture(page);
});

test("puts the caret in a new task at the foot of a list", async ({ page, measure }) => {
  const foot = page
    .getByRole("list", { name: "Groceries" })
    .getByRole("button", { name: "New task", exact: true });
  const caret = page.getByRole("textbox").and(page.locator(":focus"));
  let at = { x: 0, y: 0 };
  await inView(page, "Groceries");
  await measure("puts the caret in a new task at the foot of a list", {
    prepare: async () => {
      if ((await caret.count()) > 0) await page.keyboard.press("Escape");
      await foot.scrollIntoViewIfNeeded();
      at = await restingMiddleOf(page, foot);
    },
    act: () => tap(page, at),
    arrived: () => expect(caret).toHaveValue(""),
  });
});

test("ticks a task in its list", async ({ page, measure }) => {
  const groceries = [...spaces.Groceries];
  let title = "";
  let at = { x: 0, y: 0 };
  await inView(page, "Groceries");
  await measure("ticks a task", {
    budget: { phone: 60 },
    prepare: async () => {
      title = groceries.shift() ?? "";
      at = await restingMiddleOf(page, page.getByRole("checkbox", { name: `Done: ${title}` }));
    },
    act: () => tap(page, at),
    arrived: () =>
      expect(page.getByRole("checkbox", { name: `Done: ${title}`, checked: false })).toHaveCount(0),
  });
});

const pantry = { heading: "Pantry", tasks: ["Flour", "Lentils", "Olive oil", "Tinned tomatoes"] };

async function pantryUnderAHeading(page: Page) {
  await inView(page, "Groceries");
  const heading = page.getByRole("textbox", { name: "Heading 2" });
  if ((await heading.count()) > 0) return heading;
  await page
    .getByRole("list", { name: "Groceries" })
    .getByRole("button", { name: "New task", exact: true })
    .click();
  await page.keyboard.press("Backspace");
  await page.keyboard.type(`## ${pantry.heading}`);
  for (const task of pantry.tasks) {
    await page.keyboard.press("Enter");
    await page.keyboard.type(task);
  }
  await page.keyboard.press("Escape");
  await untilStill(page);
  return heading;
}

function foldOf(page: Page, way: "Fold" | "Unfold"): Locator {
  return page.getByRole("button", { name: `${way} ${pantry.heading}`, exact: true });
}

async function foldedIs(page: Page, folded: boolean) {
  const heading = await pantryUnderAHeading(page);
  if ((await foldOf(page, "Unfold").isVisible()) === folded) return heading;
  await heading.click();
  await foldOf(page, folded ? "Fold" : "Unfold").click();
  await expect(taskLine(page, pantry.tasks[0] ?? "")).toBeVisible({ visible: !folded });
  await page.keyboard.press("Escape");
  return heading;
}

test("folds a heading's section away under it", async ({ page, measure }) => {
  let at = { x: 0, y: 0 };
  await measure("folds a heading's section", {
    prepare: async () => {
      const heading = await foldedIs(page, false);
      await heading.click();
      at = await restingMiddleOf(page, foldOf(page, "Fold"));
    },
    act: () => tap(page, at),
    arrived: () => expect(taskLine(page, pantry.tasks[0] ?? "")).toBeHidden(),
  });
});

test("unfolds a heading's section from under it", async ({ page, measure }) => {
  let at = { x: 0, y: 0 };
  await measure("unfolds a heading's section", {
    prepare: async () => {
      await foldedIs(page, true);
      at = await restingMiddleOf(page, foldOf(page, "Unfold"));
    },
    act: () => tap(page, at),
    arrived: () => expect(taskLine(page, pantry.tasks.at(-1) ?? "")).toBeVisible(),
  });
});
