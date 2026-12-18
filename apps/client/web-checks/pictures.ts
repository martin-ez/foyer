import { expect, type Locator, type Page } from "@playwright/test";
import { doubleTapThePaper, stickList } from "./notes";

/** A photo of a few canes in a garden bed, larger than the household keeps, as a JPEG. */
async function gardenPhoto(page: Page): Promise<Buffer> {
  const url = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 2400;
    canvas.height = 1800;
    const drawing = canvas.getContext("2d");
    if (!drawing) throw new Error("No canvas");
    drawing.fillStyle = "#bfd3de";
    drawing.fillRect(0, 0, 2400, 1000);
    drawing.fillStyle = "#86a35c";
    drawing.fillRect(0, 1000, 2400, 800);
    drawing.strokeStyle = "#8e7354";
    drawing.lineWidth = 18;
    for (const foot of [800, 1200, 1600]) {
      drawing.beginPath();
      drawing.moveTo(foot, 1500);
      drawing.lineTo(1200, 400);
      drawing.stroke();
    }
    return canvas.toDataURL("image/jpeg", 0.9);
  });
  return Buffer.from(url.slice(url.indexOf(",") + 1), "base64");
}

/** Sticks a photo picked from the file dialog on the open notebook page `sheet` with a blank
 *  sticker `at` a share of its width and height, captioned `caption`, and returns its sticker. */
export async function stickPicture(
  page: Page,
  sheet: Locator,
  caption: string,
  at = { x: 0.5, y: 0.3 },
): Promise<Locator> {
  const photo = await gardenPhoto(page);
  await doubleTapThePaper(page, sheet, at);
  await page.keyboard.type(caption);
  const chooser = page.waitForEvent("filechooser");
  await stickList(page).getByRole("menuitem", { name: "An image…", exact: true }).click();
  await (await chooser).setFiles({ name: "beans.jpg", mimeType: "image/jpeg", buffer: photo });
  const sticker = pictureSticker(page, caption);
  await expect(sticker).toBeVisible();
  return sticker;
}

/** The sticker of the picture captioned `caption`, once it's sent. */
export function pictureSticker(page: Page, caption: string): Locator {
  return page.getByRole("button", { name: `Picture: ${caption}`, exact: true });
}

/** The picture captioned `caption` opened large over everything. */
export function openedPicture(page: Page, caption: string): Locator {
  return page.getByRole("dialog", { name: `${caption}, the picture opened`, exact: true });
}
