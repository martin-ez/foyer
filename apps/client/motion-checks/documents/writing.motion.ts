import { expect, type Page } from "@playwright/test";
import {
  addMadeUpPages,
  fieldOf,
  goTo,
  hasColumns,
  stopTyping,
  tapIn,
  titleOf,
} from "../../web-checks/documents/new-app";
import { signIn } from "../../web-checks/sign-in";
import { test } from "../measure";

test.beforeEach(async ({ page }) => {
  await signIn(page);
  await expect(titleOf(page, "Today")).toBeVisible();
  await addMadeUpPages(page);
});

test("starts and stops typing in a document", async ({ page, measure }) => {
  await goTo(page, "Christmas");
  const tools = page.getByRole("toolbar", { name: "Tools" });
  const add = page.getByRole("button", { name: "Add something" });
  const stop = () =>
    hasColumns(page)
      ? page.keyboard.press("Escape")
      : page.getByRole("button", { name: "Stop typing" }).tap();

  await measure("adds a line to a document in the new app", {
    prepare: async () => {
      if (await tools.isVisible()) await stop();
      await expect(tools).toBeHidden();
    },
    act: () => add.tap(),
    arrived: () => expect(tools).toBeVisible(),
  });
  await measure("stops typing in the new app", {
    prepare: async () => {
      if (await tools.isHidden()) await add.tap();
      await expect(tools).toBeVisible();
    },
    act: stop,
    arrived: () => expect(tools).toBeHidden(),
  });
});

test("opens the keyboard on a line", async ({ page, measure }) => {
  await goTo(page, "Garden");
  const tools = page.getByRole("toolbar", { name: "Tools" });
  const line = await fieldOf(page, "Nothing much");
  let [x, y] = [0, 0];

  await measure("opens the keyboard on a line in the new app", {
    prepare: async () => {
      if (await tools.isVisible()) await stopTyping(page);
      const box = await line.boundingBox();
      [x, y] = [(box?.x ?? 0) + 60, (box?.y ?? 0) + 12];
    },
    act: () => page.touchscreen.tap(x, y),
    arrived: async () => {
      await expect(line).toBeFocused();
      await expect(tools).toBeVisible();
    },
  });
});

test("starts a line in the middle of a document", async ({ page, measure }) => {
  await goTo(page, "Garden");
  const lines = page.getByRole("textbox");
  await tapIn(page, "Nothing much");
  let before = 0;

  await measure("starts a line in the middle of a document in the new app", {
    prepare: async () => {
      await tapIn(page, "Nothing much");
      await page.keyboard.press("Control+End");
      before = await lines.count();
    },
    act: () => page.keyboard.press("Enter"),
    arrived: () => expect(lines).toHaveCount(before + 1),
  });
});

test("unfolds the tasks inside a task", async ({ page, measure }) => {
  const show = page.getByRole("button", { name: /^Show what’s inside / }).first();
  const hide = page.getByRole("button", { name: /^Hide what’s inside / }).first();
  await goTo(page, "Christmas");

  await measure("unfolds the tasks inside a task in the new app", {
    prepare: async () => {
      if (await hide.isVisible()) await hide.tap();
      await expect(show).toBeVisible();
    },
    act: () => show.tap(),
    arrived: () => expect(hide).toBeVisible(),
  });
});

test("opens the date panel and turns its months", async ({ page, measure }) => {
  await goTo(page, "Garden");
  await tapIn(page, "Nothing much");
  await page.getByRole("button", { name: "Give it a date" }).tap();
  const panel = page.getByRole("dialog", { name: "Date" });
  const date = page.getByRole("button", { name: /^Date: / });

  await measure("opens the date panel in the new app", {
    prepare: async () => {
      if (await panel.isVisible()) await date.tap();
      await expect(panel).toBeHidden();
    },
    act: () => date.tap(),
    arrived: () => expect(panel).toBeVisible(),
  });

  const month = panel.locator('[role="grid"]:not([inert] *)');
  let before = "";
  await measure("turns to the next month in the new app", {
    prepare: async () => {
      before = (await month.getAttribute("aria-label")) ?? "";
    },
    act: () => flickLeft(page),
    arrived: () => expect(month).not.toHaveAccessibleName(before),
  });
});

async function flickLeft(page: Page) {
  const box = await page.getByRole("dialog", { name: "Date" }).boundingBox();
  const [middle, y] = [(box?.x ?? 0) + (box?.width ?? 0) / 2, (box?.y ?? 0) + 170];
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", x?: number) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: x === undefined ? [] : [{ x, y }],
    });
  await touch("touchStart", middle + 100);
  for (let step = 1; step <= 8; step++) {
    await page.waitForTimeout(16);
    await touch("touchMove", middle + 100 - step * 20);
  }
  await touch("touchEnd");
}
