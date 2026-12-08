import { expect, type Page, test } from "@playwright/test";
import { notebookInCorner, notebookOnItsOwn } from "./notes";
import { boxOf, bundleBuildTimeout, openSpaceOfItsOwn, viewTitle } from "./tasks";

test.skip(
  ({ viewport }) => (viewport?.width ?? 0) >= 700,
  "Only a phone keeps the notebook in the corner.",
);

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 30_000);
});

/** Holds the notebook in the corner until it lifts, then moves the finger `up` points up. */
async function holdAndLift(page: Page, up: number) {
  const corner = await boxOf(notebookInCorner(page));
  const from = { x: corner.x + corner.width / 2, y: corner.y + corner.height - 20 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.waitForTimeout(600);
  await page.mouse.move(from.x, from.y - up, { steps: 12 });
}

test("lays a space's notebook over its list by holding it and swiping it up", async ({ page }) => {
  const space = await openSpaceOfItsOwn(page);
  const { height = 0 } = page.viewportSize() ?? {};
  await holdAndLift(page, height * 0.6);
  await page.mouse.up();

  await expect(notebookOnItsOwn(page)).toBeVisible();
  await expect(viewTitle(page)).toHaveText(space);
  await expect(notebookInCorner(page)).toHaveCount(0);
});

test("puts the held notebook back in the corner when let go before it's swiped up", async ({
  page,
}) => {
  const space = await openSpaceOfItsOwn(page);
  await holdAndLift(page, 10);
  await page.mouse.up();

  await expect(notebookInCorner(page)).toBeVisible();
  await expect(notebookOnItsOwn(page)).toHaveCount(0);
  await expect(viewTitle(page)).toHaveText(space);
});
