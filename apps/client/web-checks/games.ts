import { expect, type Locator, type Page } from "@playwright/test";
import { titleOf, untilNothingMoves } from "./app";

/** Opens a game of the daily puzzle by its name, from Habits or from where the games are listed. */
export async function openGame(page: Page, name: string) {
  if (!(await titleOf(page, "Daily puzzle").isVisible())) {
    await page.getByRole("button", { name: /^Open Daily puzzle/ }).click();
    await expect(titleOf(page, "Daily puzzle")).toBeVisible();
    await untilNothingMoves(page);
  }
  await gameRowOf(page, name).click();
  await expect(titleOf(page, name)).toBeVisible();
  await untilNothingMoves(page);
}

/** The row of a game where the games are listed, or under one that's solved. */
export function gameRowOf(page: Page, name: string): Locator {
  return page.getByRole("listitem").getByRole("button", { name: new RegExp(`^${name}`) });
}

/** Goes back from a game to where the games are listed. */
export async function backToPuzzle(page: Page) {
  await page.getByRole("button", { name: "Back to Daily puzzle" }).first().click();
  await expect(titleOf(page, "Daily puzzle")).toBeVisible();
  await untilNothingMoves(page);
}
