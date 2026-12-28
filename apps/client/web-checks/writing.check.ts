import { newId, spaceNameLimit } from "@foyer/shared";
import { expect, type Locator, type Page, test } from "@playwright/test";
import {
  bundleBuildTimeout,
  changesWaiting,
  fieldOf,
  fingerOn,
  goTo,
  menuOf,
  middleOf,
  moveCaretTo,
  openAddressOf,
  openApp,
  openMenu,
  type PageConnection,
  reopenWithTextOf,
  rowOf,
  stopTyping,
  tapIn,
  titleOf,
  turnInto,
  untilNothingMoves,
  valuesOf,
} from "./app";
import { oneViewport, onlyPhone } from "./browser";
import { dayFromNow } from "./days";
import { callWith, connectProgram } from "./programs";
import { saveScreenshot } from "./screenshot";
import { housemate, signIn } from "./sign-in";
import { showTouchKeyboard } from "./touch-keyboard";

const keyboardHeight = 340;

let connection: PageConnection;

test.beforeEach(async ({ page }) => {
  test.setTimeout(bundleBuildTimeout + 60_000);
  connection = await openApp(page);
});

test("a tap puts the caret in the words, and what's typed goes there and on", async ({
  page,
}, testInfo) => {
  await goTo(page, "Garden");
  await tapIn(page, "Nothing much");
  await moveCaretTo(page, "end");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Rake the leaves");
  await turnInto(page, "Task");
  await moveCaretTo(page, "end");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Oil the shears");
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "writing");
  await expect(await fieldOf(page, "Oil the shears")).toBeFocused();

  await stopTyping(page);
  await expect(rowOf(page, "Rake the leaves")).toBeVisible();
  await expect(rowOf(page, "Oil the shears")).toBeVisible();
  await page.reload();
  await expect(rowOf(page, "Oil the shears")).toBeVisible();
});

test("the focus stays in one field from line to line, as Android's keyboard loses letters otherwise", async ({
  page,
}) => {
  await goTo(page, "Garden");
  await tapIn(page, "Nothing much");
  await moveCaretTo(page, "end");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Rake the leaves");
  await page.getByRole("button", { name: /^Type: / }).tap();
  await page.getByRole("radio", { name: "Task", exact: true }).tap();
  await expect(page.getByRole("dialog", { name: "Type" })).toBeHidden();
  await moveCaretTo(page, "end");
  const timesFocusMoved = await countFocusMoves(page);
  const typedIn = page.locator("textarea:focus");

  await page.keyboard.press("Enter");
  await page.keyboard.type("Oil the shears");
  await expect(typedIn).toHaveValue("Oil the shears");
  await expect(typedIn).toHaveAccessibleName("Task");

  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Buy string");
  await expect(typedIn).toHaveValue("Buy string");
  await expect(typedIn).toHaveAccessibleName("Text");

  await page.keyboard.press("Enter");
  await page.keyboard.press("Backspace");
  await page.keyboard.type(" and stakes");
  await expect(typedIn).toHaveValue("Buy string and stakes");

  await page.keyboard.press("ArrowUp");
  await moveCaretTo(page, "end");
  await page.keyboard.type(" too");
  await expect(typedIn).toHaveValue("Oil the shears too");
  expect(await timesFocusMoved()).toBe(0);

  const said = await valuesOf(page.getByRole("textbox"));
  const first = said.indexOf("Rake the leaves");
  expect(said.slice(first, first + 3)).toEqual([
    "Rake the leaves",
    "Oil the shears too",
    "Buy string and stakes",
  ]);
});

test("letters that don't fit in a name aren't taken, and the caret stays where it was", {
  tag: oneViewport,
}, async ({ page }) => {
  await goTo(page, "Garden");
  await tapIn(page, "Garden");
  await moveCaretTo(page, "end");
  const typedIn = page.locator("textarea:focus");
  const full = "Garden".padEnd(spaceNameLimit, "s");
  await page.keyboard.type(full.slice("Garden".length));
  await page.keyboard.type("too");
  await expect(typedIn).toHaveValue(full);

  await moveCaretTo(page, "start");
  await page.keyboard.type("A");
  await page.keyboard.press("Delete");
  await expect(typedIn).toHaveValue(full.slice(1));
});

test("the line someone types stays between the bar and the toolbar, over the keyboard", async ({
  page,
}, testInfo) => {
  await writeEightLines(page);
  const tools = page.getByRole("toolbar", { name: "Tools" });
  await page.keyboard.type("/");
  const list = page.getByRole("listbox", { name: "What this line becomes" });
  await expect(list).toBeVisible();
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "slash");

  const height = page.viewportSize()?.height ?? 0;
  expect(await bottomOf(tools)).toBeLessThanOrEqual(height - keyboardHeight + 1);
  await expect.poll(async () => bottomOf(await fieldOf(page, "/"))).toBeLessThan(await topOf(list));

  for (let row = 0; row < 3; row++) await page.keyboard.press("ArrowDown");
  const link = list.getByRole("option", { name: "Link", selected: true });
  await expect(link).toBeInViewport({ ratio: 0.9 });

  const opens = page.getByRole("button", { name: "Open /" });
  await expect(opens).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(list).toBeHidden();
  await expect(opens).toBeVisible();
});

test("the line someone types stays over a message, and where it is once the message goes", async ({
  page,
}, testInfo) => {
  await writeEightLines(page);
  const message = page.getByRole("status");
  for (const [length, words] of [
    ["short", "Lametta"],
    ["long", "WARM WINTER WOOLLENS WANTED"],
  ] as const) {
    await page.keyboard.type(words);
    await page.keyboard.press("Shift+Home");
    await page.getByRole("button", { name: "Link something" }).click();
    await expect(message).toContainText("Nothing is called");
    await untilNothingMoves(page);
    await saveScreenshot(page, testInfo, `${length}-message-over-typing`);
    const field = await fieldOf(page, words);
    expect(await bottomOf(field)).toBeLessThanOrEqual(await topOf(message));

    const before = await topOf(field);
    await expect(message).toHaveText("", { timeout: 8000 });
    await untilNothingMoves(page);
    expect(await topOf(field)).toBe(before);
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
  }
});

test("a message leaves the page where it is for someone who scrolled away from their line", {
  tag: onlyPhone,
}, async ({ page }) => {
  await writeEightLines(page);
  await page.keyboard.type("Lametta");
  await page.keyboard.press("Shift+Home");
  await untilNothingMoves(page);
  const field = await fieldOf(page, "Lametta");
  const atFirst = await topOf(field);
  await page.mouse.move(200, 150);
  await page.mouse.wheel(0, -250);
  await expect.poll(() => topOf(field)).toBe(atFirst + 250);

  await page.getByRole("button", { name: "Link something" }).click();
  await expect(page.getByRole("status")).toContainText("Nothing is called");
  await untilNothingMoves(page);
  expect(await topOf(field)).toBe(atFirst + 250);
});

test("a panel takes the keyboard's place, and gives it back", async ({ page }, testInfo) => {
  await goTo(page, "Garden");
  await tapIn(page, "Nothing much");
  await showTouchKeyboard(page, keyboardHeight);
  const tools = page.getByRole("toolbar", { name: "Tools" });
  const before = await topOf(tools);

  await page.getByRole("button", { name: "Type: Text" }).tap();
  await expect(page.getByRole("dialog", { name: "Type" })).toBeVisible();
  await showTouchKeyboard(page, 0);
  await untilNothingMoves(page);
  expect(await topOf(tools)).toBe(before);
  await saveScreenshot(page, testInfo, "types");

  await page.getByRole("radio", { name: "Heading", exact: true }).tap();
  await expect(await fieldOf(page, "Nothing much")).toBeFocused();
  expect(await topOf(tools)).toBe(before);
});

test("a line turns into every type and back, with one tool that says which it is", async ({
  page,
}, testInfo) => {
  await goTo(page, "Garden");
  await tapIn(page, "Nothing much");
  for (const type of ["Heading", "Small heading", "Bullets", "Numbers", "Task", "Text"]) {
    await turnInto(page, type);
    await expect(page.getByRole("button", { name: `Type: ${type}` })).toBeVisible();
    await expect(await fieldOf(page, "Nothing much")).toBeFocused();
    await saveScreenshot(page, testInfo, `type-${type.toLowerCase().replace(" ", "-")}`);
  }

  await turnInto(page, "Text");
  await expect(page.getByRole("button", { name: "Type: Text" })).toBeVisible();
  await expect(await fieldOf(page, "Nothing much")).toBeFocused();
});

test("the keyboard alone picks a type with an arrow and Space, and typing goes on in the line", {
  tag: oneViewport,
}, async ({ page }) => {
  await goTo(page, "Garden");
  await page.getByRole("button", { name: "Add something" }).click();
  await page.keyboard.type("Rake");
  await page.getByRole("button", { name: "Type: Text" }).click();
  await expect(page.getByRole("dialog", { name: "Type" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("radio", { name: "Text", exact: true })).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: "Heading", exact: true })).toBeFocused();
  await page.keyboard.press("Space");
  await expect(page.getByRole("button", { name: "Type: Heading" })).toBeVisible();
  await page.keyboard.type(" the leaves");
  await expect(await fieldOf(page, "Rake")).toHaveValue("Rake the leaves");
});

test("the menu of an item's page closes the types, and offers an icon once it isn't a task", async ({
  page,
}) => {
  await goTo(page, "Christmas");
  await rowOf(page, "Dinner menu").click();
  await expect(titleOf(page, "Dinner menu")).toBeVisible();
  await untilNothingMoves(page);
  await tapIn(page, "Dinner menu");
  await turnInto(page, "Task");
  await page.getByRole("button", { name: "Type: Task" }).click();
  const types = page.getByRole("dialog", { name: "Type" });
  await expect(types).toBeVisible();

  const more = page.getByRole("button", { name: "More for this page" });
  await more.click();
  const menu = page.getByRole("group", { name: "This page" });
  await expect(menu).toBeVisible();
  await expect(types).toBeHidden();
  await expect(menu.getByRole("button", { name: "Icon" })).toHaveCount(0);

  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await tapIn(page, "Dinner menu");
  await turnInto(page, "Page");
  await more.click();
  await expect(menu.getByRole("button", { name: "Icon" })).toBeVisible();
});

test("Link puts something called as the line is in its place, and Undo brings the line back", async ({
  page,
}, testInfo) => {
  await goTo(page, "Christmas");
  await page.getByRole("button", { name: "Add something" }).click();
  await page.keyboard.type("Order seeds");
  await turnInto(page, "Task");
  await turnInto(page, "Link");
  const list = page.getByRole("listbox", { name: "What to link" });
  await expect(list.getByRole("option")).toHaveText([/Order seeds for spring.*Garden/]);
  await expect(page.getByRole("button", { name: "Type: Link" })).toBeVisible();
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "link-line");

  await list.getByRole("option").click();
  const linked = page.getByRole("link", { name: "Order seeds for spring, in Garden" });
  await expect(linked).toBeVisible();
  await expect(page.getByRole("toolbar", { name: "Tools" })).toBeHidden();
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "linked-line");

  await page.keyboard.press("Control+z");
  await expect(linked).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Tick Order seeds", exact: true })).toBeVisible();
});

test("an item with a date or something inside can only be a task or not", async ({
  page,
}, testInfo) => {
  const types = page.getByRole("dialog", { name: "Type" }).getByRole("radio");
  await goTo(page, "Garden");
  await page.getByRole("button", { name: "Add something" }).click();
  await page.keyboard.type("Rake the leaves");
  await page.getByRole("button", { name: "Give it a date" }).click();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Type: Event" }).click();
  await expect(types).toHaveText(["Task", "Event"]);
  await types.first().click();
  await page.getByRole("button", { name: "Type: Task" }).click();
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "task-or-event");
  await page.keyboard.press("Escape");
  await stopTyping(page);

  await goTo(page, "Christmas");
  await rowOf(page, "Dinner menu").click();
  await expect(titleOf(page, "Dinner menu")).toBeVisible();
  await untilNothingMoves(page);
  await tapIn(page, "Dinner menu");
  await page.getByRole("button", { name: "Type: Page" }).click();
  await expect(types).toHaveText(["Task", "Page"]);
  await saveScreenshot(page, testInfo, "task-or-page");
});

test("the button that adds makes room for the toolbar while someone types, then comes back", async ({
  page,
}) => {
  await goTo(page, "Garden");
  const add = page.getByRole("button", { name: "Add something" });
  await tapIn(page, "Nothing much");
  await untilNothingMoves(page);
  await expect(add).toBeHidden();
  await stopTyping(page);
  await expect(add).toBeVisible();
});

test("Undo in the toolbar takes back one thing at a time, and the keyboard stays", async ({
  page,
}) => {
  await goTo(page, "Garden");
  await page.getByRole("button", { name: "Add something" }).click();
  await showTouchKeyboard(page, keyboardHeight);
  await page.keyboard.type("Rake the leaves");
  const undo = page.getByRole("button", { name: "Undo the last thing" });
  await undo.tap();
  await expect(undo).toBeDisabled();
  await turnInto(page, "Task");
  await undo.tap();
  await expect(undo).toBeDisabled();

  const box = await undo.boundingBox();
  await page.touchscreen.tap((box?.x ?? 0) + 18, (box?.y ?? 0) + 18);
  await page.keyboard.type("Oil the shears");
  await expect(await fieldOf(page, "Oil the shears")).toBeFocused();
  await expect(page.getByText("Rake the leaves")).toHaveCount(0);
});

test(
  "in the largest text on a phone, the toolbar is whole over an open panel",
  { tag: onlyPhone },
  async ({ page }, testInfo) => {
    await reopenWithTextOf(page, 32, "Today");
    await rowOf(page, "Boiler service").click();
    await expect(titleOf(page, "Boiler service")).toBeVisible();
    await untilNothingMoves(page);
    await tapIn(page, "Boiler service");
    const toolbar = page.getByRole("toolbar", { name: "Tools" });
    const menu = await page.getByRole("button", { name: "Back to Today" }).first().boundingBox();
    for (const [tool, panel] of [
      [/^Type: /, "Type"],
      [/^Date: /, "Date"],
      [/^Space: /, "Space"],
    ] as const) {
      await page.getByRole("button", { name: tool }).click();
      await expect(page.getByRole("dialog", { name: panel })).toBeInViewport({ ratio: 1 });
      await untilNothingMoves(page);
      await expect(toolbar).toBeInViewport({ ratio: 1 });
      const { y = 0 } = (await toolbar.boundingBox()) ?? {};
      expect(y).toBeGreaterThanOrEqual((menu?.y ?? 0) + (menu?.height ?? 0));
      await saveScreenshot(page, testInfo, `largest-text-${panel.toLowerCase()}-panel`);
    }
  },
);

test(
  "in the largest text on a phone, everything in the date panel is within the screen",
  { tag: onlyPhone },
  async ({ page }, testInfo) => {
    await reopenWithTextOf(page, 32, "Today");
    await rowOf(page, "Boiler service").click();
    await expect(titleOf(page, "Boiler service")).toBeVisible();
    await untilNothingMoves(page);
    await tapIn(page, "Boiler service");
    await page.getByRole("button", { name: /^Date: / }).click();
    const panel = page.getByRole("dialog", { name: "Date" });
    const fields = [/^Date: /, /^Time: /, /^Last day: /, /^Repeats: /];
    await untilNothingMoves(page);
    for (const name of fields) {
      await expect(panel.getByRole("tab", { name })).toBeInViewport({ ratio: 1 });
    }
    for (const name of ["Today", "No date"]) {
      await expect(panel.getByRole("button", { name })).toBeInViewport({ ratio: 1 });
    }
    await panel.getByRole("tab", { name: /^Repeats: / }).click();
    await expect(panel.getByRole("radio", { name: "Every weekday" })).toBeVisible();
    await saveScreenshot(page, testInfo, "largest-text-repeats");
  },
);

test(
  "in the largest text on a phone, each wheel of the time has its number in its middle",
  { tag: onlyPhone },
  async ({ page }, testInfo) => {
    await reopenWithTextOf(page, 32, "Today");
    await rowOf(page, "Boiler service").click();
    await expect(titleOf(page, "Boiler service")).toBeVisible();
    await untilNothingMoves(page);
    await tapIn(page, "Boiler service");
    await page.getByRole("button", { name: /^Date: / }).click();
    const panel = page.getByRole("dialog", { name: "Date" });
    await panel.getByRole("tab", { name: "Time: 10:00" }).click();
    await turn(panel.getByRole("spinbutton", { name: "Lasts, minutes" }), 7);
    await untilNothingMoves(page);
    for (const [wheel, number] of [
      ["Starts, hour", "10"],
      ["Starts, minutes", "00"],
      ["Lasts, hours", "1 h"],
      ["Lasts, minutes", "35 min"],
    ] as const) {
      const middle = () => wordsInMiddleOf(panel.getByRole("spinbutton", { name: wheel }));
      await expect.poll(middle).toBe(number);
    }
    await saveScreenshot(page, testInfo, "largest-text-time");
  },
);

test("a wheel of the time picks the number that a tap or a finger brings to its middle", {
  tag: onlyPhone,
}, async ({ page }) => {
  await rowOf(page, "Boiler service").click();
  await expect(titleOf(page, "Boiler service")).toBeVisible();
  await untilNothingMoves(page);
  await tapIn(page, "Boiler service");
  await page.getByRole("button", { name: /^Date: / }).click();
  const panel = page.getByRole("dialog", { name: "Date" });
  await panel.getByRole("tab", { name: "Time: 10:00" }).click();
  await untilNothingMoves(page);
  const wheel = panel.getByRole("spinbutton", { name: "Starts, hour" });
  const { x, y } = await middleOf(wheel);
  const row = ((await wheel.boundingBox())?.height ?? 0) / 5;

  await page.touchscreen.tap(x, y + row);
  await expect(panel.getByRole("tab", { name: "Time: 11:00" })).toBeVisible();
  await untilNothingMoves(page);
  expect(await wordsInMiddleOf(wheel)).toBe("11");

  const finger = await fingerOn(page);
  await finger.down(x, y);
  await finger.slideTo(x, y - row * 2);
  await finger.up();
  await expect(panel.getByRole("tab", { name: "Time: 11:00" })).toBeHidden();
  await untilNothingMoves(page);
  const turnedTo = await wordsInMiddleOf(wheel);
  expect(Number(turnedTo)).toBeGreaterThan(11);
  await expect(panel.getByRole("tab", { name: `Time: ${turnedTo}:00` })).toBeVisible();
});

test("leaving a wheel of the time as it turns never picks a time that it didn't show", {
  tag: onlyPhone,
}, async ({ page }) => {
  await rowOf(page, "Boiler service").click();
  await expect(titleOf(page, "Boiler service")).toBeVisible();
  await untilNothingMoves(page);
  await tapIn(page, "Boiler service");
  await page.getByRole("button", { name: /^Date: / }).click();
  const panel = page.getByRole("dialog", { name: "Date" });
  await panel.getByRole("tab", { name: "Time: 10:00" }).click();
  await untilNothingMoves(page);
  const wheel = panel.getByRole("spinbutton", { name: "Starts, hour" });
  const { x, y } = await middleOf(wheel);
  const row = ((await wheel.boundingBox())?.height ?? 0) / 5;

  const finger = await fingerOn(page);
  await finger.down(x, y);
  await finger.slideTo(x, y - row * 2);
  await finger.up();
  await panel.getByRole("tab", { name: /^Date: / }).tap();
  await expect(wheel).toBeHidden();
  await untilNothingMoves(page);
  await expect(panel.getByRole("tab", { name: /^Time: 1[0-3]:00$/ })).toBeVisible();
});

test("a date is given and changed in its panel, by swiping to another month and turning the time", async ({
  page,
}, testInfo) => {
  await goTo(page, "Garden");
  await tapIn(page, "Nothing much");
  await page.getByRole("button", { name: "Give it a date" }).click();
  const panel = page.getByRole("dialog", { name: "Date" });
  await expect(panel.getByRole("tab", { name: "Date: Today" })).toBeVisible();
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "date");

  const month = panel.locator('[role="grid"]:not([inert] *)');
  const name = (await month.getAttribute("aria-label")) ?? "";
  await swipeToTheLeft(page, month);
  await expect(month).not.toHaveAccessibleName(name);
  await untilNothingMoves(page);
  await month.getByRole("gridcell", { name: / 8 / }).click();
  await expect(panel.getByRole("tab", { name: /^Date: 8 / })).toBeVisible();

  await panel.getByRole("tab", { name: "Time: None" }).click();
  await turn(panel.getByRole("spinbutton", { name: "Starts, hour" }), 3);
  await expect(panel.getByRole("tab", { name: "Time: 15:00" })).toBeVisible();
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "time");
  await page.goBack();
  await expect(panel).toBeHidden();
  await expect(titleOf(page, "Garden")).toBeVisible();
});

test("how often something repeats is put together in the panel, and said in words with its next dates", async ({
  page,
}, testInfo) => {
  await goTo(page, "Garden");
  const panel = await openRepeats(page, "Nothing much");
  await panel.getByRole("radio", { name: "Every weekday" }).click();
  await expect(panel.getByRole("tab", { name: "Repeats: Weekdays" })).toBeVisible();

  await panel.getByRole("button", { name: "Custom" }).click();
  await expect(panel.getByRole("group", { name: "Counts from" })).toBeHidden();
  await panel.getByRole("button", { name: "More weeks" }).click();
  await expect(panel.getByText("Every 2 weeks on weekdays")).toBeVisible();
  await panel.getByRole("button", { name: "Friday" }).click();
  await expect(panel.getByText("Every 2 weeks on Mon, Tue, Wed and Thu")).toBeVisible();
  await expect(panel.getByText(/^Then \w{3} \d+ \w{3}, \w{3} \d+ \w{3}, /)).toBeVisible();

  await panel.getByRole("button", { name: "Unit: weeks" }).click();
  const units = panel.getByRole("listbox", { name: "Unit" });
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "custom-repeat");
  await panel
    .getByRole("button", { name: "Close the choices" })
    .click({ position: { x: 5, y: 5 } });
  await expect(units).toBeHidden();
  await expect(panel.getByText("Every 2 weeks on Mon, Tue, Wed and Thu")).toBeVisible();
  await pickFrom(panel, "Unit: weeks", "Months");
  await panel.getByRole("button", { name: /^On: the \d/ }).click();
  await panel
    .getByRole("option", { name: /^The \w+ \w+day$/ })
    .first()
    .click();
  await expect(panel.getByText(/^Every 2 months on the \w+ \w+day$/)).toBeVisible();

  await page.goBack();
  await expect(panel.getByRole("radio", { name: /^Every 2 months on the / })).toBeChecked();
  await panel.getByRole("radio", { name: "Never" }).click();
  await expect(panel.getByRole("tab", { name: "Repeats: Never" })).toBeVisible();
  await page.goBack();
  await expect(panel).toBeHidden();
});

test("a repeat ends on a date or after a number of times, and a held button runs on", async ({
  page,
}) => {
  await goTo(page, "Garden");
  const panel = await openRepeats(page, "Nothing much");
  await panel.getByRole("radio", { name: "Every day" }).click();
  await panel.getByRole("button", { name: "Custom" }).click();

  await pickFrom(panel, "Ends: never", "On a date");
  const yesterday = dayFromNow(-1);
  await panel.getByRole("button", { name: /, pick another month$/ }).click();
  const month = panel.getByRole("option", {
    name: `${yesterday.month} ${yesterday.iso.slice(0, 4)}`,
  });
  while (!(await month.isVisible())) {
    await panel.getByRole("button", { name: "The year before" }).click();
  }
  await month.click();
  await expect(
    panel.locator('[role="grid"]:not([inert] *)').getByRole("gridcell", { name: yesterday.long }),
  ).toBeDisabled();
  await panel.getByRole("button", { name: "Done" }).click();
  await expect(panel.getByRole("button", { name: /^Last date: / })).toBeVisible();

  await pickFrom(panel, "Ends: on", "After a number of times");
  await expect(panel.getByRole("button", { name: /^Last date: / })).toBeHidden();
  await panel.getByRole("button", { name: "Fewer times" }).click();
  await panel.getByRole("button", { name: "More days" }).click({ delay: 1_000 });
  await expect(panel.getByText(/^Every ([4-9]|\d\d) days$/)).toBeVisible();

  await page.goBack();
  await expect(panel.getByRole("radio", { name: /^Every \d+ days, 9 times$/ })).toBeChecked();
});

test("a task can count from the day it's ticked, and says when it comes back", async ({ page }) => {
  await goTo(page, "Garden");
  await rowOf(page, "Order seeds for spring").click();
  await expect(titleOf(page, "Order seeds for spring")).toBeVisible();
  await untilNothingMoves(page);
  const panel = await openRepeats(page, "Order seeds for spring");
  await panel.getByRole("button", { name: "Custom" }).click();
  await panel.getByRole("button", { name: "More weeks" }).click();

  await pickFrom(panel, "Counts from: its date", "The day it’s ticked");

  await expect(panel.getByText("Every 2 weeks after it’s ticked")).toBeVisible();
  await expect(panel.getByText(/^Ticked today, it comes back on \w{3} \d+ \w{3}/)).toBeVisible();
  await expect(panel.getByRole("group", { name: "On" })).toBeHidden();
});

test("one date of something that repeats, made an item of its own, isn't offered a repeat", {
  tag: oneViewport,
}, async ({ page }) => {
  await makeOwnItem(page, "Take the bins out", dayFromNow(7).iso, "Bins and the old sofa");
  await openAddressOf(page, "Bins and the old sofa");
  await untilNothingMoves(page);
  await tapIn(page, "Bins and the old sofa");
  await page.getByRole("button", { name: /^Date: / }).click();

  const fields = page.getByRole("dialog", { name: "Date" }).getByRole("tab");
  await expect(fields).toHaveText([/^Date/, /^Time/, /^Last day/]);
});

test("the menu of a page closes how it repeats, with the list that's open there, and changes nothing", async ({
  page,
}) => {
  await goTo(page, "Garden");
  await rowOf(page, "Order seeds for spring").click();
  await expect(titleOf(page, "Order seeds for spring")).toBeVisible();
  await untilNothingMoves(page);
  const panel = await openRepeats(page, "Order seeds for spring");
  await panel.getByRole("radio", { name: "Every day" }).click();
  await panel.getByRole("button", { name: "Custom" }).click();
  await panel.getByRole("button", { name: "Unit: day" }).click();

  await page.getByRole("button", { name: "More for this page" }).click();

  await expect(panel).toBeHidden();
  const menu = page.getByRole("group", { name: "This page" });
  await menu.getByRole("button", { name: /^Space: / }).click();
  await expect(page.getByRole("dialog", { name: "Space" })).toBeVisible();
  await page.getByRole("button", { name: /^Date: / }).click();
  await expect(panel.getByRole("tab", { name: "Repeats: Daily" })).toBeVisible();
});

test("an item's page is written in from its title down, and its mark gives it an icon", async ({
  page,
}, testInfo) => {
  await goTo(page, "Christmas");
  await rowOf(page, "Dinner menu").click();
  await expect(titleOf(page, "Dinner menu")).toBeVisible();
  await untilNothingMoves(page);
  await tapIn(page, "Dinner menu");
  await moveCaretTo(page, "end");
  await page.keyboard.type(" for six");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Ask about the wine.");
  await expect(titleOf(page, "Dinner menu for six")).toBeAttached();

  await page.getByRole("button", { name: "Change its icon" }).click();
  await page.getByRole("radio", { name: "Wine" }).first().click();
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "item-written");
  await stopTyping(page);
  await page.goBack();
  await expect(rowOf(page, "Dinner menu for six")).toBeVisible();
});

test(
  "an icon is found by typing, clear of a phone's keyboard",
  {
    tag: onlyPhone,
  },
  async ({ page }, testInfo) => {
    await openAddressOf(page, "Beds for next year");
    await expect(titleOf(page, "Beds for next year")).toBeVisible();
    await untilNothingMoves(page);
    await page.getByRole("button", { name: "Change its icon" }).tap();
    const panel = page.getByRole("dialog", { name: "Icon" });
    const field = panel.getByRole("textbox", { name: "Find an icon" });
    const keyboardTop = (page.viewportSize()?.height ?? 0) - keyboardHeight;
    await field.tap();
    await expect.poll(() => bottomOf(field)).toBeLessThan(keyboardTop);
    await showTouchKeyboard(page, keyboardHeight);
    await page.keyboard.type("zebra");
    await expect(panel.getByText("No icon for that")).toBeVisible();
    await field.fill("seed");
    const sprout = panel.getByRole("radio", { name: "Sprout" });
    await expect(sprout).toBeVisible();
    expect(await bottomOf(sprout)).toBeLessThan(keyboardTop);
    await untilNothingMoves(page);
    await saveScreenshot(page, testInfo, "icon-found");

    await page.keyboard.press("Enter");
    await expect(field).not.toBeFocused();
    await sprout.tap();
    await expect(panel).toBeHidden();
    await showTouchKeyboard(page, 0);
    await page.getByRole("button", { name: "Change its icon" }).tap();
    await expect(sprout.first()).toBeChecked();
  },
);

test("two people write in one document at once, and see each other's words and caret", async ({
  page,
  browser,
}, testInfo) => {
  const context = await browser.newContext(testInfo.project.use);
  const other = await context.newPage();
  await signIn(other, housemate);
  await expect(titleOf(other, "Today")).toBeVisible();
  await goTo(page, "Garden");
  await goTo(other, "Garden");

  await tapIn(page, "Nothing much");
  await moveCaretTo(page, "start");
  await page.keyboard.type("For now: ");
  await expect(other.getByText("For now: Nothing much")).toBeVisible();
  await expect(other.getByRole("img", { name: "you is writing here" })).toBeVisible();

  await other.getByRole("button", { name: "Add something" }).click();
  await Promise.all([
    page.keyboard.type("only the pots. ", { delay: 30 }),
    other.keyboard.type("Buy new gloves", { delay: 30 }),
  ]);
  await expect(page.getByText("Buy new gloves")).toBeVisible();
  await saveScreenshot(page, testInfo, "two-writing");
  await saveScreenshot(other, testInfo, "two-writing-other");
  await expect(other.getByText("For now: only the pots. Nothing much")).toBeVisible();
  await expect(await fieldOf(other, "Buy new gloves")).toBeFocused();
  await context.close();
});

test("someone goes on typing while a program adds a long list above their line, which stays put", {
  tag: oneViewport,
}, async ({ page }) => {
  const key = await connectProgram(page);
  await goTo(page, "Garden");
  await tapIn(page, "Nothing much");
  await moveCaretTo(page, "start");
  await page.keyboard.type("For now: ");
  await untilNothingMoves(page);
  const top = await topOf(await fieldOf(page, "For now: "));
  await addSeedsAbove(page, key, "Nothing much", 60);
  expect(await topOf(await fieldOf(page, "For now: "))).toBe(top);
  await untilNothingMoves(page);
  expect(await topOf(await fieldOf(page, "For now: "))).toBe(top);
  await page.keyboard.type("only the pots. ");
  await expect(await fieldOf(page, "For now: only the pots. Nothing much")).toBeFocused();
});

test("a line stays put on a page too short to scroll, whose room at its end goes on the way up", {
  tag: oneViewport,
}, async ({ page }) => {
  const key = await connectProgram(page);
  await goTo(page, "Garden");
  await tapIn(page, "Nothing much");
  await untilNothingMoves(page);
  const topOfLine = async () => topOf(await fieldOf(page, "Nothing much"));
  const top = await topOfLine();
  await addSeedsAbove(page, key, "Nothing much", 3);
  await stopTyping(page);
  await untilNothingMoves(page);
  expect(await topOfLine()).toBe(top);

  const { x, y } = await middleOf(titleOf(page, "Garden"));
  await page.mouse.move(x, y + top);
  await page.mouse.wheel(0, -500);
  await expect.poll(topOfLine).toBeGreaterThan(top);
  await untilNothingMoves(page);
  const topAtRest = await topOfLine();
  await page.mouse.wheel(0, 500);
  await untilNothingMoves(page);
  expect(await topOfLine()).toBe(topAtRest);
});

test("a line stays put while a done task above it is put away", {
  tag: oneViewport,
}, async ({ page }) => {
  const key = await connectProgram(page);
  await goTo(page, "Garden");
  await page.getByRole("button", { name: "More for this space" }).click();
  await page.getByRole("button", { name: "Hide done tasks" }).click();
  await page.keyboard.press("Escape");
  await tapIn(page, "Nothing much");
  await untilNothingMoves(page);
  const top = await topOf(await fieldOf(page, "Nothing much"));
  const [id] = await addSeedsAbove(page, key, "Nothing much", 3);
  expect((await callWith(page, key, "ItemService/Tick", { ids: [id] })).ok()).toBe(true);
  const done = page.getByRole("button", { name: "Untick Seed 0" });
  await expect(done).toBeVisible();
  await expect(done).toBeHidden({ timeout: 10_000 });
  const line = await fieldOf(page, "Nothing much");
  expect(await topOf(line)).toBe(top);
  await expect(line).toBeFocused();
});

test("typing goes on in a line while the connection drops and comes back", {
  tag: oneViewport,
}, async ({ page }) => {
  await goTo(page, "Garden");
  await tapIn(page, "Nothing much");
  await moveCaretTo(page, "end");
  await page.keyboard.type(" Or");
  await connection.goOffline();
  await page.keyboard.type(" the lemon");
  await connection.comeBack();
  await page.keyboard.type(" tree.");

  const field = await fieldOf(page, "Nothing much");
  await expect(field).toBeFocused();
  await expect(field).toHaveValue(/ Or the lemon tree\.$/);
  await stopTyping(page);
  await expect.poll(() => changesWaiting(page), { intervals: [100] }).toBe(0);
});

test("a line closes with its toolbar once offline for 10 seconds, and keeps its words", {
  tag: oneViewport,
}, async ({ page }) => {
  await goTo(page, "Garden");
  await tapIn(page, "Nothing much");
  await moveCaretTo(page, "end");
  await connection.goOffline();
  await page.keyboard.type(" Or the lemon tree.");
  await expect(await fieldOf(page, "Nothing much")).toBeFocused();

  const whyNot = page.getByRole("button", { name: "Why this can’t change now" }).first();
  await expect(whyNot).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("toolbar", { name: "Tools" })).toBeHidden();
  await whyNot.click();
  await expect(page.getByRole("status")).toContainText("You’re offline");
  await expect(page.getByText("except the pots. Or the lemon tree.")).toBeVisible();
  expect(await changesWaiting(page)).toBe(1);
  await connection.comeBack();
  await expect.poll(() => changesWaiting(page), { intervals: [100] }).toBe(0);
});

test("a space's name closes offline, while a new space can still get one", {
  tag: oneViewport,
}, async ({ page }) => {
  await goTo(page, "Garden");
  const name = page.getByRole("textbox", { name: "Name of this space" });
  await expect(name).toBeVisible();
  await connection.goOffline();
  await expect(name).toBeHidden({ timeout: 15_000 });
  await expect(titleOf(page, "Garden")).toBeVisible();

  await openMenu(page);
  await menuOf(page).getByRole("button", { name: "New space" }).click();
  await expect(name).toBeFocused();
  await page.keyboard.type("Attic");
  await page.keyboard.press("Enter");
  await connection.comeBack();
  await expect.poll(() => changesWaiting(page), { intervals: [100] }).toBe(0);
  await page.reload();
  await expect(titleOf(page, "Attic")).toBeVisible();
});

test("Escape closes the panel, then stops typing, then leaves the page", {
  tag: oneViewport,
}, async ({ page }) => {
  await rowOf(page, "Order the goose").click();
  await expect(titleOf(page, "Order the goose")).toBeVisible();
  await untilNothingMoves(page);
  await tapIn(page, "For six people");
  await page.getByRole("button", { name: "Type: Text" }).click();
  const panel = page.getByRole("dialog", { name: "Type" });
  await expect(panel).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  const tools = page.getByRole("toolbar", { name: "Tools" });
  await expect(tools).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(tools).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(titleOf(page, "Today")).toBeVisible();
});

test("a long document fills in, and goes on being quick to type in", {
  tag: oneViewport,
}, async ({ page }) => {
  await page.evaluate(() => {
    const sync = globalThis.foyerDocuments?.sync;
    const garden = [...(sync?.state.rows.item.values() ?? [])].find((it) => it.title === "Garden");
    const lines = Array.from({ length: 400 }, (_, index) => ({
      case: "lineCreate",
      value: {
        lineId: `01900000-0000-7000-8000-${String(index).padStart(12, "0")}`,
        parentId: garden?.id,
        position: `z${String(index).padStart(4, "0")}z`,
        kind: 1,
        text: `Seed number ${index}`,
        budgetKind: 0,
      },
    }));
    for (const line of lines) sync?.make(line as never);
  });
  await goTo(page, "Garden");
  const fields = page.getByRole("textbox");
  const linesDrawn = async () => (await valuesOf(fields)).length;
  await expect.poll(linesDrawn, { timeout: 15_000 }).toBeGreaterThan(400);
  await tapIn(page, "Nothing much");
  await moveCaretTo(page, "end");
  const started = Date.now();
  await page.keyboard.type("Fifty letters typed one after another, all at once");
  expect(Date.now() - started).toBeLessThan(2500);
});

async function openRepeats(page: Page, words: string): Promise<Locator> {
  await tapIn(page, words);
  await page.getByRole("button", { name: "Give it a date" }).click();
  const panel = page.getByRole("dialog", { name: "Date" });
  await panel.getByRole("tab", { name: "Repeats: Never" }).click();
  return panel;
}

async function makeOwnItem(page: Page, series: string, day: string, title: string) {
  const own = { itemId: newId(), title, position: "zz", when: { starts: day, ends: "" } };
  await page.evaluate(
    ({ series, day, own }) => {
      const sync = globalThis.foyerDocuments?.sync;
      const from = [...(sync?.state.rows.item.values() ?? [])].find((it) => it.title === series);
      const value = { ...own, parentId: from?.parentId, seriesId: from?.id, occurrence: day };
      sync?.make({ case: "itemCreate", value } as never);
    },
    { series, day, own },
  );
  await expect.poll(() => changesWaiting(page), { intervals: [100] }).toBe(0);
}

async function pickFrom(panel: Locator, choice: string, answer: string) {
  await panel.getByRole("button", { name: choice }).click();
  await panel.getByRole("option", { name: answer }).click();
}

async function countFocusMoves(page: Page): Promise<() => Promise<number>> {
  const moves = await page.evaluateHandle(() => {
    const seen = { count: 0 };
    for (const moved of ["focusin", "focusout"]) {
      document.addEventListener(moved, () => (seen.count += 1), true);
    }
    return seen;
  });
  return () => moves.evaluate(({ count }) => count);
}

async function writeEightLines(page: Page) {
  await goTo(page, "Christmas");
  await page.getByRole("button", { name: "Add something" }).click();
  await showTouchKeyboard(page, keyboardHeight);
  for (let line = 1; line <= 8; line++) {
    await page.keyboard.type(`Line ${line}`);
    await page.keyboard.press("Enter");
  }
}

async function addSeedsAbove(
  page: Page,
  key: string,
  words: string,
  count: number,
): Promise<string[]> {
  const before = await page.evaluate((words) => {
    const lines = globalThis.foyerDocuments?.sync.state.rows.line.values() ?? [];
    return [...lines].find(({ text }) => text.includes(words))?.id;
  }, words);
  const markdown = Array.from({ length: count }, (_, index) => `- [ ] Seed ${index}`).join("\n");
  const added = await callWith(page, key, "LineService/Add", { before, markdown });
  expect(added.ok()).toBe(true);
  await fieldOf(page, `Seed ${count - 1}`);
  const { rows }: { rows: { item: { id: string } }[] } = await added.json();
  return rows.map(({ item }) => item.id);
}

async function topOf(thing: Locator): Promise<number> {
  return (await thing.boundingBox())?.y ?? 0;
}

async function bottomOf(thing: Locator): Promise<number> {
  const box = await thing.boundingBox();
  return (box?.y ?? 0) + (box?.height ?? 0);
}

async function swipeToTheLeft(page: Page, thing: Locator) {
  const box = await thing.boundingBox();
  const [x, y] = [(box?.x ?? 0) + (box?.width ?? 0) - 40, (box?.y ?? 0) + 60];
  const session = await page.context().newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", by = 0) =>
    session.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: type === "touchEnd" ? [] : [{ x: x - by, y }],
    });
  await touch("touchStart");
  for (let by = 20; by <= 240; by += 20) await touch("touchMove", by);
  await touch("touchEnd");
}

async function turn(wheel: Locator, rows: number) {
  await wheel.focus();
  for (let row = 0; row < rows; row++) await wheel.press("ArrowUp");
}

async function wordsInMiddleOf(wheel: Locator) {
  await wheel.scrollIntoViewIfNeeded();
  return wheel.evaluate((element) => {
    const { left, top, width, height } = element.getBoundingClientRect();
    return document.elementFromPoint(left + width / 2, top + height / 2)?.textContent;
  });
}
