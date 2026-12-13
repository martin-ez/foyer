import { expect, test } from "@playwright/test";
import { oneViewport } from "../web-checks/browser";
import { current, deploy } from "./versions";

test("the exported app can be installed, to open from its icon without the browser's bars", {
  tag: oneViewport,
}, async ({ page }) => {
  await deploy(current);
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Sign in with Google" })).toBeVisible();

  const browser = await page.context().newCDPSession(page);
  const { installabilityErrors } = await browser.send("Page.getInstallabilityErrors");
  expect(installabilityErrors).toEqual([]);
  const { data } = await browser.send("Page.getAppManifest");
  expect(JSON.parse(data ?? "{}")).toMatchObject({ name: "Foyer", display: "standalone" });
});
