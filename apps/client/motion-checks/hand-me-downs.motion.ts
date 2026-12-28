import { addDays } from "@foyer/shared";
import { expect } from "@playwright/test";
import { fingerOn, goTo, type Point, titleOf } from "../web-checks/app";
import { openGame } from "../web-checks/games";
import { answerOf, handWithMouse, wayOf, wordsOn } from "../web-checks/handing";
import { signIn } from "../web-checks/sign-in";
import { test } from "./measure";
import { openOnDay, startOnDay } from "./on-day";

const aMonday = "2026-12-28";

test("carries a letter of Hand-me-downs to the next word, and solves it", async ({
  page,
  measure,
}) => {
  await startOnDay(page, aMonday);
  await signIn(page);
  await expect(titleOf(page, "Today")).toBeVisible();
  await page.goto("/hand-me-downs");
  await page.getByRole("button", { name: "Start" }).tap();
  await expect(wordsOn(page)).toBeVisible();

  let way: { from: Point; to: Point } | undefined;
  const { down, slideTo, up } = await fingerOn(page);
  const carryLetter = async () => {
    if (!way) return;
    await down(way.from.x, way.from.y);
    await slideTo(way.to.x, way.to.y);
    await up();
  };

  const startOver = page.getByRole("button", { name: "Start over" });
  const [first] = answerOf(aMonday);
  if (!first) throw new Error("The words need letters");
  await measure("carries a letter to the next word", {
    prepare: async () => {
      if (await startOver.isVisible()) await startOver.tap();
      await expect(startOver).toBeHidden();
      way ??= await wayOf(page, first);
    },
    act: carryLetter,
    arrived: () => expect(startOver).toBeVisible(),
  });

  const solved = page.getByRole("img", { name: /^The words, each a new one: / });
  let day = aMonday;
  await measure("solves the words, whose board glides to its place", {
    prepare: async () => {
      day = addDays(day, 7);
      await openOnDay(page, day);
      await goTo(page, "Habits");
      await openGame(page, "Hand-me-downs");
      const letters = answerOf(day);
      const last = letters.pop();
      for (const hands of letters) await handWithMouse(page, hands);
      if (last) way = await wayOf(page, last);
    },
    act: carryLetter,
    arrived: () => expect(solved).toBeVisible(),
  });
});
