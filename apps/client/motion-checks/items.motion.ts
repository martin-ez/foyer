import { expect } from "@playwright/test";
import {
  captureButton,
  captureField,
  captureSheet,
  closeCapture,
  openCapture,
} from "../web-checks/capture";
import {
  closeItem,
  itemGone,
  itemLayer,
  openFromList,
  spaceMenu,
  taskLine,
} from "../web-checks/tasks";
import { inView, openHousehold, restingMiddleOf, spaces, tap, test } from "./motion";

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

test("folds a list's done tasks away as it hides them, and lays them back with Show", async ({
  page,
  measure,
}) => {
  const done = spaces.Groceries.slice(-2);
  const first = done[0] ?? "";
  const shown = page.getByRole("switch", { name: "Show done tasks" });
  const show = page.getByRole("button", { name: /^Show the (\d+ )?done tasks?$/ });
  await inView(page, "Groceries");
  for (const title of done) {
    const tick = page.getByRole("checkbox", { name: `Done: ${title}`, exact: true });
    if (!(await tick.isChecked())) await tick.click();
  }
  let at = { x: 0, y: 0 };
  await measure("folds a list's done tasks away", {
    prepare: async () => {
      if (!(await shown.isVisible())) await spaceMenu(page).click();
      if (!(await shown.isChecked())) await shown.click();
      await expect(taskLine(page, first)).toBeVisible();
      at = await restingMiddleOf(page, shown);
    },
    act: () => tap(page, at),
    arrived: () => expect(taskLine(page, first)).toBeHidden(),
  });
  await spaceMenu(page).click();
  await measure("lays a list's done tasks back with Show", {
    prepare: async () => {
      if (!(await show.isVisible())) {
        await inView(page, "House");
        await inView(page, "Groceries");
      }
      await show.scrollIntoViewIfNeeded();
      at = await restingMiddleOf(page, show);
    },
    act: () => tap(page, at),
    arrived: () => expect(taskLine(page, first)).toBeVisible(),
  });
  await spaceMenu(page).click();
  await shown.click();
  await expect(shown).toBeChecked();
  await spaceMenu(page).click();
});
