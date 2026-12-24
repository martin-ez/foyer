import { expect, type Page, test } from "@playwright/test";
import { saveScreenshot } from "../screenshot";
import { member, signIn } from "../sign-in";
import { bundleBuildTimeout, titleOf, untilNothingMoves } from "./new-app";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 60_000);
});

test("an app connects once someone signs in and says yes, until they remove it", async ({
  page,
}, testInfo) => {
  await signIn(page, member);
  await expect(titleOf(page, "Today")).toBeVisible({ timeout: bundleBuildTimeout });
  const { key, code, address, addressWithCode } = await startLogin(page, "Sam’s laptop");
  await page.request.post("/foyer.session.v1.SessionService/SignOut", { data: {} });

  await page.goto(addressWithCode);
  await expect(page.getByText("Sign in to connect an app.")).toBeVisible({
    timeout: bundleBuildTimeout,
  });
  await page.route("**/auth/google?*", (route) => route.abort());
  const signingIn = page.waitForRequest("**/auth/google?*");
  await page.getByRole("button", { name: "Sign in with Google" }).click();
  const { searchParams } = new URL((await signingIn).url());
  await signIn(page, member, searchParams.get("return") ?? "");

  await expect(titleOf(page, "Connect this app?")).toBeVisible({ timeout: bundleBuildTimeout });
  await expect(page.getByText(code)).toBeVisible();
  await saveScreenshot(page, testInfo, "new-app-connect");
  expect(await statusWith(page, key)).toBe(401);
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await expect(titleOf(page, "Connected")).toBeVisible();
  expect(await statusWith(page, key)).toBe(200);

  await page.getByRole("button", { name: "Open Connected apps" }).click();
  await page.getByRole("link", { name: /Sam’s laptop.*Used just now/ }).click();
  await expect(titleOf(page, "Sam’s laptop")).toBeVisible();
  await page.getByRole("button", { name: "Remove" }).click();
  await expect(page.getByRole("link", { name: /Sam’s laptop.*Removed/ })).toBeVisible();
  await expect.poll(() => statusWith(page, key), { intervals: [100] }).toBe(401);
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "new-app-connected-apps");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => statusWith(page, key), { intervals: [100] }).toBe(200);

  await page.goto(address);
  await page.getByRole("textbox", { name: "Code" }).fill(code);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("alert")).toContainText("That code doesn’t work any more");
});

type Started = { key: string; code: string; address: string; addressWithCode: string };

async function startLogin(page: Page, name: string): Promise<Started> {
  const answer = await page.request.post("/foyer.api.v1.AuthService/StartLogin", {
    data: { name },
  });
  return answer.json();
}

async function statusWith(page: Page, key: string): Promise<number> {
  const headers = { Authorization: `Bearer ${key}` };
  const answer = await page.request.post("/foyer.api.v1.AuthService/GetStatus", {
    headers,
    data: {},
  });
  return answer.status();
}
