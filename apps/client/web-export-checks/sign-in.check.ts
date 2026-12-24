import { expect, test } from "@playwright/test";
import { titleOf } from "../web-checks/documents/new-app";
import { saveScreenshot } from "../web-checks/screenshot";
import { signIn } from "../web-checks/sign-in";
import { current, deploy } from "./versions";

test("the exported app opens, and on Today once someone signs in", async ({ page }, testInfo) => {
  await deploy(current);

  await page.goto("/");
  await expect(page.getByRole("button", { name: "Sign in with Google" })).toBeVisible();

  await signIn(page);
  await expect(titleOf(page, "Today")).toBeVisible();
  await expect(page).toHaveURL("/today");
  await saveScreenshot(page, testInfo, "first-page");
});
