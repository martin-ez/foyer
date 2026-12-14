import { expect, type Locator, type Page, test } from "@playwright/test";
import { oneViewport } from "./browser";
import { restingBoxOf, show } from "./calendar-pages";
import {
  allCardsHeading,
  backToTheCards,
  card,
  cardNames,
  cardsCameIn,
  fingerOn,
  middleOf,
  onPhone,
  openCard,
  showAllCards,
  stopTheClock,
  tapOnStoppedClock,
  titleHandle,
} from "./moving";
import { notebookOnItsOwn, openNotebookOf } from "./notes";
import { saveScreenshot } from "./screenshot";
import { member, signIn } from "./sign-in";
import { saved, upToDate } from "./sync-status";
import { boxOf, bundleBuildTimeout, createSpaceOfItsOwn, spaceMenu, viewTitle } from "./tasks";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 120_000);
});

async function signInAndMakeTwoSpacesLastInTheRow(page: Page): Promise<[string, string]> {
  await signIn(page);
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
  const [first, second] = await signInAndMakeTwoSpacesLastInTheRow(page);
  await openCard(page, second);

  await showAllCards(page);

  const row = ["Calendar", "Inbox", first, second];
  const middles = [];
  for (const name of row) {
    const box = await boxOf(card(page, name));
    middles.push(box.x + box.width / 2);
  }
  expect(middles).toEqual([...middles].sort((a, b) => a - b));

  if (testInfo.project.name === "phone") {
    const tabs = await cardNames(page).getByRole("tab").allTextContents();
    expect(tabs.slice(0, 2)).toEqual(["Calendar", "Inbox"]);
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
  await expect(viewTitle(page)).toHaveText(second);
});

test("slides a view's list down as its title is pulled, and springs it back when let go early", async ({
  page,
}, testInfo) => {
  await signIn(page);
  await upToDate(page);
  await openCard(page, "Calendar");
  const title = await boxOf(titleHandle(page));
  const start = { x: title.x + 10, y: title.y + title.height / 2 };

  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  for (let step = 1; step <= 3; step++) await page.mouse.move(start.x, start.y + step * 10);
  await expect(allCardsHeading(page)).toBeAttached();
  const pulledALittle = await boxOf(titleHandle(page));
  expect(pulledALittle.y).toBeGreaterThan(title.y + 10);
  expect(pulledALittle.width).toBeCloseTo(title.width, 0);
  await page.waitForTimeout(120);
  await page.mouse.up();
  await expect(allCardsHeading(page)).toBeHidden();
  await expect(async () => {
    const back = await boxOf(titleHandle(page));
    expect(Math.abs(back.y - title.y)).toBeLessThan(1);
  }).toPass();

  const lettingGo =
    testInfo.project.name === "phone" ? (page.viewportSize()?.height ?? 0) / 4 : 100;
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  for (let step = 1; step <= 12; step++) {
    await page.mouse.move(start.x, start.y + (step * (lettingGo - 20)) / 12);
  }
  await saveScreenshot(page, testInfo, "all-cards-pulling");
  expect((await boxOf(titleHandle(page))).y).toBeGreaterThan(pulledALittle.y);
  for (let step = 1; step <= 4; step++) {
    await page.mouse.move(start.x, start.y + lettingGo - 20 + step * 15);
  }
  await cardsCameIn(page);
  await page.mouse.up();
  await expect(page.getByRole("button", { name: "Close", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(allCardsHeading(page)).toBeHidden();
  await expect(page).toHaveURL(/\/calendar$/);
});

test("stops a view under a finger that touches it on its way out to the cards, to pull it back", async ({
  page,
}) => {
  await page.clock.install();
  await signIn(page);
  await upToDate(page);
  await openCard(page, "Calendar");
  const title = await boxOf(titleHandle(page));
  const { width = 0, height = 0 } = page.viewportSize() ?? {};
  const at = { x: width / 2, y: height / 2 };
  const finger = await fingerOn(page);

  await stopTheClock(page);
  await tapOnStoppedClock(page, finger, middleOf(await boxOf(backToTheCards(page))));
  await page.clock.runFor(80);
  await finger.down(at);
  const caught = await boxOf(titleHandle(page));
  expect(caught.y).toBeGreaterThan(title.y);
  await page.clock.runFor(500);
  expect(await boxOf(titleHandle(page))).toEqual(caught);

  await page.clock.resume();
  await finger.move({ x: at.x, y: at.y - 200 });
  await page.waitForTimeout(200);
  await finger.up();
  await expect(async () => {
    const back = await boxOf(titleHandle(page));
    expect(Math.abs(back.y - title.y)).toBeLessThan(1);
  }).toPass();
  await expect(allCardsHeading(page)).toBeHidden();
});

async function pullTitlePastLettingGo(page: Page, finger: Awaited<ReturnType<typeof fingerOn>>) {
  const title = await boxOf(titleHandle(page));
  const start = { x: title.x + 10, y: title.y + title.height / 2 };
  const down = onPhone(page) ? (page.viewportSize()?.height ?? 0) / 4 + 40 : 140;
  await finger.down(start);
  for (let step = 1; step <= 10; step++) {
    await finger.move({ x: start.x, y: start.y + (step * down) / 10 });
  }
  await expect(allCardsHeading(page)).toBeAttached();
  return { x: start.x, y: start.y + down };
}

async function slideFinger(
  finger: Awaited<ReturnType<typeof fingerOn>>,
  from: { x: number; y: number },
  to: { x: number; y: number },
) {
  for (let step = 1; step <= 12; step++) {
    await finger.move({
      x: from.x + ((to.x - from.x) * step) / 12,
      y: from.y + ((to.y - from.y) * step) / 12,
    });
  }
}

test("opens another place in one motion: its title pulled down, slid to a card and let go", async ({
  page,
}, testInfo) => {
  const [first, second] = await signInAndMakeTwoSpacesLastInTheRow(page);
  await openCard(page, second);
  const finger = await fingerOn(page);

  const held = await pullTitlePastLettingGo(page, finger);
  const to = onPhone(page)
    ? { x: held.x + 280, y: held.y }
    : { x: (await restingBoxOf(page, card(page, "Inbox"))).x + 40, y: held.y };
  await slideFinger(finger, held, to);
  if (onPhone(page)) {
    await expect(cardNames(page).getByRole("tab", { name: first, selected: true })).toBeVisible();
  }
  await saveScreenshot(page, testInfo, "all-cards-one-motion");
  await finger.up();

  await expect(allCardsHeading(page)).toBeHidden();
  await expect(viewTitle(page)).toHaveText(onPhone(page) ? first : "Inbox");
});

test("leaves the cards laid out when a title pulled out to them is let go without sliding", async ({
  page,
}) => {
  const [, second] = await signInAndMakeTwoSpacesLastInTheRow(page);
  await openCard(page, second);
  const finger = await fingerOn(page);

  await pullTitlePastLettingGo(page, finger);
  await finger.up();

  await cardsCameIn(page);
  await expect(card(page, second)).toBeVisible();
});

test("keeps the view as it was when a title pulled out to the cards slides back up before letting go", async ({
  page,
}) => {
  const [, second] = await signInAndMakeTwoSpacesLastInTheRow(page);
  await openCard(page, second);
  const finger = await fingerOn(page);

  const held = await pullTitlePastLettingGo(page, finger);
  const aside = { x: held.x + (onPhone(page) ? 280 : 300), y: held.y };
  await slideFinger(finger, held, aside);
  await slideFinger(finger, aside, { x: aside.x, y: held.y - 120 });
  await finger.up();

  await expect(allCardsHeading(page)).toBeHidden();
  await expect(viewTitle(page)).toHaveText(second);
});

test("carries the row of cards on while a finger holding it rests near the screen's edge", async ({
  page,
}) => {
  await signIn(page);
  await upToDate(page);
  const last = [
    await createSpaceOfItsOwn(page),
    await createSpaceOfItsOwn(page),
    await createSpaceOfItsOwn(page),
  ][2];
  await openCard(page, last ?? "");
  const finger = await fingerOn(page);

  const held = await pullTitlePastLettingGo(page, finger);
  const edge = { x: onPhone(page) ? (page.viewportSize()?.width ?? 0) - 4 : 4, y: held.y };
  await slideFinger(finger, held, edge);
  if (onPhone(page)) {
    await expect(
      cardNames(page).getByRole("tab", { name: "Calendar", selected: true }),
    ).toBeVisible();
  } else {
    await expect(async () => {
      expect((await boxOf(card(page, "Calendar"))).x).toBeGreaterThan(0);
    }).toPass({ timeout: 5000 });
  }
  await finger.up();

  await expect(allCardsHeading(page)).toBeHidden();
  await expect(viewTitle(page)).toHaveText("Today");
});

test("leaves a view's title where it is when a pen pulls it down", {
  tag: oneViewport,
}, async ({ page }) => {
  await signIn(page);
  await upToDate(page);
  const title = await boxOf(titleHandle(page));
  const pen = await page.context().newCDPSession(page);
  const x = title.x + 10;
  const y = title.y + title.height / 2;
  const send = (type: "mousePressed" | "mouseMoved" | "mouseReleased", down: number) =>
    pen.send("Input.dispatchMouseEvent", {
      type,
      x,
      y: y + down,
      button: "left",
      buttons: type === "mouseReleased" ? 0 : 1,
      clickCount: 1,
      pointerType: "pen",
    });

  await send("mousePressed", 0);
  for (let step = 1; step <= 3; step++) await send("mouseMoved", step * 10);
  expect((await boxOf(titleHandle(page))).y).toBeCloseTo(title.y, 0);
  for (let step = 4; step <= 15; step++) await send("mouseMoved", step * 10);
  await send("mouseReleased", 150);

  await expect(allCardsHeading(page)).not.toBeAttached();
  expect((await boxOf(titleHandle(page))).y).toBeCloseTo(title.y, 0);
});

test("opens the places in the row's order with ⌘ and their number", {
  tag: oneViewport,
}, async ({ page }) => {
  const [, second] = await signInAndMakeTwoSpacesLastInTheRow(page);
  await openCard(page, second);

  await page.keyboard.press("Meta+2");
  await expect(viewTitle(page)).toHaveText("Inbox");
  await page.keyboard.press("Meta+1");
  await expect(viewTitle(page)).toHaveText("Today");
  await expect(allCardsHeading(page)).toBeHidden();
  await page.keyboard.press("Control+2");
  await expect(viewTitle(page)).toHaveText("Inbox");

  await showAllCards(page);
  await page.keyboard.press("Meta+2");
  await expect(allCardsHeading(page)).toBeHidden();
  await expect(viewTitle(page)).toHaveText("Inbox");
});

test("goes out to all the cards from the back button before a view's title, not from a tap on the title", async ({
  page,
}) => {
  await signIn(page);
  await upToDate(page);
  await openCard(page, "Inbox");

  await titleHandle(page).click();
  await page.waitForTimeout(400);
  await expect(allCardsHeading(page)).toBeHidden();
  await expect(viewTitle(page)).toHaveText("Inbox");

  await backToTheCards(page).click();
  await cardsCameIn(page);

  await card(page, "Inbox").click();
  await expect(allCardsHeading(page)).toBeHidden();
  await expect(viewTitle(page)).toHaveText("Inbox");
});

test("opens a card when it's tapped, bringing it to the front first on a phone", async ({
  page,
}, testInfo) => {
  await signIn(page);
  await upToDate(page);
  await openCard(page, "Inbox");
  await showAllCards(page);

  const calendar = card(page, "Calendar");
  if (testInfo.project.name === "phone") {
    await calendar.click({
      position: { x: (await boxOf(calendar)).width - 8, y: 40 },
    });
    await expectCentredAndChosen(page, "Calendar");
    await expect(allCardsHeading(page)).toBeAttached();
  }
  await calendar.click();

  await expect(allCardsHeading(page)).toBeHidden();
  await expect(page).toHaveURL(/\/calendar$/);
});

test("opens the card a view was gathered into when it's tapped where the view takes taps, such as on a week's day", async ({
  page,
}) => {
  await signIn(page);
  await upToDate(page);
  await openCard(page, "Calendar");
  await show(page, "Week");
  await showAllCards(page);

  const calendar = await restingBoxOf(page, card(page, "Calendar"));
  const days = page.getByRole("button", {
    name: /^Open /,
    includeHidden: true,
  });
  const day = await centreOfOneInside(days, calendar);
  await page.mouse.click(day.x, day.y);

  await expect(allCardsHeading(page)).toBeHidden();
  await expect(page).toHaveURL(/\/calendar\?span=week$/);
});

async function centreOfOneInside(locator: Locator, box: Box): Promise<{ x: number; y: number }> {
  for (const one of await locator.all()) {
    const { x, y, width, height } = await boxOf(one);
    const centre = { x: x + width / 2, y: y + height / 2 };
    const inside = (at: number, start: number, length: number) => at > start && at < start + length;
    if (inside(centre.x, box.x, box.width) && inside(centre.y, box.y, box.height)) return centre;
  }
  throw new Error("None of them lies inside the box.");
}

type Box = { x: number; y: number; width: number; height: number };

test("moves the keyboard from the view gathered into its card on to the cards", async ({
  page,
}) => {
  await signIn(page);
  await upToDate(page);
  await openCard(page, "Calendar");
  const nextDay = page.getByRole("button", {
    name: "Next day",
    includeHidden: true,
  });
  await expect(nextDay).toBeVisible();
  await backToTheCards(page).focus();
  await page.keyboard.press("Enter");
  await cardsCameIn(page);

  const close = page.getByRole("button", { name: "Close", exact: true });
  for (let tabs = 0; tabs < 12; tabs += 1) {
    await page.keyboard.press("Tab");
    await expect(nextDay).not.toBeFocused();
    if (await close.evaluate((button) => button === document.activeElement)) return;
  }
  throw new Error("Tab never reached Close among the cards.");
});

test("opens a card when two fingers spread on it", async ({ page }, testInfo) => {
  await signIn(page);
  await upToDate(page);
  await backToTheCards(page).tap();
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
  await touch.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: fingers(10),
  });
  for (let apart = 20; apart <= 60; apart += 10) {
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: fingers(apart),
    });
  }
  await touch.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
}

test("keeps each view as it was left while another is in front", async ({ page }) => {
  const [first, second] = await signInAndMakeTwoSpacesLastInTheRow(page);
  await openNotebookOf(page, first);

  await openCard(page, second);
  await expect(viewTitle(page)).toHaveText(second);
  await openCard(page, "Calendar");
  await openCard(page, first);
  await expect(viewTitle(page)).toHaveText(first);
  await expect(notebookOnItsOwn(page)).toBeVisible();
});

test("swipes along the cards on a phone, and jumps to one by its name", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "phone", "Only a phone swipes through the cards.");
  const [first, second] = await signInAndMakeTwoSpacesLastInTheRow(page);
  await openCard(page, second);
  await showAllCards(page);
  await expectCentredAndChosen(page, second);

  await swipeThenRest(page, card(page, second), 150);
  await expectCentredAndChosen(page, first);

  await swipeThenRest(page, card(page, first), -150);
  await expectCentredAndChosen(page, second);

  await swipeThenRest(page, card(page, second), -150);
  await expectCentredAndChosen(page, second);

  await cardNames(page).getByRole("tab", { name: "Calendar" }).click();
  await expectCentredAndChosen(page, "Calendar");
  await saveScreenshot(page, testInfo, "all-cards-calendar");
});

test("carries a quick flick of the row of cards on a phone past several cards", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "phone", "Only a phone swipes through the cards.");
  const [first, second] = await signInAndMakeTwoSpacesLastInTheRow(page);
  await openCard(page, second);
  await showAllCards(page);
  await expectCentredAndChosen(page, second);
  const row = await cardNames(page).getByRole("tab").allTextContents();

  await flickAlong(page, card(page, second), 300, 4);

  await expect(async () => {
    const chosen = await cardNames(page).getByRole("tab", { selected: true }).textContent();
    expect(row.indexOf(chosen ?? "")).toBeLessThan(row.indexOf(first));
  }).toPass();
});

test("brings only the next card on an ordinary flick of the row of cards on a phone", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "phone", "Only a phone swipes through the cards.");
  const [first, second] = await signInAndMakeTwoSpacesLastInTheRow(page);
  await openCard(page, second);
  await showAllCards(page);
  await expectCentredAndChosen(page, second);

  await flickAlong(page, card(page, second), 150, 5);

  await expectCentredAndChosen(page, first);
});

test("darkens the name of the card nearest the middle as the row of cards is swiped on a phone", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "phone", "Only a phone swipes through the cards.");
  const [first, second] = await signInAndMakeTwoSpacesLastInTheRow(page);
  await openCard(page, second);
  await showAllCards(page);
  await expectCentredAndChosen(page, second);
  const from = middleOf(await boxOf(card(page, second)));
  const step = from.x - middleOf(await boxOf(card(page, first))).x;

  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + step * 0.75, from.y, { steps: 8 });
  await expect(cardNames(page).getByRole("tab", { name: first, selected: true })).toBeVisible();

  await page.mouse.move(from.x + step * 0.25, from.y, { steps: 8 });
  await expect(cardNames(page).getByRole("tab", { name: second, selected: true })).toBeVisible();
  await page.waitForTimeout(120);
  await page.mouse.up();
  await expectCentredAndChosen(page, second);
});

test("keeps the cards in place on a phone when something brings a card into view while they come in", async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "phone",
    "Only a phone's row of cards reaches past its edges.",
  );
  await page.clock.install();
  await signIn(page);
  await upToDate(page);
  await openCard(page, "Calendar");
  const back = middleOf(await boxOf(backToTheCards(page)));
  const finger = await fingerOn(page);

  await stopTheClock(page);
  await tapOnStoppedClock(page, finger, back);
  await page.clock.runFor(100);
  await card(page, "Inbox").evaluate((element) =>
    element.scrollIntoView({ block: "nearest", inline: "nearest" }),
  );
  await page.clock.resume();

  await cardsCameIn(page);
  await expectCentredAndChosen(page, "Calendar");
});

async function flickAlong(page: Page, card: Locator, by: number, moves: number) {
  const finger = await fingerOn(page);
  const start = middleOf(await boxOf(card));
  await finger.down(start);
  for (let move = 1; move <= moves; move++) {
    await page.waitForTimeout(16);
    await finger.move({ x: start.x + (by * move) / moves, y: start.y });
  }
  await page.waitForTimeout(8);
  await finger.up(8);
}

async function swipeThenRest(page: Page, card: Locator, by: number) {
  const box = await boxOf(card);
  const start = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + by, start.y, { steps: 8 });
  await page.waitForTimeout(120);
  await page.mouse.up();
}

test("stops the row of cards under a finger while it slides on a phone, and brings the nearest card forward", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "phone", "Only a phone swipes through the cards.");
  await page.clock.install();
  const [, last] = await signInAndMakeTwoSpacesLastInTheRow(page);
  await openCard(page, "Calendar");
  await showAllCards(page);
  await expectCentredAndChosen(page, "Calendar");
  const middle = (page.viewportSize()?.width ?? 0) / 2;
  const at = middleOf(await boxOf(card(page, "Calendar")));
  const row = await cardNames(page).getByRole("tab").allTextContents();
  const tab = cardNames(page).getByRole("tab", { name: last });
  await tab.scrollIntoViewIfNeeded();
  const finger = await fingerOn(page);

  await stopTheClock(page);
  await tapOnStoppedClock(page, finger, middleOf(await boxOf(tab)));
  await page.clock.runFor(150);
  await finger.down(at);
  const caught = await Promise.all(row.map((name) => boxOf(card(page, name))));
  const offMiddle = caught.map((box) => Math.abs(box.x + box.width / 2 - middle));
  const nearest = row[offMiddle.indexOf(Math.min(...offMiddle))] ?? "";
  expect(offMiddle.every((off) => off > 2)).toBe(true);
  await page.clock.runFor(500);
  expect(await boxOf(card(page, "Inbox"))).toEqual(caught[1]);

  await page.clock.resume();
  await finger.up(200);
  await expectCentredAndChosen(page, nearest);
  await expect(allCardsHeading(page)).toBeAttached();
});

test("makes a space from the cards, and its card comes forward", async ({ page }, testInfo) => {
  await signIn(page);
  await upToDate(page);
  await showAllCards(page);

  await page.getByRole("button", { name: "New space" }).click();
  const field = page.getByLabel("Space name");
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
  await expect(viewTitle(page)).toHaveText(name);
});

test("cancels a new space without making it", async ({ page }) => {
  await signIn(page);
  await upToDate(page);
  await showAllCards(page);
  const name = `Space ${Date.now()}`;

  await page.getByRole("button", { name: "New space" }).click();
  await page.getByLabel("Space name").fill(name);
  await page.getByRole("button", { name: "Cancel" }).click();

  await expect(page.getByRole("dialog", { name: "New space" })).toBeHidden();
  await expect(allCardsHeading(page)).toBeAttached();
  await expect(card(page, name)).toHaveCount(0);
});

test("lists archived spaces, to open them read-only and to restore them", async ({
  page,
}, testInfo) => {
  const [space] = await signInAndMakeTwoSpacesLastInTheRow(page);
  await openCard(page, space);
  await spaceMenu(page).click();
  await page.getByRole("menuitem", { name: "Archive" }).click();
  await expect(page.getByRole("button", { name: "Restore" })).toBeVisible();
  await expect(spaceMenu(page)).toHaveCount(0);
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
  await expect(viewTitle(page)).toHaveText(space);
  await expect(page.getByRole("button", { name: "Restore" })).toBeVisible();

  await showAllCards(page);
  await archived.click();
  await page.getByRole("button", { name: `Restore ${space}` }).click();
  await saved(page);
  await expect(card(page, space)).toBeAttached();
});

test("shows the member's chip and how the device stands, and opens their account's menu", async ({
  page,
}, testInfo) => {
  const email = member;
  await signIn(page, email);
  await upToDate(page);
  await showAllCards(page);

  await expect(page.getByText("Up to date", { exact: true })).toBeVisible();
  const account = page.getByRole("button", { name: "Account" });
  await account.click();
  const menu = page.getByRole("dialog", { name: "Account" });
  await expect(menu.getByText(/^Signed in as /)).toBeVisible();
  await expect(menu.getByRole("button", { name: "Sign out" })).toBeVisible();
  await expect(menu.getByRole("button", { name: "Shortcuts" })).toBeVisible();
  const household = menu.getByRole("list", { name: "Household" });
  await expect(
    household.getByRole("listitem").filter({ hasText: email.split("@")[0] }),
  ).toHaveCount(1);
  await saveScreenshot(page, testInfo, "all-cards-account");
  await account.click();
  await expect(menu).toBeHidden();
});
