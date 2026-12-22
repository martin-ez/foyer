import { expect } from "@playwright/test";
import { expectOnFreshPage, freshPage, openNotebookOf, putNotebookBack } from "../web-checks/notes";
import { openedPicture, stickPicture } from "../web-checks/pictures";
import { test, untilStill } from "./measure";
import { openHousehold, restingMiddleOf, tap } from "./motion";

test.beforeEach(async ({ page }) => {
  await openHousehold(page);
  await openNotebookOf(page, "House");
});

test.afterEach(async ({ page }) => {
  await putNotebookBack(page);
});

test("grows a picture out of its sticker as it's tapped, and shrinks it back as it's put back", async ({
  page,
  measure,
}) => {
  await page.getByRole("button", { name: "New note" }).click();
  await expectOnFreshPage(page);
  const sticker = await stickPicture(page, freshPage(page), "Bean wigwam");
  const opened = openedPicture(page, "Bean wigwam");
  let at = { x: 0, y: 0 };
  await measure("grows a picture out of its sticker", {
    prepare: async () => {
      if ((await opened.count()) > 0) await page.keyboard.press("Escape");
      await expect(opened).toHaveCount(0);
      at = await restingMiddleOf(page, sticker);
    },
    act: () => tap(page, at),
    arrived: () => expect(opened).toBeVisible(),
  });
  await measure("shrinks an opened picture back into its sticker", {
    prepare: async () => {
      if ((await opened.count()) === 0) await tap(page, await restingMiddleOf(page, sticker));
      await expect(opened).toBeVisible();
      await untilStill(page);
    },
    act: () => page.keyboard.press("Escape"),
    arrived: () => expect(opened).toHaveCount(0),
  });
});
