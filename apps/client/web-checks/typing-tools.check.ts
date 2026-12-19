import { expect, type Locator, type Page, type TestInfo, test } from "@playwright/test";
import { fingerOn, middleOf, onPhone } from "./moving";
import { blankSticker, expectOnFreshPage, freshPage, openNotebookOf, tapThePaper } from "./notes";
import { saveScreenshot } from "./screenshot";
import { boxOf, bundleBuildTimeout, lyingStill, openSpaceOfItsOwn } from "./tasks";
import { showTouchKeyboard } from "./touch-keyboard";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 90_000);
});

async function typeOnFreshPage(page: Page) {
  const space = await openSpaceOfItsOwn(page);
  await openNotebookOf(page, space);
  await page.getByRole("button", { name: "New note" }).click();
  await expectOnFreshPage(page);
  await tapThePaper(page, freshPage(page), { x: 0.15, y: 0.3 });
}

function kindsMenu(page: Page, name = "Turn into"): Locator {
  return page.getByRole("menu", { name, exact: true });
}

function line(page: Page, kind: string): Locator {
  return page.getByRole("textbox", { name: kind, exact: true });
}

test("the / menu turns a new line into the kind typed after it, and a notebook page adds Task and Stick something", async ({
  page,
}, testInfo) => {
  await typeOnFreshPage(page);

  await page.keyboard.type("/");
  const kinds = kindsMenu(page);
  await expect(kinds).toBeVisible();
  await expect(kinds.getByRole("menuitem", { name: "Stick something" })).toBeVisible();
  await expect(kinds.getByRole("menuitem", { name: "Task" })).toBeVisible();
  await saveScreenshot(page, testInfo, "typing-slash-menu");

  await page.keyboard.type("he");
  await expect(kinds.getByRole("menuitem")).toHaveText([/Heading 1/, /Heading 2/, /Heading 3/]);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
  await expect(kinds).toBeHidden();
  await expect(line(page, "Heading 2")).toBeFocused();
  await expect(line(page, "Heading 2")).toHaveValue("");
  await page.keyboard.type("Groceries");
  await page.keyboard.press("Enter");

  await page.keyboard.type("/bul");
  await page.keyboard.press("Enter");
  await expect(line(page, "Bulleted item")).toBeFocused();
  await page.keyboard.type("Bread");
  await page.keyboard.press("Enter");
  await page.keyboard.type("/x");
  await expect(kinds).toBeHidden();
  await page.keyboard.press("Backspace");
  await expect(kinds).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(kinds).toBeHidden();
  await expect(line(page, "Bulleted item").last()).toHaveValue("/");
  await expect(line(page, "Bulleted item").last()).toBeFocused();
  await page.keyboard.type("h");
  await expect(kinds).toBeHidden();
  await expect(line(page, "Bulleted item").last()).toHaveValue("/h");

  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
  await page.keyboard.type("/stick");
  await kinds.getByRole("menuitem", { name: "Stick something" }).click();
  await expect(blankSticker(page)).toBeFocused();
  await expect(blankSticker(page)).toHaveValue("");
  await expect(page.getByText("/stick", { exact: true })).toHaveCount(0);
});

test("the / menu opens over a line low on a notebook page, whole on the screen, and under a line higher up", async ({
  page,
}, testInfo) => {
  const space = await openSpaceOfItsOwn(page);
  await openNotebookOf(page, space);
  await page.getByRole("button", { name: "New note" }).click();
  await expectOnFreshPage(page);
  await tapThePaper(page, freshPage(page), { x: 0.15, y: 0.67 });
  const low = await boxOf(line(page, "Text"));

  await page.keyboard.type("/");
  const kinds = kindsMenu(page);
  await expect(kinds.getByRole("menuitem", { name: "Stick something" })).toBeInViewport({
    ratio: 1,
  });
  await lyingStill(kinds);
  await saveScreenshot(page, testInfo, "typing-slash-menu-low");
  if (!onPhone(page)) {
    const over = await boxOf(kinds);
    expect(over.y + over.height).toBeLessThanOrEqual(low.y);
  }

  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await tapThePaper(page, freshPage(page), { x: 0.15, y: 0.1 });
  const high = await boxOf(line(page, "Text"));
  await page.keyboard.type("/");
  await lyingStill(kinds);
  const under = await boxOf(kinds);
  expect(under.y).toBeGreaterThan(high.y);
});

test("the margin handle adds a line below, and its grip turns the line into another kind or deletes it", async ({
  page,
}, testInfo) => {
  await typeOnFreshPage(page);
  await page.keyboard.type("Bread");
  const addBelowBread = page.getByRole("button", { name: "Add a line below Bread" });
  await page.mouse.move(0, 0);
  if (onPhone(page)) {
    await expect(line(page, "Text")).toBeFocused();
    await expect(addBelowBread).toBeHidden();
    return;
  }

  await addBelowBread.click();
  await expect(line(page, "Text").last()).toBeFocused();
  await page.keyboard.type("Milk");
  await expect(line(page, "Text")).toHaveCount(2);
  await page.mouse.move(0, 0);
  await expect(addBelowBread).toBeHidden();
  await line(page, "Text").first().hover();
  await expect(addBelowBread).toBeVisible();

  await page.getByRole("button", { name: "Move Milk, or open its menu" }).click();
  const menu = kindsMenu(page, "This line");
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("menuitem")).toHaveText([/Turn into/, /Delete/]);
  await saveScreenshot(page, testInfo, "typing-line-menu");
  await menu.getByRole("menuitem", { name: "Turn into" }).click();
  await expect(menu).toBeHidden();
  await kindsMenu(page).getByRole("menuitem", { name: "Bulleted list" }).click();
  await expect(line(page, "Bulleted item")).toHaveValue("Milk");

  await page.getByRole("button", { name: "Move Milk, or open its menu" }).click();
  await menu.getByRole("menuitem", { name: "Delete" }).click();
  await expect(line(page, "Bulleted item")).toHaveCount(0);
  await expect(line(page, "Text")).toHaveValue("Bread");
});

test("the strip over selected words turns their line into another kind and makes them bold", async ({
  page,
}, testInfo) => {
  await typeOnFreshPage(page);
  await page.keyboard.type("Get oat milk");
  const words = page.getByRole("toolbar", { name: "Selected words" });
  await expect(words).toBeHidden();

  for (let letter = 0; letter < 4; letter++) await page.keyboard.press("Shift+ArrowLeft");
  await expect(words).toBeVisible();
  await saveScreenshot(page, testInfo, "typing-words-strip");
  await words.getByRole("button", { name: "Bold" }).click();
  await expect(line(page, "Text")).toHaveValue("Get oat **milk**");
  await expect(words).toBeVisible();

  await words.getByRole("button", { name: "Turn into" }).click();
  await kindsMenu(page).getByRole("menuitem", { name: "Heading 1" }).click();
  await expect(line(page, "Heading 1")).toBeFocused();
  await expect(line(page, "Heading 1")).toHaveValue("Get oat **milk**");

  await page.keyboard.press("End");
  await expect(words).toBeHidden();
});

test("the strip over a touch keyboard steps the line's kind, indents and styles it, and puts the keyboard away", async ({
  page,
}, testInfo) => {
  await typeOnFreshPage(page);
  await page.keyboard.type("Pack");
  const strip = page.getByRole("toolbar", { name: "Typing" });
  await expect(strip).toBeHidden();
  await showTouchKeyboard(page, 55);
  await expect(strip).toBeHidden();

  await showTouchKeyboard(page, onPhone(page) ? 300 : 360);
  await expect(strip).toBeVisible();
  await expect(strip.getByRole("button", { name: "Date" })).toBeHidden();
  await strip.getByRole("button", { name: "Kind of line: Text. Tap for the next" }).click();
  await expect(line(page, "Heading 1")).toHaveValue("Pack");
  await expect(line(page, "Heading 1")).toBeFocused();

  const add = strip.getByRole("button", { name: /^Add a line/ });
  await add.click();
  await expect(kindsMenu(page, "Add a line")).toBeVisible();
  await add.click();
  await expect(kindsMenu(page, "Add a line")).toBeHidden();
  await add.click();
  await kindsMenu(page, "Add a line").getByRole("menuitem", { name: "Bulleted list" }).click();
  await expect(line(page, "Bulleted item")).toBeFocused();
  await page.keyboard.type("Socks");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Wool");
  await strip.getByRole("button", { name: "Indent" }).click();
  await expect(strip.getByRole("button", { name: "Indent" })).toBeDisabled();
  await saveScreenshot(page, testInfo, "typing-keyboard-strip");
  await strip.getByRole("button", { name: "Outdent" }).click();
  await expect(strip.getByRole("button", { name: "Indent" })).toBeEnabled();
  await page.keyboard.press("Shift+Home");
  await strip.getByRole("button", { name: "Bold" }).click();
  await expect(line(page, "Bulleted item").last()).toHaveValue("**Wool**");

  await strip.getByRole("button", { name: "Done: put the keyboard away" }).click();
  await expect(strip).toBeHidden();
  await expect(page.getByRole("textbox", { name: "Bulleted item" })).toHaveCount(0);
});

async function typeShopping(page: Page) {
  await typeOnFreshPage(page);
  await page.keyboard.type("Shopping");
  await page.keyboard.press("Enter");
  await page.keyboard.type("- Milk");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Oat");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.type("Eggs");
  await expectLines(page, ["Shopping", "Milk", "Oat", "Eggs"]);
}

function lines(page: Page): Locator {
  return page.getByRole("textbox");
}

async function expectLines(page: Page, words: string[]) {
  await expect
    .poll(() =>
      lines(page).evaluateAll((fields) =>
        fields.map((field) => (field as HTMLTextAreaElement).value),
      ),
    )
    .toEqual(words);
}

async function lineWith(page: Page, words: string): Promise<Locator> {
  for (const field of await lines(page).all()) {
    if ((await field.inputValue()) === words) return field;
  }
  throw new Error(`No line says ${words}`);
}

async function liftLine(
  page: Page,
  words: string,
  by: { x: number; y: number },
  meanwhile: () => Promise<void> = async () => {},
) {
  const field = await lineWith(page, words);
  const from = middleOf(await boxOf(field));
  if (onPhone(page)) {
    const finger = await fingerOn(page);
    await finger.down(from);
    await page.waitForTimeout(600);
    for (let step = 1; step <= 10; step++) {
      await finger.move({ x: from.x + (by.x * step) / 10, y: from.y + (by.y * step) / 10 });
    }
    await meanwhile();
    await finger.up();
    return;
  }
  await field.hover();
  const grip = page.getByRole("button", { name: `Move ${words}, or open its menu` });
  const at = middleOf(await boxOf(grip));
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x + by.x, at.y + by.y, { steps: 10 });
  await meanwhile();
  await page.mouse.up();
}

test("a line's grip, or a finger held on it, lifts it with the lines under it, and it lands where the lines part", async ({
  page,
}, testInfo) => {
  await typeShopping(page);
  const row = (await boxOf(await lineWith(page, "Eggs"))).height;

  await liftLine(page, "Milk", { x: 0, y: row * 2 }, () =>
    saveScreenshot(page, testInfo, "typing-line-lifted"),
  );
  await expectLines(page, ["Shopping", "Eggs", "Milk", "Oat"]);
  await expect(page.getByRole("menu", { name: "This line" })).toBeHidden();

  await liftLine(page, "Eggs", { x: 60, y: row * 2.2 });
  await expectLines(page, ["Shopping", "Milk", "Oat", "Eggs"]);
  await expect(page.getByRole("textbox", { name: "Bulleted item" }).last()).toHaveValue("Eggs");
  const leftOf = async (words: string) => (await boxOf(await lineWith(page, words))).x;
  expect(await leftOf("Eggs")).toBeGreaterThan(await leftOf("Milk"));
});

test("a line let go away from its text lands on the page's guides as text of its own", async ({
  page,
}, testInfo) => {
  await typeShopping(page);
  const pageBox = await boxOf(freshPage(page));

  await liftLine(page, "Milk", { x: 0, y: pageBox.height * 0.3 });

  await expectLines(page, ["Shopping", "Eggs"]);
  await expect(page.getByRole("button", { name: /Milk/ })).toBeVisible();
  await saveScreenshot(page, testInfo, "typing-line-away");
});
