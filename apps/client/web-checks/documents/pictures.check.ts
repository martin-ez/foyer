import { expect, type Locator, type Page, test } from "@playwright/test";
import { saveScreenshot } from "../screenshot";
import { holdingFingerOn } from "./fingers";
import {
  bundleBuildTimeout,
  goTo,
  openNewApp,
  type PageConnection,
  titleOf,
  untilNothingMoves,
} from "./new-app";
import { addPictures, openedPicture, photosOf, picturesOn } from "./photos";

const [moss, clay, slate] = ["#7d9a63", "#a8694a", "#5d7488"];

let connection: PageConnection;

test.beforeEach(async ({ page }) => {
  test.setTimeout(bundleBuildTimeout + 60_000);
  connection = await openNewApp(page);
  await goTo(page, "Garden");
});

test("a picture is added by the mark on a new line, with a caption, and stays", async ({
  page,
}, testInfo) => {
  await addPictures(page, moss);
  await page.keyboard.type("The bed by the wall");
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "new-app-picture");
  await page.getByRole("button", { name: "Stop typing" }).click();

  await page.reload();
  const picture = page.getByRole("button", { name: "Open the picture “The bed by the wall”" });
  await picture.scrollIntoViewIfNeeded();
  await expect.poll(() => shownIn(page)).toBe(true);
});

test("a picture added without a connection shows at once, and is sent later", async ({
  page,
}, testInfo) => {
  const files = await photosOf(page, clay);
  await connection.goOffline();
  await page.getByRole("button", { name: "Add something" }).click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Add a picture" }).click();
  await (await chooser).setFiles(files);
  const waits = page.getByText("Waiting to send");
  await expect(waits).toBeVisible();
  await expect.poll(() => shownIn(page)).toBe(true);
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "new-app-picture-waits");

  await connection.comeBack();
  await expect(waits).toHaveCount(0);
  await page.getByRole("button", { name: "Stop typing" }).click();
  await page.reload();
  await expect(picturesOn(page)).toHaveCount(1);
  await expect.poll(() => shownIn(page)).toBe(true);
});

test("an opened picture turns to the others by a swipe, and a pull down puts it back", async ({
  page,
}, testInfo) => {
  await addPictures(page, moss, clay, slate);
  await picturesOn(page).first().click();
  const opened = openedPicture(page);
  await expect(opened).toBeFocused();
  await expect(opened.getByText("1 of 3")).toBeVisible();
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "new-app-picture-opened");

  const finger = await holdingFingerOn(page);
  const { width = 0, height = 0 } = page.viewportSize() ?? {};
  const middle = { x: width / 2, y: height / 2 };
  await finger.press(middle);
  await finger.drag({ x: middle.x - 140, y: middle.y + 10 });
  await finger.lift();
  await expect(opened.getByText("2 of 3")).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(opened.getByText("3 of 3")).toBeVisible();
  await untilNothingMoves(page);

  await finger.press(middle);
  await finger.drag({ x: middle.x + 5, y: middle.y + 160 });
  await finger.lift();
  await expect(opened).toHaveCount(0);
  await expect(titleOf(page, "Garden")).toBeAttached();
});

test("a swipe while the pictures still turn goes on to the one after", async ({ page }) => {
  await addPictures(page, moss, clay, slate);
  await picturesOn(page).first().click();
  await expect(openedPicture(page).getByText("1 of 3")).toBeVisible();
  await untilNothingMoves(page);
  const finger = await holdingFingerOn(page);
  const { width = 0, height = 0 } = page.viewportSize() ?? {};
  for (const _ of ["to the second", "to the third"]) {
    await finger.press({ x: width * 0.7, y: height / 2 });
    await finger.drag({ x: width * 0.7 - 100, y: height / 2 }, 64);
    await finger.lift();
  }
  await expect(openedPicture(page).getByText("3 of 3")).toBeVisible();
});

test("two taps enlarge an opened picture, and a trackpad's pinch does too", async ({ page }) => {
  await addPictures(page, moss);
  await page.getByRole("button", { name: "Stop typing" }).click();
  await picturesOn(page).click();
  const picture = openedPicture(page).getByRole("img", { name: "Picture" });
  await expect(picture).toBeVisible();
  await untilNothingMoves(page);
  const { x, y, width, height } = await boxOf(picture);
  const widthNow = async () => (await boxOf(picture)).width / width;

  await page.touchscreen.tap(x + width / 2, y + height / 2);
  await page.touchscreen.tap(x + width / 2, y + height / 2);
  await expect.poll(widthNow).toBeGreaterThan(2);
  await page.touchscreen.tap(x + width / 2, y + height / 2);
  await page.touchscreen.tap(x + width / 2, y + height / 2);
  await expect.poll(widthNow).toBe(1);

  await picture.dispatchEvent("wheel", { deltaY: -50, ctrlKey: true, bubbles: true });
  await expect.poll(widthNow).toBeGreaterThan(1.4);
});

test("a picture deleted while it's opened comes back with Undo", async ({ page }) => {
  await addPictures(page, moss, clay);
  await picturesOn(page).first().click();
  await openedPicture(page).getByRole("button", { name: "Delete the picture" }).click();
  await expect(openedPicture(page)).toHaveCount(0);
  await expect(picturesOn(page)).toHaveCount(1);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(picturesOn(page)).toHaveCount(2);
});

test("files dropped between two lines go there", async ({ page }) => {
  const [file] = await photosOf(page, slate);
  const row = page.getByRole("link", { name: "Order seeds for spring" }).first();
  const { x, y, height } = await boxOf(row);
  const files = await transferOf(page, file?.buffer);
  const at = { dataTransfer: files, clientX: x + 20, clientY: y + height };
  await row.dispatchEvent("dragover", at);
  await row.dispatchEvent("drop", at);
  await expect(picturesOn(page)).toHaveCount(1);
  await page.keyboard.type("Seeds");
  await page.getByRole("button", { name: "Stop typing" }).click();
  const picture = page.getByRole("button", { name: "Open the picture “Seeds”" });
  const next = page.getByRole("link", { name: "Beds for next year" }).first();
  const top = async (of: Locator) => (await boxOf(of)).y;
  expect(await top(picture)).toBeGreaterThan(await top(row));
  expect(await top(next)).toBeGreaterThan(await top(picture));
});

test("a pasted picture takes the place of an empty line", async ({ page }) => {
  const [file] = await photosOf(page, clay);
  await page.getByRole("button", { name: "Add something" }).click();
  const files = await transferOf(page, file?.buffer);
  await files.evaluate((clipboardData) => {
    const pasted = new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true });
    document.activeElement?.dispatchEvent(pasted);
  });
  await expect(picturesOn(page)).toHaveCount(1);
  await expect(page.getByRole("textbox", { name: "Caption" })).toBeFocused();
});

function transferOf(page: Page, photo = Buffer.alloc(0)) {
  return page.evaluateHandle((data) => {
    const bytes = Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0));
    const transfer = new DataTransfer();
    transfer.items.add(new File([bytes], "photo.jpg", { type: "image/jpeg" }));
    return transfer;
  }, photo.toString("base64"));
}

function shownIn(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const files = [...document.querySelectorAll("img")];
    return files.length > 0 && files.every((file) => file.complete && file.naturalWidth > 0);
  });
}

async function boxOf(of: Locator) {
  const box = await of.boundingBox();
  if (!box) throw new Error("It isn't on the page.");
  return box;
}
