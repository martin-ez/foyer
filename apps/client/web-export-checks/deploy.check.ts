import { expect, test } from "@playwright/test";
import { openCard, upToDateAmongTheCards } from "../web-checks/moving";
import { saveScreenshot } from "../web-checks/screenshot";
import { signIn } from "../web-checks/sign-in";
import { pageTitle } from "../web-checks/tasks";
import { current, deploy, earlier } from "./versions";

test("reloads into the new version when it opens a view whose file a deploy replaced", async ({
  page,
}, testInfo) => {
  await deploy(earlier);
  await signIn(page);
  await expect(pageTitle(page)).toHaveText("Today");
  await upToDateAmongTheCards(page);

  await deploy(current);
  const reloaded = page.waitForEvent("load", { timeout: 15_000 });
  await openCard(page, "Inbox");
  await reloaded;

  await expect(page).toHaveURL(/\/inbox$/);
  await expect(pageTitle(page)).toHaveText(/^Inbox, page \d+$/);
  await upToDateAmongTheCards(page);
  await saveScreenshot(page, testInfo, "after-deploy");
});
