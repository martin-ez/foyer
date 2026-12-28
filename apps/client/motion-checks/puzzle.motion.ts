import { addDays } from "@foyer/shared";
import { expect } from "@playwright/test";
import { goTo, titleOf } from "../web-checks/app";
import { openGame } from "../web-checks/games";
import { signIn } from "../web-checks/sign-in";
import { boardOf, slideWithFinger, slideWithMouse, solutionOf } from "../web-checks/solving";
import { test } from "./measure";
import { openOnDay, startOnDay } from "./on-day";

const aThursday = "2026-12-31";

test("slides a row of Yarn, and solves it", async ({ page, measure }) => {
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
      await openGame(page, "Yarn");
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
