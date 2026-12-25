import { expect, type Page } from "@playwright/test";
import { holdTakes } from "../src/frame/finger";
import { addMadeUpPages, goTo, rowOf, titleOf, wayBackFrom } from "../web-checks/app";
import { holdingFingerOn, type Place } from "../web-checks/fingers";
import { signIn } from "../web-checks/sign-in";
import { restsToHold, test } from "./measure";

test.beforeEach(async ({ page }) => {
  await signIn(page);
  await expect(titleOf(page, "Today")).toBeVisible();
  await addMadeUpPages(page);
  await goTo(page, "Budget");
});

test("opens a kind of the Budget and goes back", async ({ page, measure }) => {
  const kind = page.getByRole("link", { name: "Open Expenses" });
  const back = wayBackFrom(page, "Expenses", "Budget");

  await measure("opens a kind of the Budget", {
    responseBudget: { phone: 240 },
    prepare: async () => {
      if (await titleOf(page, "Expenses").isVisible()) await back.tap();
      await expect(titleOf(page, "Budget")).toBeVisible();
    },
    act: () => kind.tap(),
    arrived: () => expect(titleOf(page, "Expenses")).toBeVisible(),
  });
  await measure("goes back to the Budget", {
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

  await measure("types an amount in the Budget", {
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
  let isMoved = false;
  let [from, to] = [await middleOf(page, "Phone"), await middleOf(page, "Salary")];

  await measure("drags a line into another kind of the Budget", {
    hold: holdTakes,
    prepare: async () => {
      if (isMoved) await page.keyboard.press("Control+z");
      isMoved = false;
      await expect
        .poll(async () => {
          const [phone, above] = [
            await middleOf(page, "Phone"),
            await middleOf(page, "Marta’s salary"),
          ];
          return phone.y - above.y;
        })
        .toBeGreaterThan(60);
      [from, to] = [await middleOf(page, "Phone"), await middleOf(page, "Salary")];
    },
    act: async () => {
      await finger.press(from);
      await page.waitForTimeout(restsToHold);
      await finger.drag({ x: from.x, y: to.y + 20 }, 480);
      await finger.lift();
    },
    arrived: async () => {
      await expect(page.getByText("“Phone” is in Income")).toBeAttached();
      isMoved = true;
    },
  });
});

test("tries some changes", async ({ page, measure }) => {
  const name = page.getByRole("textbox", { name: "The draft’s name" });
  const drafts = page.getByRole("button", { name: "Drafts and earlier plans" }).last();
  const tries = page.getByRole("button", { name: "Try some changes" });

  await measure("lays a draft over the Budget", {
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
