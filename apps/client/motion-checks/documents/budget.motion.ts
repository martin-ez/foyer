import { newAppAddress } from "@foyer/shared/documents";
import { expect, type Page } from "@playwright/test";
import { holdTakes } from "../../src/documents/frame/finger";
import { holdingFingerOn, type Place } from "../../web-checks/documents/fingers";
import {
  addMadeUpPages,
  goTo,
  rowOf,
  titleOf,
  wayBackFrom,
} from "../../web-checks/documents/new-app";
import { signIn } from "../../web-checks/sign-in";
import { test } from "../measure";

test.beforeEach(async ({ page }) => {
  await signIn(page, undefined, newAppAddress);
  await expect(titleOf(page, "Today")).toBeVisible();
  await addMadeUpPages(page);
  await goTo(page, "Budget");
});

test("opens a kind of the Budget and goes back", async ({ page, measure }) => {
  const kind = page.getByRole("link", { name: "Open Expenses" });
  const back = wayBackFrom(page, "Expenses", "Budget");

  await measure("opens a kind of the new app's Budget", {
    responseBudget: { phone: 240 },
    prepare: async () => {
      if (await titleOf(page, "Expenses").isVisible()) await back.tap();
      await expect(titleOf(page, "Budget")).toBeVisible();
    },
    act: () => kind.tap(),
    arrived: () => expect(titleOf(page, "Expenses")).toBeVisible(),
  });
  await measure("goes back to the new app's Budget", {
    prepare: async () => {
      if (await titleOf(page, "Expenses").isHidden()) await kind.tap();
      await expect(titleOf(page, "Expenses")).toBeVisible();
    },
    act: () => back.tap(),
    arrived: async () => {
      await expect(titleOf(page, "Expenses")).toBeHidden();
      await expect(titleOf(page, "Budget")).toBeVisible();
    },
  });
});

test("types an amount, and the strip follows", async ({ page, measure }) => {
  const amount = (words: string) =>
    page.getByRole("button", { name: new RegExp(`^Amount of Phone, \\D?${words} a month$`) });
  await page.getByRole("button", { name: /^Amount of Phone/ }).tap();
  const key = (name: string) => page.getByRole("button", { name, exact: true });
  await key("2").tap();

  await measure("types an amount in the new app's Budget", {
    prepare: async () => {
      if (await amount("22").isVisible()) await key("Delete").tap();
      await expect(amount("2")).toBeVisible();
    },
    act: () => key("2").tap(),
    arrived: () => expect(amount("22")).toBeVisible(),
  });
});

test("drags a line into another kind", async ({ page, measure }) => {
  const finger = await holdingFingerOn(page);
  const undo = page.getByRole("button", { name: "Undo" });
  let [from, to] = [await middleOf(page, "Phone"), await middleOf(page, "Salary")];

  await measure("drags a line into another kind of the new app's Budget", {
    hold: holdTakes,
    prepare: async () => {
      if (await undo.isVisible()) await undo.tap();
      await expect(undo).toBeHidden();
      await expect
        .poll(async () => (await middleOf(page, "Phone")).y)
        .toBeGreaterThan((await middleOf(page, "Marta’s salary")).y + 60);
      [from, to] = [await middleOf(page, "Phone"), await middleOf(page, "Salary")];
    },
    act: async () => {
      await finger.hold(from);
      await finger.drag({ x: from.x, y: to.y + 20 }, 480);
      await finger.lift();
    },
    arrived: () => expect(page.getByRole("status")).toContainText("“Phone” is in Income"),
  });
});

test("tries some changes", async ({ page, measure }) => {
  const name = page.getByRole("textbox", { name: "The draft’s name" });
  const drafts = page.getByRole("button", { name: "Drafts and earlier plans" }).last();
  const tries = page.getByRole("button", { name: "Try some changes" });

  await measure("lays a draft over the new app's Budget", {
    prepare: async () => {
      if (await name.isVisible())
        await page.getByRole("button", { name: "Back to the plan" }).tap();
      await expect(name).toBeHidden();
      await drafts.tap();
      await expect(tries).toBeVisible();
    },
    act: () => tries.tap(),
    arrived: () => expect(name).toBeVisible(),
  });
});

async function middleOf(page: Page, name: string): Promise<Place> {
  const box = await rowOf(page, name).boundingBox();
  if (!box) throw new Error(`“${name}” isn't on the page.`);
  return { x: box.x + 80, y: box.y + box.height / 2 };
}
