import { newAppAddress } from "@foyer/shared/documents";
import { expect, type Page } from "@playwright/test";
import { holdTakes } from "../../src/documents/frame/finger";
import { holdingFingerOn, type Place } from "../../web-checks/documents/fingers";
import { addMadeUpPages, goTo, rowOf, titleOf } from "../../web-checks/documents/new-app";
import { signIn } from "../../web-checks/sign-in";
import { test } from "../measure";

const seeds = "Order seeds for spring";
const pots = "Bring the lemon pots inside";

test.beforeEach(async ({ page }) => {
  await signIn(page, undefined, newAppAddress);
  await expect(titleOf(page, "Today")).toBeVisible();
  await addMadeUpPages(page);
  await goTo(page, "Garden");
});

test("drags a line above another", async ({ page, measure }) => {
  const finger = await holdingFingerOn(page);
  let [below, above] = [seeds, pots];
  let [from, to] = [await middleOf(page, below), await middleOf(page, above)];

  await measure("drags a line above another in the new app", {
    hold: holdTakes,
    prepare: async () => {
      if ((await middleOf(page, seeds)).y < (await middleOf(page, pots)).y) {
        [below, above] = [pots, seeds];
      } else [below, above] = [seeds, pots];
      [from, to] = [await middleOf(page, below), await middleOf(page, above)];
    },
    act: async () => {
      await finger.hold(from);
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

  await measure("chooses a line in the new app", {
    hold: holdTakes,
    prepare: async () => {
      if (await tools.isVisible()) await tools.getByRole("button", { name: "Done" }).tap();
      await expect(tools).toBeHidden();
      at = await middleOf(page, seeds);
    },
    act: async () => {
      await finger.hold(at);
      await finger.lift();
    },
    arrived: () => expect(tools).toBeVisible(),
  });
});

async function middleOf(page: Page, name: string): Promise<Place> {
  const box = await rowOf(page, name).boundingBox();
  if (!box) throw new Error(`“${name}” isn't on the page.`);
  return { x: box.x + Math.min(box.width / 2, 120), y: box.y + box.height / 2 };
}
