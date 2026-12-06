import { expect, type Page, type TestInfo, test } from "@playwright/test";
import { memberOfItsOwn } from "./google-calendar";
import {
  allCardsHeading,
  card,
  cardNames,
  cardsCameIn,
  openCard,
  showAllCards,
  titleHandle,
} from "./moving";
import { saveScreenshot } from "./screenshot";
import { allCardsMembers, signIn } from "./sign-in";
import { saved, upToDate } from "./sync-status";
import { boxOf, bundleBuildTimeout, createSpaceOfItsOwn, drag, pageTitle } from "./tasks";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 120_000);
});

async function signInAndMakeTwoSpacesLastInTheRow(
  page: Page,
  testInfo: TestInfo,
): Promise<[string, string]> {
  await signIn(page, memberOfItsOwn(allCardsMembers, testInfo));
  await upToDate(page);
  return [await createSpaceOfItsOwn(page), await createSpaceOfItsOwn(page)];
}

async function expectCentredAndChosen(page: Page, name: string) {
  await expect(cardNames(page).getByRole("tab", { name, selected: true })).toBeVisible();
  const middle = (page.viewportSize()?.width ?? 0) / 2;
  await expect(async () => {
    const box = await boxOf(card(page, name));
    expect(Math.abs(box.x + box.width / 2 - middle)).toBeLessThan(2);
  }).toPass();
}

test("lays every card in the row's order, from the card of the view it came from", async ({
  page,
}, testInfo) => {
  const [first, second] = await signInAndMakeTwoSpacesLastInTheRow(page, testInfo);
  await openCard(page, second);

  await showAllCards(page);

  const row = ["Today", "Calendar", "Inbox", first, second];
  const middles = [];
  for (const name of row) {
    const box = await boxOf(card(page, name));
    middles.push(box.x + box.width / 2);
  }
  expect(middles).toEqual([...middles].sort((a, b) => a - b));

  if (testInfo.project.name === "phone") {
    const tabs = await cardNames(page).getByRole("tab").allTextContents();
    expect(tabs.slice(0, 3)).toEqual(["Today", "Calendar", "Inbox"]);
    expect(tabs.indexOf(first)).toBeLessThan(tabs.indexOf(second));
    await expectCentredAndChosen(page, second);
  } else {
    await expect(cardNames(page)).toHaveCount(0);
    const lifted = await boxOf(card(page, second));
    expect(lifted.x).toBeGreaterThanOrEqual(0);
    expect(lifted.x + lifted.width).toBeLessThanOrEqual(page.viewportSize()?.width ?? 0);
    for (const name of ["Inbox", first]) {
      expect(lifted.y).toBeLessThan((await boxOf(card(page, name))).y);
    }
  }
  await saveScreenshot(page, testInfo, "all-cards");

  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(allCardsHeading(page)).toBeHidden();
  await expect(pageTitle(page)).toHaveText(new RegExp(`^${second}, page \\d+$`));
});

test("shrinks a view into its card as its title is pulled down, and springs back when let go early", async ({
  page,
}, testInfo) => {
  await signIn(page, memberOfItsOwn(allCardsMembers, testInfo));
  await upToDate(page);
  await openCard(page, "Calendar");
  const title = await boxOf(titleHandle(page));
  const start = { x: title.x + 10, y: title.y + title.height / 2 };

  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  for (let step = 1; step <= 6; step++) await page.mouse.move(start.x, start.y + step * 10);
  await expect(allCardsHeading(page)).toBeAttached();
  const pulledALittle = await boxOf(titleHandle(page));
  expect(pulledALittle.y).toBeGreaterThan(title.y);
  expect(pulledALittle.width).toBeLessThan(title.width);
  await page.mouse.up();
  await expect(allCardsHeading(page)).toBeHidden();
  await expect(async () => {
    const back = await boxOf(titleHandle(page));
    expect(Math.abs(back.y - title.y)).toBeLessThan(1);
    expect(Math.abs(back.width - title.width)).toBeLessThan(1);
  }).toPass();

  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  for (let step = 1; step <= 36; step++) await page.mouse.move(start.x, start.y + step * 10);
  await saveScreenshot(page, testInfo, "all-cards-pulling");
  expect((await boxOf(titleHandle(page))).width).toBeLessThan(pulledALittle.width);
  await page.mouse.up();
  await expect(page.getByRole("button", { name: "Close", exact: true })).toBeVisible();
  await expect(titleHandle(page)).toBeHidden();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(allCardsHeading(page)).toBeHidden();
  await expect(page).toHaveURL(/\/calendar$/);
});

test("opens a card when it's tapped, bringing it to the front first on a phone", async ({
  page,
}, testInfo) => {
  await signIn(page, memberOfItsOwn(allCardsMembers, testInfo));
  await upToDate(page);
  await openCard(page, "Inbox");
  await showAllCards(page);

  const calendar = card(page, "Calendar");
  if (testInfo.project.name === "phone") {
    await calendar.click({ position: { x: (await boxOf(calendar)).width - 8, y: 40 } });
    await expectCentredAndChosen(page, "Calendar");
    await expect(allCardsHeading(page)).toBeAttached();
  }
  await calendar.click();

  await expect(allCardsHeading(page)).toBeHidden();
  await expect(page).toHaveURL(/\/calendar$/);
});

test("opens a card when two fingers spread on it", async ({ page }, testInfo) => {
  await signIn(page, memberOfItsOwn(allCardsMembers, testInfo));
  await upToDate(page);
  await titleHandle(page).tap();
  await cardsCameIn(page);
  if (testInfo.project.name === "phone") {
    await cardNames(page).getByRole("tab", { name: "Calendar" }).tap();
    await expectCentredAndChosen(page, "Calendar");
  }

  await spreadTwoFingers(page, await boxOf(card(page, "Calendar")));

  await expect(allCardsHeading(page)).toBeHidden();
  await expect(page).toHaveURL(/\/calendar$/);
});

async function spreadTwoFingers(
  page: Page,
  box: { x: number; y: number; width: number; height: number },
) {
  const touch = await page.context().newCDPSession(page);
  const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const fingers = (apart: number) => [
    { x: middle.x - apart, y: middle.y, id: 1 },
    { x: middle.x + apart, y: middle.y, id: 2 },
  ];
  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: fingers(10) });
  for (let apart = 20; apart <= 60; apart += 10) {
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: fingers(apart),
    });
  }
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

test("keeps each view as it was left while another is in front", async ({ page }, testInfo) => {
  const [first, second] = await signInAndMakeTwoSpacesLastInTheRow(page, testInfo);
  await openCard(page, first);
  await page.getByRole("button", { name: "Notebook", exact: true }).click();
  await expect(pageTitle(page)).toHaveText(`${first} notebook`);

  await openCard(page, second);
  await expect(pageTitle(page)).toHaveText(new RegExp(`^${second}, page \\d+$`));
  await openCard(page, "Today");
  await openCard(page, first);
  await expect(pageTitle(page)).toHaveText(`${first} notebook`);
});

test("swipes along the cards on a phone, and jumps to one by its name", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "phone", "Only a phone swipes through the cards.");
  const [first, second] = await signInAndMakeTwoSpacesLastInTheRow(page, testInfo);
  await openCard(page, second);
  await showAllCards(page);
  await expectCentredAndChosen(page, second);

  await drag(page, card(page, second), { x: 150, y: 0 });
  await expectCentredAndChosen(page, first);

  await drag(page, card(page, first), { x: -150, y: 0 });
  await expectCentredAndChosen(page, second);

  await drag(page, card(page, second), { x: -150, y: 0 });
  await expectCentredAndChosen(page, second);

  await cardNames(page).getByRole("tab", { name: "Calendar" }).click();
  await expectCentredAndChosen(page, "Calendar");
  await saveScreenshot(page, testInfo, "all-cards-calendar");
});

test("makes a space from the cards, and its card comes forward", async ({ page }, testInfo) => {
  await signIn(page, memberOfItsOwn(allCardsMembers, testInfo));
  await upToDate(page);
  await showAllCards(page);

  await page.getByRole("button", { name: "New space" }).click();
  const field = page.getByLabel("New space's name");
  await expect(field).toBeFocused();
  await expect(page.getByRole("button", { name: "Create shared" })).toBeDisabled();
  const name = `Space ${Date.now()}`;
  await field.fill(name);
  await saveScreenshot(page, testInfo, "all-cards-new-space");
  await page.getByRole("button", { name: "Create personal" }).click();
  await expect(page.getByRole("dialog", { name: "New space" })).toBeHidden();
  await saved(page);

  if (testInfo.project.name === "phone") await expectCentredAndChosen(page, name);
  await expect(card(page, name)).toBeInViewport();
  await card(page, name).click();
  await expect(pageTitle(page)).toHaveText(new RegExp(`^${name}, page \\d+$`));
});

test("cancels a new space without making it", async ({ page }, testInfo) => {
  await signIn(page, memberOfItsOwn(allCardsMembers, testInfo));
  await upToDate(page);
  await showAllCards(page);
  const name = `Space ${Date.now()}`;

  await page.getByRole("button", { name: "New space" }).click();
  await page.getByLabel("New space's name").fill(name);
  await page.getByRole("button", { name: "Cancel" }).click();

  await expect(page.getByRole("dialog", { name: "New space" })).toBeHidden();
  await expect(allCardsHeading(page)).toBeAttached();
  await expect(card(page, name)).toHaveCount(0);
});

test("lists archived spaces, to open them read-only and to restore them", async ({
  page,
}, testInfo) => {
  const [space] = await signInAndMakeTwoSpacesLastInTheRow(page, testInfo);
  await openCard(page, space);
  await page.getByRole("button", { name: "This space: rename or archive" }).click();
  await page.getByRole("menuitem", { name: "Archive" }).click();
  await expect(page.getByText("Archived · restore it to change it")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "New task", exact: true })).toBeHidden();
  await expect(page.getByRole("button", { name: "Spaces", exact: true })).toBeHidden();
  await saved(page);

  await showAllCards(page);
  await expect(card(page, space)).toHaveCount(0);
  const archived =
    testInfo.project.name === "phone"
      ? cardNames(page).getByRole("tab", { name: "Archived" })
      : page.getByRole("button", { name: "Archived", exact: true });
  await archived.click();
  const list = page.getByRole("list", { name: "Archived spaces" });
  await expect(list.getByText(space)).toBeVisible();
  await saveScreenshot(page, testInfo, "all-cards-archived");
  const hide =
    testInfo.project.name === "phone"
      ? archived
      : page.getByRole("button", { name: "Hide archived", exact: true });
  await hide.click();
  await expect(list).toBeHidden();
  await archived.click();

  await page.getByRole("button", { name: `Open ${space}` }).click();
  await expect(allCardsHeading(page)).toBeHidden();
  await expect(pageTitle(page)).toHaveText(new RegExp(`^${space}, page \\d+$`));
  await expect(page.getByText("Archived · restore it to change it")).toBeVisible();

  await showAllCards(page);
  await archived.click();
  await page.getByRole("button", { name: `Restore ${space}` }).click();
  await saved(page);
  await expect(card(page, space)).toBeAttached();
});

test("shows the member's chip and how the device stands, and opens their account's menu", async ({
  page,
}, testInfo) => {
  await signIn(page, memberOfItsOwn(allCardsMembers, testInfo));
  await upToDate(page);
  await showAllCards(page);

  await expect(page.getByText("Up to date", { exact: true })).toBeVisible();
  const account = page.getByRole("button", { name: "Account" });
  await account.click();
  const menu = page.getByRole("dialog", { name: "Account" });
  await expect(menu.getByText(/^Signed in as /)).toBeVisible();
  await expect(menu.getByRole("button", { name: "Sign out" })).toBeVisible();
  await expect(menu.getByRole("button", { name: "Shortcuts" })).toBeVisible();
  await saveScreenshot(page, testInfo, "all-cards-account");
  await account.click();
  await expect(menu).toBeHidden();
});
