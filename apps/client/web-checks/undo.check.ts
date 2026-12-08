import { expect, type Locator, type Page, test } from "@playwright/test";
import { oneViewport } from "./browser";
import { saveScreenshot } from "./screenshot";
import { addTask, bundleBuildTimeout, openSpaceOfItsOwn } from "./tasks";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 60_000);
});

/** Longer than the message stays on its own. */
const pastTheMoment = 7_000;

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

/** Waits until `locator` has stopped moving, as once the message has risen into its place. */
async function settled(locator: Locator) {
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
}

test("offers Undo at the foot of the view, leaving the capture button to press, and puts the change back", async ({
  page,
}, testInfo) => {
  await openSpaceOfItsOwn(page);
  await addTask(page, "Light bulbs");

  await offerUndo(page, "Light bulbs is in Home");

  await expect(message(page, "Light bulbs is in Home")).toBeVisible();
  await settled(undoButton(page));
  await page.getByRole("button", { name: "Capture a task" }).click({ trial: true });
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

test("stays while Undo has the focus, and goes after a moment once it hasn't", {
  tag: oneViewport,
}, async ({ page }) => {
  await openSpaceOfItsOwn(page);
  await offerUndo(page, "Rake is in Garden");

  await undoButton(page).focus();
  await page.waitForTimeout(pastTheMoment);

  await expect(message(page, "Rake is in Garden")).toBeVisible();
  await undoButton(page).blur();
  await expect(undoButton(page)).toBeHidden({ timeout: 10_000 });
});

test("stays while a pointer is over Undo, and goes after a moment once it isn't", {
  tag: oneViewport,
}, async ({ page }) => {
  await openSpaceOfItsOwn(page);
  await offerUndo(page, "Seeds is in Garden");

  await undoButton(page).hover();
  await page.waitForTimeout(pastTheMoment);

  await expect(message(page, "Seeds is in Garden")).toBeVisible();
  await page.mouse.move(0, 0);
  await expect(undoButton(page)).toBeHidden({ timeout: 10_000 });
});
