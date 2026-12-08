import { expect, test } from "@playwright/test";
import { upToDateAmongTheCards } from "../web-checks/moving";
import { saveScreenshot } from "../web-checks/screenshot";
import { signIn } from "../web-checks/sign-in";
import { viewTitle } from "../web-checks/tasks";
import { current, deploy } from "./versions";

test("the exported app opens, signs in on the Calendar on today and gets up to date", async ({
  page,
}, testInfo) => {
  await deploy(current);

  await page.goto("/");
  await expect(page.getByRole("button", { name: "Sign in with Google" })).toBeVisible();

  await signIn(page);
  await expect(page).toHaveURL(/\/calendar$/);
  await expect(viewTitle(page)).toHaveText("Today");
  await upToDateAmongTheCards(page);
  await saveScreenshot(page, testInfo, "first-page");
});
