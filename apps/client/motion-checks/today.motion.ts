import { expect } from "@playwright/test";
import { holdTakes } from "../src/frame/finger";
import { addMadeUpPages, fingerOn, hasColumns, middleOf, rowOf, titleOf } from "../web-checks/app";
import { signIn } from "../web-checks/sign-in";
import { restsToHold, test } from "./measure";

test.beforeEach(async ({ page }) => {
  test.skip(hasColumns(page), "Only a phone has the hours of Today in place of its list");
  await signIn(page);
  await expect(titleOf(page, "Today")).toBeVisible();
  await addMadeUpPages(page);
});

test("turns Today from its list to its hours", async ({ page, measure }) => {
  const [list, hours] = ["List", "Hours"].map((name) =>
    page.getByRole("button", { name, exact: true }),
  );
  const onHours = page.getByRole("button", { name: "Add something at an hour" });
  const plumber = rowOf(page, "Pay the plumber");
  const finger = await fingerOn(page);
  const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
  const showList = async () => {
    if (await onHours.isVisible()) await list?.tap();
    await expect(plumber).toBeVisible();
  };

  await measure("goes from Today's list to its hours", {
    prepare: showList,
    act: async () => hours?.tap(),
    arrived: () => expect(onHours).toBeVisible(),
  });
  await measure("swipes from Today's list to its hours", {
    prepare: showList,
    act: async () => {
      await finger.down(width - 60, height / 2);
      await finger.slideTo(width / 3, height / 2);
      await finger.up();
    },
    arrived: () => expect(onHours).toBeVisible(),
  });
  await measure("carries a task from Today's list to its hours", {
    hold: holdTakes,
    prepare: showList,
    act: async () => {
      const [from, to] = [await middleOf(plumber), await middleOf(hours ?? plumber)];
      await finger.down(from.x, from.y);
      await page.waitForTimeout(restsToHold);
      await finger.slideTo(to.x, to.y);
      await page.waitForTimeout(restsToHold);
      await finger.up();
    },
    arrived: () => expect(onHours).toBeVisible(),
  });
});
