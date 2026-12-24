import { expect, type Page } from "@playwright/test";
import { holdTakes } from "../../src/documents/frame/finger";
import {
  addMadeUpPages,
  fingerOn,
  goTo,
  menuOf,
  openMenu,
  titleOf,
  untilNothingMoves,
} from "../../web-checks/documents/new-app";
import { signIn } from "../../web-checks/sign-in";
import { test } from "../measure";

test.beforeEach(async ({ page }) => {
  await signIn(page);
  await expect(titleOf(page, "Today")).toBeVisible();
  await addMadeUpPages(page);
});

test("lights the next line while the Inbox is sorted", async ({ page, measure }) => {
  await goTo(page, "Inbox");
  await page.getByRole("button", { name: /^Sort all/ }).tap();
  const skip = page
    .getByRole("toolbar", { name: "Sort this line" })
    .getByRole("button", { name: "Skip" });
  await expect(skip).toBeVisible();

  await measure("lights the next line of the Inbox in the new app", {
    act: () => skip.tap(),
    arrived: () => expect(page.getByText(/stays in your Inbox/)).toBeVisible(),
  });
});

test("lights a line that the message about the last one would cover", async ({ page, measure }) => {
  await goTo(page, "Inbox");
  const bar = page.getByRole("toolbar", { name: "Sort this line" });
  const above = page.getByText("Marta’s sister is allergic to nuts").first();

  await measure("lights a line of the Inbox over a message in the new app", {
    prepare: async () => {
      if (await bar.isVisible()) await bar.getByRole("button", { name: "Done" }).tap();
      await titleOf(page, "Inbox").scrollIntoViewIfNeeded();
      await page.getByRole("button", { name: /^Sort all/ }).tap();
      await above.tap({ force: true });
      await untilNothingMoves(page);
    },
    act: () => bar.getByRole("button", { name: "Skip" }).tap(),
    arrived: () => expect(page.getByText(/^“Marta’s.*stays in your Inbox/)).toBeVisible(),
  });
});

test("opens a space's menu", async ({ page, measure }) => {
  await goTo(page, "Christmas");
  const archive = page.getByRole("button", { name: "Archive", exact: true });

  await measure("opens a space's menu in the new app", {
    prepare: async () => {
      if (await archive.isVisible()) await page.keyboard.press("Escape");
      await expect(archive).toBeHidden();
    },
    act: () => page.getByRole("button", { name: "More for this space" }).tap(),
    arrived: () => expect(archive).toBeVisible(),
  });
});

test("opens the icons a space can have", async ({ page, measure }) => {
  await goTo(page, "Christmas");
  const archive = page.getByRole("button", { name: "Archive", exact: true });
  const field = page.getByRole("textbox", { name: "Find an icon" });

  await measure("opens a space's icons in the new app", {
    prepare: async () => {
      if (await field.isVisible()) await page.keyboard.press("Escape");
      await expect(field).toBeHidden();
      await page.getByRole("button", { name: "More for this space" }).tap();
      await expect(archive).toBeVisible();
      await untilNothingMoves(page);
    },
    act: () => page.getByRole("button", { name: "Icon", exact: true }).tap(),
    arrived: () => expect(page.getByRole("radio", { name: "House", exact: true })).toBeVisible(),
  });
});

test("drags a space to another place in the menu", async ({ page, measure }) => {
  await openMenu(page);
  const finger = await fingerOn(page);
  let [below, above] = ["Garden", "Home"];
  const lookAgain = async () => {
    const isAbove = (await middleOf(page, below)).y < (await middleOf(page, above)).y;
    if (isAbove) [below, above] = [above, below];
    return { from: await middleOf(page, below), to: await middleOf(page, above) };
  };
  let { from, to } = await lookAgain();

  await measure("drags a space to another place in the new app's menu", {
    hold: holdTakes,
    prepare: async () => {
      ({ from, to } = await lookAgain());
    },
    act: async () => {
      await finger.down(from.x, from.y);
      await page.waitForTimeout(450);
      await finger.slideTo(to.x, to.y);
      await finger.up();
    },
    arrived: async () => {
      expect((await middleOf(page, below)).y).toBeLessThan((await middleOf(page, above)).y);
    },
  });
});

async function middleOf(page: Page, name: string) {
  const box = await menuOf(page).getByRole("button", { name }).boundingBox();
  if (!box) throw new Error(`“${name}” isn't in the menu.`);
  return { x: box.x + 60, y: box.y + box.height / 2 };
}
