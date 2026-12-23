import { newAppAddress } from "@foyer/shared/documents";
import { expect, type Locator, type Page } from "@playwright/test";
import { signIn } from "../../web-checks/sign-in";
import { test } from "../measure";

test.beforeEach(async ({ page }) => {
  await signIn(page, undefined, newAppAddress);
  await expect(titleOf(page, "Today")).toBeVisible();
});

test("opens and closes the menu", async ({ page, measure }) => {
  const menu = page.getByRole("navigation", { name: "Menu" });
  const open = page.getByRole("button", { name: "Open the menu" });
  const close = page.getByRole("button", { name: "Close the menu" });

  await measure("opens the new app's menu", {
    prepare: async () => {
      if (await menu.isVisible()) await close.tap();
      await expect(menu).toBeHidden();
    },
    act: () => open.tap(),
    arrived: () => expect(menu).toBeVisible(),
  });
  await measure("closes the new app's menu", {
    prepare: async () => {
      if (await menu.isHidden()) await open.tap();
      await expect(menu).toBeVisible();
    },
    act: () => close.tap(),
    arrived: () => expect(menu).toBeHidden(),
  });
});

test("goes to another place by the menu", async ({ page, measure }) => {
  const menu = page.getByRole("navigation", { name: "Menu" });
  const open = page.getByRole("button", { name: "Open the menu" });
  const christmas = menu.getByRole("button", { name: "Christmas" });

  await measure("goes to a space by the new app's menu", {
    prepare: async () => {
      if (await titleOf(page, "Christmas").isVisible()) {
        await open.tap();
        await menu.getByRole("button", { name: "Today" }).tap();
      }
      await expect(titleOf(page, "Today")).toBeVisible();
      await open.tap();
      await expect(menu).toBeVisible();
    },
    act: () => christmas.tap(),
    arrived: () => expect(titleOf(page, "Christmas")).toBeVisible(),
  });
});

test("opens an item from its row and goes back into it", async ({ page, measure }) => {
  const row = page.getByRole("link", { name: "Order the goose" }).first();
  const back = page.getByRole("button", { name: "Back to Today" }).first();
  const item = titleOf(page, "Order the goose");

  await measure("opens an item in the new app", {
    prepare: async () => {
      if (await item.isVisible()) await back.tap();
      await expect(titleOf(page, "Today")).toBeVisible();
    },
    act: () => row.tap(),
    arrived: () => expect(item).toBeVisible(),
  });
  await measure("goes back into an item's row in the new app", {
    prepare: async () => {
      if (await item.isHidden()) await row.tap();
      await expect(item).toBeVisible();
    },
    act: () => back.tap(),
    arrived: () => expect(titleOf(page, "Today")).toBeVisible(),
  });
});

test("follows a link", async ({ page, measure }) => {
  const manual = titleOf(page, "House manual");
  await page.getByRole("link", { name: "Boiler service" }).first().tap();
  await expect(titleOf(page, "Boiler service")).toBeVisible();

  await measure("follows a link in the new app", {
    prepare: async () => {
      if (await manual.isVisible()) await page.goBack();
      await expect(titleOf(page, "Boiler service")).toBeVisible();
    },
    act: () => page.getByRole("link", { name: "House manual" }).tap(),
    arrived: () => expect(manual).toBeVisible(),
  });
});

test("ticks an item", async ({ page, measure }) => {
  const tick = page.getByRole("button", { name: "Tick Pay the plumber" });
  const untick = page.getByRole("button", { name: "Untick Pay the plumber" });

  await measure("ticks an item in the new app", {
    prepare: async () => {
      if (await untick.isVisible()) await untick.tap();
      await expect(tick).toBeVisible();
    },
    act: () => tick.tap(),
    arrived: () => expect(untick).toBeVisible(),
  });
});

test("opens Settings' paint and mixes it", async ({ page, measure }) => {
  const paint = titleOf(page, "Paint");
  await page.getByRole("button", { name: "Open the menu" }).tap();
  const menu = page.getByRole("navigation", { name: "Menu" });
  await menu.getByRole("button", { name: "Settings" }).tap();
  await expect(titleOf(page, "Settings")).toBeVisible();

  await measure("opens a page of the new app's Settings", {
    prepare: async () => {
      if (await paint.isVisible()) await page.goBack();
      await expect(titleOf(page, "Settings")).toBeVisible();
    },
    act: () => page.getByRole("link", { name: "Paint" }).tap(),
    arrived: () => expect(paint).toBeVisible(),
  });

  const strength = page.getByRole("slider", { name: "Strength" });
  const { x, y, width, height } = await boxOf(strength);
  const least = x + 10;
  const most = x + width - 10;
  await measure("mixes the new app's paint while a slider slides", {
    prepare: async () => {
      await page.mouse.up();
      await page.getByRole("button", { name: "Shuffle" }).tap();
      await page.mouse.move(least, y + height / 2);
      await page.mouse.down();
    },
    act: async () => {
      const steps = 30;
      for (let step = 1; step <= steps; step++) {
        await page.mouse.move(least + ((most - least) * step) / steps, y + height / 2);
        await page.waitForTimeout(16);
      }
    },
    arrived: () => expect(strength).toHaveValue("0.8"),
  });
});

async function boxOf(shown: Locator) {
  const box = await shown.boundingBox();
  if (!box) throw new Error("Not shown");
  return box;
}

function titleOf(page: Page, name: string) {
  return page.getByRole("heading", { level: 1, name, exact: true });
}
