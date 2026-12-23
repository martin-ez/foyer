import { newAppAddress } from "@foyer/shared/documents";
import { expect } from "@playwright/test";
import { holdingFingerOn } from "../../web-checks/documents/fingers";
import { addMadeUpPages, goTo, titleOf } from "../../web-checks/documents/new-app";
import { addPictures, openedPicture, picturesOn } from "../../web-checks/documents/photos";
import { signIn } from "../../web-checks/sign-in";
import { sizeOf, test } from "../measure";

test.beforeEach(async ({ page }) => {
  await signIn(page, undefined, newAppAddress);
  await expect(titleOf(page, "Today")).toBeVisible();
  await addMadeUpPages(page);
  await goTo(page, "Garden");
  await addPictures(page, "#7d9a63", "#a8694a", "#5d7488");
});

test("opens a picture, turns to the next, and puts it back", async ({ page, measure }) => {
  const opened = openedPicture(page);
  const first = picturesOn(page).first();
  await first.scrollIntoViewIfNeeded();

  await measure("opens a picture in the new app", {
    prepare: async () => {
      if ((await opened.count()) > 0) await page.keyboard.press("Escape");
      await expect(opened).toHaveCount(0);
    },
    act: () => first.tap(),
    arrived: () => expect(opened).toBeVisible(),
  });

  const finger = await holdingFingerOn(page);
  const { width, height } = await sizeOf(page);
  const middle = { x: width / 2, y: height / 2 };
  let turns = 0;
  await measure("turns to the next picture in the new app", {
    prepare: async () => {
      turns = (await opened.getByText("1 of 3").count()) > 0 ? -1 : 1;
    },
    act: async () => {
      await finger.press(middle);
      await finger.drag({ x: middle.x + turns * 140, y: middle.y });
      await finger.lift();
    },
    arrived: () => expect(opened.getByText(turns < 0 ? "2 of 3" : "1 of 3")).toBeVisible(),
  });

  await measure("puts a picture back in the new app", {
    prepare: async () => {
      if ((await opened.count()) === 0) await first.tap();
      await expect(opened).toBeVisible();
    },
    act: async () => {
      await finger.press(middle);
      await finger.drag({ x: middle.x, y: middle.y + 160 });
      await finger.lift();
    },
    arrived: () => expect(opened).toHaveCount(0),
  });
});
