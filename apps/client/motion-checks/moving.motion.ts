import { expect, type Locator } from "@playwright/test";
import {
  addMadeUpPages,
  closeMenuOf,
  fingerOn,
  goTo,
  hasColumns,
  menuOf,
  middleOf,
  openMenu,
  pageOf,
  rowOf,
  titleOf,
  wayBackFrom,
} from "../web-checks/app";
import { signIn } from "../web-checks/sign-in";
import { test } from "./measure";

const restsBefore = 100;

test.beforeEach(async ({ page }) => {
  await signIn(page);
  await expect(titleOf(page, "Today")).toBeVisible();
  await addMadeUpPages(page);
});

test("opens and closes the menu", async ({ page, measure }) => {
  const open = page.getByRole("button", { name: "Open the menu" });
  const close = closeMenuOf(page);

  await measure("opens the menu", {
    prepare: async () => {
      if (await close.isVisible()) await close.tap();
      await expect(close).toBeHidden();
    },
    act: () => open.tap(),
    arrived: () => expect(close).toBeVisible(),
  });
  await measure("closes the menu", {
    prepare: async () => {
      if (await close.isHidden()) await open.tap();
      await expect(close).toBeVisible();
    },
    act: () => close.tap(),
    arrived: () => expect(close).toBeHidden(),
  });
});

test("goes to another place by the menu", async ({ page, measure }) => {
  const christmas = menuOf(page).getByRole("button", { name: "Christmas" });

  await measure("goes to a space by the menu", {
    prepare: async () => {
      if (await titleOf(page, "Christmas").isVisible()) await goTo(page, "Today");
      await openMenu(page);
    },
    act: () => christmas.tap(),
    arrived: () => expect(titleOf(page, "Christmas")).toBeVisible(),
  });
});

test("opens an item from its row and goes back into it", async ({ page, measure }) => {
  const row = page.getByRole("link", { name: "Order the goose" }).first();
  const back = wayBackFrom(page, "Order the goose", "Today");
  const item = titleOf(page, "Order the goose");

  await measure("opens an item", {
    prepare: async () => {
      if (await item.isVisible()) await back.tap();
      await expect(titleOf(page, "Today")).toBeVisible();
    },
    act: () => row.tap(),
    arrived: () => expect(item).toBeVisible(),
  });
  await measure("goes back into an item's row", {
    prepare: async () => {
      if (await item.isHidden()) await row.tap();
      await expect(item).toBeVisible();
    },
    act: () => back.tap(),
    arrived: async () => {
      await expect(item).toBeHidden();
      await expect(titleOf(page, "Today")).toBeVisible();
    },
  });
});

test("opens pages side by side", async ({ page, measure }) => {
  test.skip(!hasColumns(page), "Only a wide screen has columns");
  await goTo(page, "Christmas");
  const menu = titleOf(page, "Dinner menu");
  const goose = titleOf(page, "Roast goose");
  const stuffing = titleOf(page, "Apple and sage stuffing");
  await rowOf(page, "Dinner menu").tap();
  await expect(menu).toBeVisible();

  await measure("opens another page in the place of the one beside", {
    prepare: async () => {
      if (await menu.isHidden()) await rowOf(page, "Dinner menu").tap();
      await expect(menu).toBeVisible();
    },
    act: () => rowOf(page, "Order the goose").tap(),
    arrived: async () => {
      await expect(menu).toBeHidden();
      await expect(titleOf(page, "Order the goose")).toBeVisible();
    },
  });

  await rowOf(page, "Dinner menu").tap();
  await pageOf(page, "Dinner menu").getByRole("link", { name: "Roast goose" }).tap();
  await expect(goose).toBeVisible();
  await measure("opens a level deeper than fits", {
    prepare: async () => {
      if (await stuffing.isVisible()) await page.goBack();
      await expect(stuffing).toBeHidden();
      await expect(menu).toBeVisible();
    },
    act: () =>
      pageOf(page, "Roast goose").getByRole("link", { name: "Apple and sage stuffing" }).tap(),
    arrived: async () => {
      await expect(stuffing).toBeVisible();
      await expect(menu).toBeHidden();
    },
  });
  await measure("goes back up by a block", {
    prepare: async () => {
      if (await stuffing.isHidden()) {
        await pageOf(page, "Roast goose")
          .getByRole("link", { name: "Apple and sage stuffing" })
          .tap();
      }
      await expect(stuffing).toBeVisible();
    },
    act: () => page.getByRole("button", { name: "Go to Dinner menu" }).tap(),
    arrived: async () => {
      await expect(menu).toBeVisible();
      await expect(stuffing).toBeHidden();
    },
  });
});

test("scrolls from a row", async ({ page, measure }) => {
  test.skip(hasColumns(page), "Only a phone's screen is too short for the page");
  await goTo(page, "Christmas");
  const finger = await fingerOn(page);
  let [row, other] = [rowOf(page, "Order the goose"), rowOf(page, "Wrap the small presents")];
  let from = await middleOf(row);

  await measure("scrolls from a row", {
    hold: restsBefore,
    prepare: async () => {
      [row, other] = [other, row];
      await titleOf(page, "Christmas").evaluate((title) => title.scrollIntoView({ block: "end" }));
      from = await middleOf(row);
    },
    act: async () => {
      await finger.down(from.x, from.y);
      await page.waitForTimeout(restsBefore);
      await finger.slideTo(from.x, from.y - 200);
      await finger.up();
    },
    arrived: async () => expect((await middleOf(row)).y).toBeLessThan(from.y - 100),
  });
});

test("swipes the menu open from a row", async ({ page, measure }) => {
  test.skip(hasColumns(page), "Only a phone's menu is swiped open");
  const finger = await fingerOn(page);
  const close = closeMenuOf(page);
  let [row, other] = [rowOf(page, "Boiler service"), rowOf(page, "Carol rehearsal")];
  let { y } = await middleOf(row);

  await measure("swipes the menu open from a row", {
    hold: restsBefore,
    prepare: async () => {
      if (await close.isVisible()) await close.tap();
      await expect(close).toBeHidden();
      [row, other] = [other, row];
      ({ y } = await middleOf(row));
    },
    act: async () => {
      await finger.down(20, y);
      await page.waitForTimeout(restsBefore);
      await finger.slideTo(300, y);
      await finger.up();
    },
    arrived: () => expect(close).toBeVisible(),
  });
});

test("follows a link", async ({ page, measure }) => {
  const manual = titleOf(page, "House manual");
  await page.getByRole("link", { name: "Boiler service" }).first().tap();
  await expect(titleOf(page, "Boiler service")).toBeVisible();

  await measure("follows a link", {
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

  await measure("ticks an item", {
    prepare: async () => {
      if (await untick.isVisible()) await untick.tap();
      await expect(tick).toBeVisible();
    },
    act: () => tick.tap(),
    arrived: () => expect(untick).toBeVisible(),
  });
});

test("ticks an item on its own page", async ({ page, measure }) => {
  const goose = titleOf(page, "Order the goose");
  await rowOf(page, "Order the goose").tap();
  await expect(goose).toBeVisible();
  const tick = page.getByRole("button", { name: "Tick Order the goose" }).last();
  const untick = page.getByRole("button", { name: "Untick Order the goose" }).last();

  await measure("ticks an item on its own page", {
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
  await goTo(page, "Settings");

  await measure("opens a page of Settings", {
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
  await measure("mixes the paint while a slider slides", {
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
