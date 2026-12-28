import { addDays } from "@foyer/shared";
import { expect, type Page } from "@playwright/test";
import { goTo, titleOf } from "../web-checks/app";
import { blanketAnswerOf, blanketBoardOf, layWithFinger } from "../web-checks/laying";
import { signIn } from "../web-checks/sign-in";
import { boardOf, slideWithFinger, slideWithMouse, solutionOf } from "../web-checks/solving";
import { test } from "./measure";
import { openOnDay, startOnDay } from "./on-day";

const aThursday = "2026-12-31";

test("slides a row of the puzzle, and solves it", async ({ page, measure }) => {
  await startOnDay(page, aThursday);
  await signIn(page);
  await expect(titleOf(page, "Today")).toBeVisible();
  await page.goto("/yarn");
  await page.getByRole("button", { name: "Start" }).tap();
  await expect(boardOf(page)).toBeVisible();

  const startOver = page.getByRole("button", { name: "Start over" });
  const [slide] = solutionOf(aThursday);
  if (!slide) throw new Error("The puzzle needs slides.");
  await measure("slides a row of the puzzle", {
    prepare: async () => {
      if (await startOver.isVisible()) await startOver.tap();
      await expect(startOver).toBeHidden();
    },
    act: () => slideWithFinger(page, slide),
    arrived: () => expect(startOver).toBeVisible(),
  });

  const solved = page.getByRole("img", { name: "The puzzle, untangled" });
  let day = aThursday;
  await measure("solves the puzzle, whose board glides to its place", {
    budget: { phone: 80 },
    prepare: async () => {
      day = addDays(day, 7);
      await openOnDay(page, day);
      await goTo(page, "Habits");
      await page.getByRole("button", { name: /^Open Daily puzzle/ }).tap();
      await page.getByRole("button", { name: /^Yarn/ }).tap();
      await expect(boardOf(page)).toBeVisible();
      const [first, second] = solutionOf(day);
      for (const each of [first, second]) if (each) await slideWithMouse(page, each);
    },
    act: async () => {
      const last = solutionOf(day).at(-1);
      if (last) await slideWithFinger(page, last);
    },
    arrived: () => expect(solved).toBeVisible(),
  });
});

test("lays a cloth of the blanket, and finishes it", async ({ page, measure }) => {
  await startOnDay(page, aThursday);
  await signIn(page);
  await expect(titleOf(page, "Today")).toBeVisible();
  await page.goto("/blanket");
  await page.getByRole("button", { name: "Start" }).tap();
  await expect(blanketBoardOf(page)).toBeVisible();

  const startOver = page.getByRole("button", { name: "Start over" });
  await measure("lays a cloth of the blanket", {
    prepare: async () => {
      if (await startOver.isVisible()) await startOver.tap();
      await expect(startOver).toBeHidden();
    },
    act: () => layCloth(page, aThursday, 0),
    arrived: () => expect(startOver).toBeVisible(),
  });

  let day = aThursday;
  await measure("finishes the blanket, whose seam runs round it", {
    prepare: async () => {
      day = addDays(day, 7);
      await openOnDay(page, day);
      await goTo(page, "Habits");
      await page.getByRole("button", { name: /^Open Daily puzzle/ }).tap();
      await page.getByRole("button", { name: /^Blanket/ }).tap();
      await expect(blanketBoardOf(page)).toBeVisible();
      const { corners } = blanketAnswerOf(day);
      for (const index of corners.keys()) {
        if (index < corners.length - 1) await layCloth(page, day, index);
      }
    },
    act: () => layCloth(page, day, blanketAnswerOf(day).corners.length - 1),
    arrived: () => expect(page.getByText("The blanket is finished").last()).toBeVisible(),
  });
});

function layCloth(page: Page, day: string, index: number) {
  const { corners, cut } = blanketAnswerOf(day);
  return layWithFinger(page, { day, index, cut, corner: corners[index] as number });
}
