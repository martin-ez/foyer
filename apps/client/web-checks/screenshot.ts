import path from "node:path";
import { expect, type Locator, type Page, type TestInfo } from "@playwright/test";

/** Saves what `page` shows as `web-checks/screenshots/<name>-<viewport>.png`, where the viewport
 *  is the Playwright project's name, such as `ipad` or `phone`, once its sheets have stopped. */
export async function saveScreenshot(page: Page, testInfo: TestInfo, name: string) {
  await stoppedMoving(page.getByRole("dialog"));
  const file = `${name}-${testInfo.project.name}.png`;
  await page.screenshot({ path: path.join(testInfo.project.testDir, "screenshots", file) });
}

async function stoppedMoving(dialogs: Locator) {
  let was = "";
  await expect
    .poll(
      async () => {
        const boxes = await Promise.all((await dialogs.all()).map((each) => each.boundingBox()));
        const now = JSON.stringify(boxes);
        const still = now === was;
        was = now;
        return still;
      },
      { intervals: [100] },
    )
    .toBe(true);
}
