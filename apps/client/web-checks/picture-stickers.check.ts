import { expect, test } from "@playwright/test";
import {
  blankSticker,
  doubleTapThePaper,
  dropOffThePage,
  expectOnFreshPage,
  freshPage,
  message,
  openNotebookOf,
  stickList,
} from "./notes";
import { dragPicture, openedPicture, shownStill, stickPicture } from "./pictures";
import { saveScreenshot } from "./screenshot";
import { saved } from "./sync-status";
import { bundleBuildTimeout, lyingStill, openSpaceOfItsOwn } from "./tasks";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 90_000);
});

test("sticks a picture picked from the file dialog on a note's page, sends it, opens it large, zooms, moves and puts it back, and peels it off", async ({
  page,
}, testInfo) => {
  const space = await openSpaceOfItsOwn(page);
  await openNotebookOf(page, space);
  await expectOnFreshPage(page);
  const sheet = freshPage(page);

  await doubleTapThePaper(page, sheet, { x: 0.5, y: 0.3 });
  await page.keyboard.type("Bean wigwam");
  await expect(stickList(page).getByRole("menuitem", { name: "An image…" })).toBeVisible();
  await saveScreenshot(page, testInfo, "picture-sticking");
  await page.keyboard.press("Escape");

  const sticker = await stickPicture(page, sheet, "Bean wigwam");
  await saved(page);
  await lyingStill(sticker);
  await saveScreenshot(page, testInfo, "picture-sticker");

  const thumbnail = page.waitForResponse(
    (response) => response.url().endsWith("/thumbnail") && response.status() === 200,
  );
  await page.reload();
  await openNotebookOf(page, space);
  await expect(sticker).toBeVisible();
  await thumbnail;

  const opened = openedPicture(page, "Bean wigwam");
  const picture = page.waitForResponse(
    (response) => response.url().endsWith("/picture") && response.status() === 200,
  );
  await sticker.click();
  await expect(opened).toBeVisible();
  await picture;
  await expect(opened.getByText(`${space} · `, { exact: false })).toBeVisible();
  await saveScreenshot(page, testInfo, "picture-opened");
  await page.keyboard.press("Escape");
  await expect(opened).toHaveCount(0);

  await sticker.click();
  await page.getByRole("button", { name: "Put the picture back" }).click();
  await expect(opened).toHaveCount(0);

  await sticker.click();
  await expect(opened).toBeVisible();
  const window = page.viewportSize();
  if (!window) throw new Error("No viewport");
  await page.mouse.click(window.width / 2, window.height - 8);
  await expect(opened).toHaveCount(0);

  await sticker.click();
  const whole = await shownStill(opened);
  await opened.getByRole("img").dblclick();
  const zoomed = await shownStill(opened);
  expect(zoomed.equals(whole)).toBe(false);
  await dragPicture(page, opened, { x: -60, y: -60 });
  expect((await shownStill(opened)).equals(zoomed)).toBe(false);
  await expect(opened).toBeVisible();
  await opened.getByRole("img").dblclick();
  expect((await shownStill(opened)).equals(whole)).toBe(true);
  await dragPicture(page, opened, { x: 0, y: window.height / 3 });
  await expect(opened).toHaveCount(0);

  await dropOffThePage(page, sheet, sticker);
  await expect(sticker).toHaveCount(0);
  await expect(message(page, "Bean wigwam is off this page")).toBeVisible();
  await saved(page);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(sticker).toBeVisible();
  await saved(page);
});

test("keeps the blank sticker when no picture is picked, and says so when the file picked can't be opened", async ({
  page,
}) => {
  const space = await openSpaceOfItsOwn(page);
  await openNotebookOf(page, space);
  await expectOnFreshPage(page);
  const sheet = freshPage(page);
  await doubleTapThePaper(page, sheet, { x: 0.5, y: 0.3 });
  await page.keyboard.type("Bean wigwam");
  const image = stickList(page).getByRole("menuitem", { name: "An image…", exact: true });

  let chooser = page.waitForEvent("filechooser");
  await image.click();
  await (await chooser).setFiles([]);
  await expect(blankSticker(page)).toHaveValue("Bean wigwam");

  chooser = page.waitForEvent("filechooser");
  await image.click();
  const notes = { name: "beans.jpg", mimeType: "image/jpeg", buffer: Buffer.from("Not a picture") };
  await (await chooser).setFiles(notes);
  await expect(message(page, "That picture couldn't be opened. Try another.")).toBeVisible();
  await expect(blankSticker(page)).toHaveValue("Bean wigwam");
});
