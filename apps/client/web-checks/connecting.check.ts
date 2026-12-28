import { expect, type Page, test } from "@playwright/test";
import { bundleBuildTimeout, setInSight, titleOf, untilNothingMoves } from "./app";
import { callWith, connectProgram, startLogin } from "./programs";
import { saveScreenshot } from "./screenshot";
import { member, signIn } from "./sign-in";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 60_000);
});

test("an app connects once someone signs in and says yes, with what it did, until they remove it", async ({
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
  await saveScreenshot(page, testInfo, "connect");
  expect(await statusWith(page, key)).toBe(401);
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await expect(titleOf(page, "Connected")).toBeVisible();
  expect(await statusWith(page, key)).toBe(200);
  await callWith(page, key, "ItemService/Add", { title: "Buy candles" });

  await page.getByRole("button", { name: "Open Connected apps" }).click();
  const connectorAddress = new URL("/mcp", page.url()).href;
  await expect(page.getByText(connectorAddress, { exact: true })).toBeVisible();
  await page.getByRole("link", { name: /Sam’s laptop.*Used just now/ }).click();
  await expect(titleOf(page, "Sam’s laptop")).toBeVisible();
  await page.getByRole("button", { name: "Undo: Added “Buy candles” to Inbox" }).click();
  await expect(page.getByText("Undone")).toBeVisible();
  await page.getByRole("button", { name: "Remove" }).click();
  await expect(page.getByRole("link", { name: /Sam’s laptop.*Removed/ })).toBeVisible();
  await expect.poll(() => statusWith(page, key), { intervals: [100] }).toBe(401);
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "connected-apps");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => statusWith(page, key), { intervals: [100] }).toBe(200);

  await page.goto(address);
  await page.getByRole("textbox", { name: "Code" }).fill(code);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("alert")).toContainText("That code doesn’t work any more");
});

test("an app that signs in by itself gets its answer once someone signs in and says yes or no", async ({
  page,
}) => {
  const query = "response_type=code&client_id=https%3A%2F%2Fclaude.ai%2Fclaude&state=a%2Bb";
  const callback = "https://claude.ai/callback";
  const service = "**/foyer.documents.v1.ConnectionService";
  await page.route(`${service}/LookUpApp`, async (route) => {
    expect(route.request().postDataJSON()).toEqual({ asked: query });
    const from = { publisher: "claude.ai", goesTo: "claude.ai" };
    await route.fulfill({ json: { name: "Claude", ...from, declineAddress: `${callback}?no` } });
  });
  await page.route(`${service}/ApproveApp`, async (route) => {
    expect(route.request().postDataJSON()).toMatchObject({ asked: query });
    await route.fulfill({ json: { address: `${callback}?yes` } });
  });
  await page.route(`${callback}?*`, (route) => route.fulfill({ body: "Back in Claude" }));

  await page.goto(`/connect?${query}`);
  await page.route("**/auth/google?*", (route) => route.abort());
  const signingIn = page.waitForRequest("**/auth/google?*");
  await page
    .getByRole("button", { name: "Sign in with Google" })
    .click({ timeout: bundleBuildTimeout });
  const { searchParams } = new URL((await signingIn).url());
  await signIn(page, member, searchParams.get("return") ?? "");

  await expect(titleOf(page, "Connect this app?")).toBeVisible({ timeout: bundleBuildTimeout });
  await expect(page.getByText("“Claude”, from claude.ai, is asking")).toBeVisible();
  await expect(page.getByText("claude.ai", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await page.waitForURL(`${callback}?yes`);

  await page.goto(`/connect?${query}`);
  await page.getByRole("button", { name: "Don’t connect" }).click();
  await page.waitForURL(`${callback}?no`);
});

test("an AI app that Foyer turns away uses it with a key made in Connected apps, which then says so", async ({
  page,
}, testInfo) => {
  const query = new URLSearchParams({
    response_type: "code",
    client_id: "https://assistant.example/client",
    redirect_uri: "https://assistant.example/callback",
    code_challenge: "a".repeat(43),
    code_challenge_method: "S256",
  });
  await signIn(page, member, `/connect?${query}`);
  await expect(titleOf(page, "Not connected")).toBeVisible({ timeout: bundleBuildTimeout });
  await expect(page.getByText("Another AI app can use a key instead")).toBeVisible();

  await page.goto("/connected-apps");
  const address = await page.getByRole("group", { name: "Address for AI apps" }).textContent();
  await page.getByRole("button", { name: "Make a key" }).click();
  await untilNothingMoves(page);
  await page.getByRole("textbox", { name: "Name" }).fill("Kitchen assistant");
  await page.getByRole("button", { name: "Make the key" }).click();
  const key = await page.getByRole("group", { name: "Key", exact: true }).textContent();

  const answer = await page.request.post(address ?? "", {
    headers: {
      Authorization: `Bearer ${key}`,
      Accept: "application/json, text/event-stream",
    },
    data: { jsonrpc: "2.0", id: 1, method: "tools/list" },
  });
  expect(await answer.text()).toContain('"name":"look"');
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("link", { name: /Kitchen assistant.*Used just now/ })).toBeVisible();
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "key-used");

  await setInSight(page, false);
  const programKey = await connectProgram(page);
  await setInSight(page, true);
  await page.getByRole("link", { name: /^A program/ }).click();
  await expect(page.getByText("Not used yet.")).toBeVisible();
  await expect(page.getByText("It hasn’t changed anything.")).toBeVisible();

  await setInSight(page, false);
  await callWith(page, programKey, "ItemService/Add", { title: "Buy candles" });
  await setInSight(page, true);
  await expect(page.getByText("Last used just now.")).toBeVisible();
  await expect(page.getByText("Added “Buy candles” to Inbox")).toBeVisible();
});

async function statusWith(page: Page, key: string): Promise<number> {
  return (await callWith(page, key, "AuthService/GetStatus", {})).status();
}
