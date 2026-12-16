import { expect, test } from "@playwright/test";
import { openCard, upToDateAmongTheCards } from "../web-checks/moving";
import { saveScreenshot } from "../web-checks/screenshot";
import { signIn } from "../web-checks/sign-in";
import { viewTitle } from "../web-checks/tasks";
import { current, deploy, earlier } from "./versions";

test.use({ serviceWorkers: "block" });

test("without kept files, reloads into the new version when it opens a view whose file a deploy replaced", async ({
  page,
}, testInfo) => {
  await deploy(earlier);
  await signIn(page);
  await expect(viewTitle(page)).toHaveText("Today");
  await upToDateAmongTheCards(page);

  await deploy(current);
  const reloaded = page.waitForEvent("load", { timeout: 15_000 });
  await openCard(page, "Inbox");
  await reloaded;

  await expect(page).toHaveURL(/\/inbox$/);
  await expect(viewTitle(page)).toHaveText("Inbox");
  await upToDateAmongTheCards(page);
  await saveScreenshot(page, testInfo, "after-deploy");
});
