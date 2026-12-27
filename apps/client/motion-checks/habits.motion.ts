import { expect } from "@playwright/test";
import { addMadeUpPages, goTo, menuOf, openMenu, titleOf, wayBackFrom } from "../web-checks/app";
import { signIn } from "../web-checks/sign-in";
import { test } from "./measure";

test.beforeEach(async ({ page }) => {
  await signIn(page);
  await expect(titleOf(page, "Today")).toBeVisible();
  await addMadeUpPages(page);
});

test("goes to Habits, with a year of ticks in its quilt", async ({ page, measure }) => {
  const habits = menuOf(page).getByRole("button", { name: "Habits" });

  await measure("goes to Habits", {
    prepare: async () => {
      await goTo(page, "Today");
      await openMenu(page);
    },
    act: () => habits.tap(),
    arrived: () => expect(titleOf(page, "Habits")).toBeVisible(),
  });
});

test("ticks a habit, opens it, and goes over its days", async ({ page, measure }) => {
  await goTo(page, "Habits");
  const tick = page.getByRole("button", { name: /^Tick Read/ });
  const untick = page.getByRole("button", { name: /^Untick Read/ });
  const back = wayBackFrom(page, "Read", "Habits");

  await measure("ticks a habit", {
    prepare: async () => {
      if (await untick.isVisible()) await untick.tap();
      await expect(tick).toBeVisible();
    },
    act: () => tick.tap(),
    arrived: () => expect(untick).toBeVisible(),
  });
  await measure("opens a habit", {
    prepare: async () => {
      if (await titleOf(page, "Read").isVisible()) await back.tap();
      await expect(titleOf(page, "Read")).toBeHidden();
    },
    act: () => page.getByRole("button", { name: "Open Read" }).tap(),
    arrived: () => expect(titleOf(page, "Read")).toBeVisible(),
  });

  const quilt = page.getByRole("slider", { name: "Read in the quilt" });
  let [x, y] = [0, 0];
  await measure("outlines another day of the quilt", {
    prepare: async () => {
      const toToday = page.getByRole("button", { name: "Back to today" }).last();
      if (await toToday.isVisible()) await toToday.tap();
      await expect(toToday).toBeHidden();
      const box = await quilt.boundingBox();
      if (!box) throw new Error("There's no quilt on the page.");
      [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    },
    act: () => page.touchscreen.tap(x, y),
    arrived: () => expect(page.getByRole("button", { name: "Back to today" }).last()).toBeVisible(),
  });
});
