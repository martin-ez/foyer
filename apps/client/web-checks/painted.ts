import { expect, type Page } from "@playwright/test";
import { edgesOf } from "./app";

/** How far apart two pictures of paint, from 0 to 255, look like different ones. A device without a
 *  GPU may paint the same picture more or less sharply. */
export const visible = 10;

const longestToPaint = 20_000;

type Part = { width?: number; height?: number };

/** A picture of the top of the page someone is on, or of a part of it from its left. */
export async function topOf(page: Page, { width, height = 80 }: Part = {}): Promise<string> {
  const { left, right } = await edgesOf(page);
  const clip = { x: left, y: 0, width: width ?? right - left, height };
  return (await page.screenshot({ clip })).toString("base64");
}

/** Waits until there's paint wherever the page has room for it. */
export async function untilPainted(page: Page) {
  const isAllPainted = () => {
    const canvases = [...document.querySelectorAll("canvas")];
    const isPainted = (canvas: HTMLCanvasElement) => {
      const blank = document.createElement("canvas");
      blank.width = canvas.width;
      blank.height = canvas.height;
      return canvas.toDataURL() !== blank.toDataURL();
    };
    return canvases.length > 0 && canvases.every(isPainted);
  };
  await page.waitForFunction(isAllPainted, undefined, { timeout: longestToPaint });
}

/** Waits until the grain of the paper is as sharp as the screen, in place of what Foyer opens with. */
export async function untilGrainIsSharp(page: Page) {
  await page.waitForFunction(() =>
    document.documentElement.style.getPropertyValue("--paper-grain"),
  );
}

/** The same picture as `topOf`, once there's paint and it has stopped changing. */
export async function stillTopOf(page: Page, part?: Part): Promise<string> {
  await untilPainted(page);
  let top = await topOf(page, part);
  await expect
    .poll(
      async () => {
        const before = top;
        top = await topOf(page, part);
        return top === before;
      },
      { intervals: [600] },
    )
    .toBe(true);
  return top;
}

/** How far the top of the page is from an earlier picture of it, from 0 to 255, where they differ
 *  the most, however sharp each of them is. */
export async function apartFrom(page: Page, before: string, part?: Part): Promise<number> {
  return apart(page, before, await topOf(page, part));
}

/** How far two pictures of the same size are from each other, as `apartFrom` says. */
export async function apart(page: Page, one: string, other: string): Promise<number> {
  return page.evaluate(
    async (tops) => {
      const [width, height] = [48, 4];
      const looks = await Promise.all(
        tops.map(async (top) => {
          const picture = new Image();
          picture.src = `data:image/png;base64,${top}`;
          await picture.decode();
          const context = new OffscreenCanvas(width, height).getContext("2d");
          if (!context) return [];
          context.imageSmoothingQuality = "high";
          context.drawImage(picture, 0, 0, width, height);
          return [...context.getImageData(0, 0, width, height).data];
        }),
      );
      const [was = [], is = []] = looks;
      return Math.max(...is.map((channel, at) => Math.abs(channel - (was[at] ?? 0))));
    },
    [one, other],
  );
}
