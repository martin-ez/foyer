import { expect, type Page } from "@playwright/test";
import { holdTakes } from "../src/frame/finger";
import { addMadeUpPages, goTo, rowOf, titleOf } from "../web-checks/app";
import { holdingFingerOn, type Place } from "../web-checks/fingers";
import { signIn } from "../web-checks/sign-in";
import { restsToHold, test } from "./measure";

const seeds = "Order seeds for spring";
const pots = "Bring the lemon pots inside";
const plumber = "Pay the plumber";

test.beforeEach(async ({ page }) => {
  await signIn(page);
  await expect(titleOf(page, "Today")).toBeVisible();
  await addMadeUpPages(page);
  await goTo(page, "Garden");
});

test("drags a line above another", async ({ page, measure }) => {
  const finger = await holdingFingerOn(page);
  let [below, above] = [seeds, pots];
  let [from, to] = [await middleOf(page, below), await middleOf(page, above)];

  await measure("drags a line above another", {
    hold: holdTakes,
    prepare: async () => {
      if ((await middleOf(page, seeds)).y < (await middleOf(page, pots)).y) {
        [below, above] = [pots, seeds];
      } else [below, above] = [seeds, pots];
      [from, to] = [await middleOf(page, below), await middleOf(page, above)];
    },
    act: async () => {
      await finger.press(from);
      await page.waitForTimeout(restsToHold);
      await finger.drag({ x: from.x, y: to.y - 30 }, 480);
      await finger.lift();
    },
    arrived: async () => {
      expect((await middleOf(page, below)).y).toBeLessThan((await middleOf(page, above)).y);
    },
  });
});

test("chooses a line", async ({ page, measure }) => {
  const finger = await holdingFingerOn(page);
  const tools = page.getByRole("toolbar", { name: "Chosen lines" });
  let at = await middleOf(page, seeds);

  await measure("chooses a line", {
    hold: holdTakes,
    prepare: async () => {
      if (await tools.isVisible()) await tools.getByRole("button", { name: "Done" }).tap();
      await expect(tools).toBeHidden();
      at = await middleOf(page, seeds);
    },
    act: async () => {
      await finger.press(at);
      await page.waitForTimeout(restsToHold);
      await finger.lift();
    },
    arrived: () => expect(tools).toBeVisible(),
  });
});

test("chooses a line on Today and opens a month for it", async ({ page, measure }) => {
  await goTo(page, "Today");
  const finger = await holdingFingerOn(page);
  const tools = page.getByRole("toolbar", { name: "Chosen lines" });
  const month = tools.getByRole("grid").first();
  let at = await middleOf(page, plumber);

  await measure("chooses a line on Today", {
    hold: holdTakes,
    prepare: async () => {
      if (await tools.isVisible()) await tools.getByRole("button", { name: "Done" }).tap();
      await expect(tools).toBeHidden();
      at = await middleOf(page, plumber);
    },
    act: async () => {
      await finger.press(at);
      await page.waitForTimeout(restsToHold);
      await finger.lift();
    },
    arrived: () => expect(tools).toBeVisible(),
  });
  const anotherDay = tools.getByRole("button", { name: "Another day" });
  await measure("opens a month for chosen lines", {
    prepare: async () => {
      if (await month.isVisible()) await anotherDay.tap();
      await expect(month).toBeHidden();
    },
    act: () => anotherDay.tap(),
    arrived: () => expect(month).toBeVisible(),
  });
});

async function middleOf(page: Page, name: string): Promise<Place> {
  const box = await rowOf(page, name).boundingBox();
  if (!box) throw new Error(`“${name}” isn't on the page.`);
  return { x: box.x + Math.min(box.width / 2, 120), y: box.y + box.height / 2 };
}
