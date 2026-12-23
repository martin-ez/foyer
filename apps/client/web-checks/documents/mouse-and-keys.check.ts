import { expect, type Page, test } from "@playwright/test";
import { onlyWide } from "../browser";
import { saveScreenshot } from "../screenshot";
import { bundleBuildTimeout, goTo, openNewApp, pageOf, rowOf, titleOf, valuesOf } from "./new-app";

const seeds = "Order seeds for spring";
const pots = "Bring the lemon pots inside";

test.beforeEach(async ({ page }) => {
  test.setTimeout(bundleBuildTimeout + 30_000);
  await openNewApp(page);
  await goTo(page, "Garden");
});

test("the keyboard goes from line to line, and moves, opens, dates and finds things", {
  tag: onlyWide,
}, async ({ page }) => {
  const typedIn = page.locator("textarea:focus");
  await clickIn(page, seeds);
  await page.keyboard.press("ArrowUp");
  await expect(typedIn).toHaveValue(pots);
  await page.keyboard.press("ArrowDown");
  await expect(typedIn).toHaveValue(seeds);

  await page.keyboard.press("Alt+ArrowUp");
  await expect.poll(() => tasksOn(page)).toEqual([seeds, pots]);
  await page.keyboard.press("Alt+ArrowDown");
  await expect.poll(() => tasksOn(page)).toEqual([pots, seeds]);

  await page.keyboard.press("Control+d");
  await expect(page.getByRole("dialog", { name: "Date" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Date" })).toBeHidden();
  await page.keyboard.press("ArrowUp");
  await expect(typedIn).toHaveValue(pots);
  await page.keyboard.press("Control+Enter");
  await expect(titleOf(page, pots)).toBeVisible();

  await page.keyboard.press("Control+k");
  const search = page.getByRole("dialog", { name: "Search" });
  await expect(search.getByRole("textbox", { name: "Search" })).toBeFocused();
  await page.keyboard.type("order the goose");
  await expect(search.getByText("Order the goose").first()).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(titleOf(page, "Order the goose")).toBeVisible();
});

test(
  "the date stands over its line's column, and the wheel turns its month",
  {
    tag: onlyWide,
  },
  async ({ page }, testInfo) => {
    await clickIn(page, seeds);
    await page.getByRole("button", { name: "Give it a date" }).click();
    const panel = page.getByRole("dialog", { name: "Date" });
    const month = panel.locator('[role="grid"]:not([inert] *)');
    await expect(month).toBeVisible();
    const before = (await month.getAttribute("aria-label")) ?? "";
    await saveScreenshot(page, testInfo, "new-app-date-in-column");
    await month.hover();
    await page.mouse.wheel(0, 120);
    await expect(month).not.toHaveAccessibleName(before);
    await page.waitForTimeout(600);
    await page.mouse.wheel(0, -120);
    await expect(month).toHaveAccessibleName(before);
  },
);

test("a click on a line's dots chooses it, and one on its arrow opens it", {
  tag: onlyWide,
}, async ({ page }) => {
  await rowOf(page, seeds).hover();
  await page.locator("[data-dots]").last().click();
  const chosen = page.getByRole("toolbar", { name: "Chosen lines" });
  await expect(chosen).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(chosen).toBeHidden();
  await rowOf(page, seeds).hover();
  await page.getByRole("button", { name: `Open ${seeds}` }).click();
  await expect(titleOf(page, seeds)).toBeVisible();
});

test("a number key sends the line being sorted to that space", { tag: onlyWide }, async ({
  page,
}) => {
  await goTo(page, "Inbox");
  await page.getByRole("button", { name: /^Sort all/ }).click();
  const bar = page.getByRole("toolbar", { name: "Sort this line" });
  const second = bar.getByRole("button", { name: /^Move to / }).nth(1);
  const name = (await second.getAttribute("aria-label"))?.replace("Move to ", "") ?? "";
  await page.keyboard.press("2");
  await expect(page.getByText(`is in ${name}`)).toBeVisible();
});

async function clickIn(page: Page, name: string) {
  await rowOf(page, name).click({ position: { x: 60, y: 12 } });
  await expect(page.locator("textarea:focus")).toHaveValue(name);
}

function tasksOn(page: Page): Promise<string[]> {
  return valuesOf(pageOf(page, "Garden").getByRole("textbox", { name: "Task" }));
}
