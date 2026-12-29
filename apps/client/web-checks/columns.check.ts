import { expect, type Page, test } from "@playwright/test";
import {
  bundleBuildTimeout,
  dragByDots,
  goTo,
  menuOf,
  openApp,
  pageOf,
  rowOf,
  titleOf,
  untilNothingMoves,
} from "./app";
import { onlyWide } from "./browser";
import { saveScreenshot } from "./screenshot";
import { showTouchKeyboard } from "./touch-keyboard";

const [iPad, computer] = [
  { width: 1194, height: 834 },
  { width: 1440, height: 900 },
];

test.beforeEach(async ({ page }) => {
  test.setTimeout(bundleBuildTimeout + 30_000);
  await openApp(page);
});

test(
  "pages open side by side, and the levels that don't fit are blocks to go back up by",
  {
    tag: onlyWide,
  },
  async ({ page }, testInfo) => {
    await goTo(page, "Christmas");
    await openFrom(page, "Christmas", "Dinner menu");
    await openFrom(page, "Dinner menu", "Roast goose");
    await openFrom(page, "Roast goose", "Apple and sage stuffing");
    await expect.poll(() => columnsOf(page)).toEqual(["Roast goose", "Apple and sage stuffing"]);
    await saveScreenshot(page, testInfo, "levels");

    await page.getByRole("button", { name: "Go to Dinner menu" }).click();
    await expect.poll(() => columnsOf(page)).toEqual(["Dinner menu", "Roast goose"]);
    await page.goBack();
    await expect.poll(() => columnsOf(page)).toEqual(["Christmas", "Dinner menu"]);
    await page.getByRole("button", { name: "Close Dinner menu" }).click();
    await expect.poll(() => columnsOf(page)).toEqual(["Christmas"]);
  },
);

test("another row opens in the place of what was open beside", { tag: onlyWide }, async ({
  page,
}) => {
  await openFrom(page, "Today", "Order the goose");
  await openFrom(page, "Today", "Boiler service");
  await expect.poll(() => columnsOf(page)).toEqual(["Today", "Boiler service"]);
  await pageOf(page, "Boiler service").getByRole("link", { name: "House manual" }).tap();
  await expect.poll(() => columnsOf(page)).toEqual(["Boiler service", "House manual"]);
  await page.keyboard.press("Escape");
  await expect.poll(() => columnsOf(page)).toEqual(["Today", "Boiler service"]);
});

test(
  "the window's width says how many pages show, and all stay open",
  { tag: onlyWide },
  async ({ page }, testInfo) => {
    await page.setViewportSize(computer);
    await expect(page.getByRole("button", { name: "Open the menu" })).toBeHidden();
    await goTo(page, "Christmas");
    await openFrom(page, "Christmas", "Dinner menu");
    await openFrom(page, "Dinner menu", "Roast goose");
    const all = ["Christmas", "Dinner menu", "Roast goose"];
    await expect.poll(() => columnsOf(page)).toEqual(all);
    await saveScreenshot(page, testInfo, "three-columns");
    await page.setViewportSize(iPad);
    await expect.poll(() => columnsOf(page)).toEqual(all.slice(1));
    await page.setViewportSize({ width: 390, height: 780 });
    await expect(page.getByRole("button", { name: "Back to Dinner menu" }).first()).toBeVisible();
    await page.setViewportSize(computer);
    await expect.poll(() => columnsOf(page)).toEqual(all);
  },
);

test("a click with a mouse writes in a line and opens it beside, and Escape undoes one at a time", {
  tag: onlyWide,
}, async ({ page }) => {
  await goTo(page, "Garden");
  await rowOf(page, "Order seeds for spring").click({ position: { x: 60, y: 12 } });
  await expect(titleOf(page, "Order seeds for spring")).toBeVisible();
  await page.keyboard.press("End");
  await page.keyboard.type(" and summer");
  await expect(titleOf(page, "Order seeds for spring and summer")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("toolbar", { name: "Tools" })).toBeHidden();
  await expect(titleOf(page, "Order seeds for spring and summer")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect.poll(() => columnsOf(page)).toEqual(["Garden"]);
});

test("something is added to the page pressed last, also where there's nothing to press", {
  tag: onlyWide,
}, async ({ page }) => {
  await goTo(page, "Christmas");
  await openFrom(page, "Christmas", "Dinner menu");
  const { x = 0, y = 0, width = 0 } = (await pageOf(page, "Christmas").boundingBox()) ?? {};
  await page.touchscreen.tap(x + width / 2, y + 26);
  await page.getByRole("button", { name: "Add something" }).tap();
  const field = pageOf(page, "Christmas").getByRole("textbox").and(page.locator(":focus"));
  await expect(field).toBeVisible();
});

test("a message on the page beside leaves the line someone types where it is", {
  tag: onlyWide,
}, async ({ page }) => {
  await goTo(page, "Christmas");
  await openFrom(page, "Christmas", "Dinner menu");
  await pageOf(page, "Christmas").getByRole("button", { name: "Write at the end" }).click();
  for (let line = 1; line <= 14; line++) {
    await page.keyboard.type(`Line ${line}`);
    await page.keyboard.press("Enter");
  }
  await page.keyboard.type("Lametta");
  await page.keyboard.press("Shift+Home");
  await untilNothingMoves(page);
  const typed = page.locator("textarea:focus");
  const before = await typed.boundingBox();

  await page.getByRole("button", { name: "Link something" }).click();
  await expect(page.getByRole("status")).toContainText("Nothing is called");
  await untilNothingMoves(page);
  expect(await typed.boundingBox()).toEqual(before);
});

test(
  "a message on the page beside stays in sight over the keyboard, clear of the toolbar",
  { tag: onlyWide },
  async ({ page }, testInfo) => {
    await goTo(page, "Christmas");
    await openFrom(page, "Christmas", "Dinner menu");
    await pageOf(page, "Christmas").getByRole("button", { name: "Write at the end" }).tap();
    const keyboardHeight = 340;
    await showTouchKeyboard(page, keyboardHeight);
    await page.keyboard.type("Lametta");
    await page.keyboard.press("Shift+Home");
    await page.getByRole("button", { name: "Link something" }).tap();
    const message = page.getByRole("status").getByText("Nothing is called");
    await expect(message).toBeVisible();
    await untilNothingMoves(page);
    await saveScreenshot(page, testInfo, "message-over-keyboard");

    const { y = 0, height = 0 } = (await message.boundingBox()) ?? {};
    expect(y + height).toBeLessThan((page.viewportSize()?.height ?? 0) - keyboardHeight);
    const stop = page.getByRole("button", { name: "Stop typing" });
    await stop.click({ trial: true, timeout: 1000 });
  },
);

test(
  "a line dragged by its dots lands on the page beside, or in a space or on Today",
  {
    tag: onlyWide,
  },
  async ({ page }, testInfo) => {
    const says = page.getByRole("status");
    const undo = page.getByRole("button", { name: "Undo" });
    const shelf = "Clear a shelf in the fridge";
    await goTo(page, "Christmas");
    await openFrom(page, "Christmas", "Dinner menu");
    const goose = pageOf(page, "Dinner menu").getByRole("link", { name: "Roast goose" });
    await dragByDots(page, "Wrap the small presents", goose);
    await expect(
      page.getByText("“Wrap the small presents” is inside “Roast goose”"),
    ).toBeAttached();
    await expect(says).toBeEmpty();
    await page.keyboard.press("Control+z");
    await expect(rowOf(page, "Wrap the small presents")).toBeVisible();
    await openFrom(page, "Christmas", "Order the goose");

    const strip = menuOf(page);
    await dragByDots(page, shelf, strip.getByRole("button", { name: "Home" }), () =>
      saveScreenshot(page, testInfo, "dragged-to-a-space"),
    );
    await expect(says).toContainText(/“Clear a shelf.*” is in Home/);
    await undo.click();
    await expect(rowOf(page, shelf)).toBeVisible();
    await dragByDots(page, shelf, strip.getByRole("button", { name: "Today" }));
    await expect(page.getByText(/^“Clear a shelf.*” is on Today$/)).toBeAttached();
    await expect(says).toBeEmpty();
    await expect(rowOf(page, shelf)).toBeVisible();
  },
);

async function openFrom(page: Page, name: string, row: string) {
  await pageOf(page, name).getByRole("link", { name: row }).first().tap();
  await expect(titleOf(page, row)).toBeVisible();
  await untilNothingMoves(page);
}

function columnsOf(page: Page): Promise<(string | null)[]> {
  return page
    .getByRole("region")
    .evaluateAll((all) =>
      all
        .toSorted((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left)
        .map((column) => column.ariaLabel),
    );
}
