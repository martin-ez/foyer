import { expect, type Locator, type Page, test } from "@playwright/test";
import { saveScreenshot } from "./screenshot";
import { addTask, boxOf, bundleBuildTimeout, openSpaceOfItsOwn } from "./tasks";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 60_000);
});

async function offerUndo(page: Page, message: string) {
  await page.evaluate((offered) => {
    const offerUndo = window.foyerTest?.offerUndo;
    if (!offerUndo) throw new Error("The app has no hook to offer Undo");
    offerUndo(offered);
  }, message);
}

function undone(page: Page): Promise<string[]> {
  return page.evaluate(() => window.foyerTest?.undone?.() ?? []);
}

function undoButton(page: Page): Locator {
  return page.getByRole("button", { name: "Undo", exact: true });
}

function message(page: Page, said: string): Locator {
  return page.getByRole("status").filter({ hasText: said });
}

type Box = { x: number; y: number; width: number; height: number };

function overlaps(a: Box, b: Box) {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

/** Where `locator` is once it has stopped moving, as after the message rises into its place. */
async function restingBox(locator: Locator): Promise<Box> {
  let was = "";
  await expect
    .poll(
      async () => {
        const now = JSON.stringify(await locator.boundingBox());
        const still = now === was;
        was = now;
        return still;
      },
      { intervals: [100] },
    )
    .toBe(true);
  return boxOf(locator);
}

test("offers Undo at the foot of the view, clear of the capture button, and puts the change back", async ({
  page,
}, testInfo) => {
  await openSpaceOfItsOwn(page);
  await addTask(page, "Light bulbs");

  await offerUndo(page, "Light bulbs is in Home");

  await expect(message(page, "Light bulbs is in Home")).toBeVisible();
  const undo = await restingBox(undoButton(page));
  const said = await boxOf(message(page, "Light bulbs is in Home"));
  const capture = await boxOf(page.getByRole("button", { name: "Capture a task" }));
  for (const part of [said, undo]) {
    expect(overlaps(part, capture)).toBe(false);
    if (testInfo.project.name === "phone") expect(part.y + part.height).toBeLessThan(capture.y);
  }
  await saveScreenshot(page, testInfo, "undo");

  await undoButton(page).click();

  expect(await undone(page)).toEqual(["Light bulbs is in Home"]);
  await expect(undoButton(page)).toBeHidden();
});

test("goes after a moment, and a new offer takes the place of the last", async ({ page }) => {
  await openSpaceOfItsOwn(page);

  await offerUndo(page, "Paint is in Garden");
  await expect(undoButton(page)).toBeVisible();
  await offerUndo(page, "Stamps is in Home");

  await expect(message(page, "Stamps is in Home")).toBeVisible();
  await expect(message(page, "Paint is in Garden")).toHaveCount(0);
  await expect(undoButton(page)).toHaveCount(1);
  await expect(undoButton(page)).toBeHidden({ timeout: 10_000 });
  expect(await undone(page)).toEqual([]);
});
