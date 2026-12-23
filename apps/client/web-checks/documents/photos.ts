import { expect, type Locator, type Page } from "@playwright/test";

/** Files to add as pictures, as a phone's camera makes them, one of each colour. */
export async function photosOf(page: Page, ...colours: string[]) {
  const urls = await page.evaluate((colours) => {
    const [width, height] = [2400, 1800];
    return colours.map((colour) => {
      const canvas = Object.assign(document.createElement("canvas"), { width, height });
      const drawing = canvas.getContext("2d");
      if (!drawing) throw new Error("There's no canvas.");
      drawing.fillStyle = "#c9d8de";
      drawing.fillRect(0, 0, width, height);
      drawing.fillStyle = colour;
      drawing.fillRect(0, height * 0.6, width, height * 0.4);
      for (let hill = 0; hill < 6; hill++) {
        drawing.beginPath();
        drawing.arc(hill * 480, height * 0.68, 320, 0, Math.PI * 2);
        drawing.fill();
      }
      return canvas.toDataURL("image/jpeg", 0.9);
    });
  }, colours);
  return urls.map((url, index) => ({
    name: `photo-${index + 1}.jpg`,
    mimeType: "image/jpeg",
    buffer: Buffer.from(url.slice(url.indexOf(",") + 1), "base64"),
  }));
}

/** Adds pictures at the end of the document someone is on, by the mark on a new line, and waits
 *  until the household has them. */
export async function addPictures(page: Page, ...colours: string[]) {
  const files = await photosOf(page, ...colours);
  const before = await picturesOn(page).count();
  await page.getByRole("button", { name: "Add something" }).click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Add a picture" }).click();
  await (await chooser).setFiles(files);
  await expect(picturesOn(page)).toHaveCount(before + files.length);
  const unsent = () =>
    page.evaluate(() => globalThis.foyerDocuments?.sync.state.pictures.size ?? null);
  await expect.poll(unsent).toBe(0);
}

/** The pictures on the page someone is on. A tap on one opens it large. */
export function picturesOn(page: Page): Locator {
  return page.locator('[aria-label^="Open the picture"]:not([role="toolbar"] *, [inert] *)');
}

/** The picture that's opened large, with what's around it. */
export function openedPicture(page: Page): Locator {
  return page.getByRole("dialog", { name: "Picture" });
}
