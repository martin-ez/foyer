import { expect, type Page } from "@playwright/test";
import { middleOf } from "../web-checks/moving";
import {
  blankSticker,
  bringPapersOut,
  expectOnFreshPage,
  freshPage,
  leaveCorner,
  openNotebookOf,
  paperButton,
  paperButtonShows,
  papers,
  putNotebookBack,
  stickList,
  stickOnNotebookPage,
} from "../web-checks/notes";
import { stickerOf } from "../web-checks/tasks";
import { test, untilStill } from "./measure";
import { openHousehold, restingBoxOf, spaces, tap } from "./motion";

test.beforeEach(async ({ page }) => {
  await openHousehold(page);
  await openNotebookOf(page, "House");
});

test.afterEach(async ({ page }) => {
  await putNotebookBack(page);
});

async function cornerAtRest(page: Page) {
  if ((await papers(page).count()) > 0) await leaveCorner(page);
  else await page.mouse.move(1, (page.viewportSize()?.height ?? 2) - 1);
  await expect.poll(() => paperButtonShows(page), { timeout: 5_000 }).toBe(0);
  const button = await restingBoxOf(page, paperButton(page));
  return {
    near: { x: button.x - button.width / 2, y: button.y + button.height / 2 },
    button: middleOf(button),
  };
}

test("shows a page's paper button as the pointer comes near its corner", async ({
  page,
  measure,
}) => {
  let near = { x: 0, y: 0 };
  await measure("shows the paper button near a page's corner", {
    prepare: async () => {
      ({ near } = await cornerAtRest(page));
    },
    act: () => page.mouse.move(near.x, near.y),
    arrived: () => expect.poll(() => paperButtonShows(page)).toBe(1),
  });
});

test("slides the papers out of a page's corner as the pointer comes onto its button", async ({
  page,
  measure,
}) => {
  let button = { x: 0, y: 0 };
  await measure("slides the papers out of a page's corner", {
    prepare: async () => {
      const corner = await cornerAtRest(page);
      button = corner.button;
      await page.mouse.move(corner.near.x, corner.near.y);
      await expect.poll(() => paperButtonShows(page)).toBe(1);
      await untilStill(page);
    },
    act: () => page.mouse.move(button.x, button.y),
    arrived: () => expect(papers(page)).toBeVisible(),
  });
});

test("prints a page's guides again as another paper is chosen", async ({ page, measure }) => {
  let at = { x: 0, y: 0 };
  let name = "";
  await measure("prints a page's new paper", {
    prepare: async () => {
      if ((await papers(page).count()) === 0) await bringPapersOut(page);
      name = name === "Grid" ? "Lined" : "Grid";
      at = await restingBoxOf(
        page,
        papers(page).getByRole("radio", { name: `${name} paper`, exact: true }),
      ).then(middleOf);
    },
    act: () => page.mouse.click(at.x, at.y),
    arrived: () =>
      expect(
        papers(page).getByRole("radio", { name: `${name} paper`, exact: true, checked: true }),
      ).toBeVisible(),
  });
});

test("narrows a note's text a square at a time as its edge is dragged", async ({
  page,
  measure,
}) => {
  await page.getByRole("button", { name: "New note" }).click();
  await expectOnFreshPage(page);
  const paper = await restingBoxOf(page, freshPage(page));
  await page.mouse.click(paper.x + paper.width / 2, paper.y + paper.height * 0.3);
  await expect(page.getByRole("textbox", { name: "Text" })).toBeFocused();
  await page.keyboard.type("Bring seeds in labelled envelopes; there will be tables, and tea.");
  const handle = page.getByLabel("Width of the text");
  let from = { x: 0, y: 0 };
  await measure("narrows text a square at a time", {
    prepare: async () => {
      const narrowed = middleOf(await restingBoxOf(page, handle));
      await page.mouse.move(narrowed.x, narrowed.y);
      await page.mouse.down();
      await page.mouse.move(paper.x + paper.width, narrowed.y, { steps: 4 });
      await page.mouse.up();
      from = middleOf(await restingBoxOf(page, handle));
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
    },
    act: async () => {
      for (let step = 1; step <= 12; step++) {
        await page.waitForTimeout(16);
        await page.mouse.move(from.x - (step * paper.width) / 36, from.y);
      }
      await page.mouse.up();
    },
    arrived: () =>
      expect
        .poll(async () => middleOf(await restingBoxOf(page, handle)).x)
        .toBeLessThan(from.x - 1),
  });
});

test("puts the caret at the margin of a notebook page's row where a finger taps its paper", async ({
  page,
  measure,
}) => {
  await page.getByRole("button", { name: "New note" }).click();
  await expectOnFreshPage(page);
  const caret = page.getByRole("textbox", { name: "Text" });
  let at = { x: 0, y: 0 };
  await measure("puts the caret where the paper is tapped", {
    prepare: async () => {
      if ((await caret.count()) > 0) await page.keyboard.press("Escape");
      await expect(caret).toHaveCount(0);
      const paper = await restingBoxOf(page, freshPage(page));
      at = { x: paper.x + paper.width / 2, y: paper.y + paper.height * 0.4 };
    },
    act: () => tap(page, at),
    arrived: () => expect(caret).toBeFocused(),
  });
});

async function doubleTap(page: Page, at: { x: number; y: number }) {
  await tap(page, at);
  await tap(page, at);
}

async function noBlankSticker(page: Page) {
  if ((await blankSticker(page).count()) > 0) await page.keyboard.press("Escape");
  await expect(blankSticker(page)).toHaveCount(0);
}

test("lands a blank sticker where a finger double taps a notebook page's paper and unrolls the list under it", async ({
  page,
  measure,
}) => {
  await page.getByRole("button", { name: "New note" }).click();
  await expectOnFreshPage(page);
  let at = { x: 0, y: 0 };
  await measure("lands a blank sticker and unrolls its list", {
    prepare: async () => {
      await noBlankSticker(page);
      const paper = await restingBoxOf(page, freshPage(page));
      at = { x: paper.x + paper.width / 2, y: paper.y + paper.height * 0.3 };
    },
    act: () => doubleTap(page, at),
    arrived: () => expect(stickList(page)).toBeVisible(),
  });
  await noBlankSticker(page);
});

test("rolls the list up into a blank sticker and fades it as it's dropped", async ({
  page,
  measure,
}) => {
  await page.getByRole("button", { name: "New note" }).click();
  await expectOnFreshPage(page);
  await measure("rolls up and fades a dropped blank sticker", {
    prepare: async () => {
      await noBlankSticker(page);
      const paper = await restingBoxOf(page, freshPage(page));
      await doubleTap(page, { x: paper.x + paper.width / 2, y: paper.y + paper.height * 0.3 });
      await expect(stickList(page)).toBeVisible();
      await untilStill(page);
    },
    act: () => page.keyboard.press("Escape"),
    arrived: () => expect(blankSticker(page)).toHaveCount(0),
  });
});

test("carries a sticker across a notebook page and lands it where it's let go", async ({
  page,
  measure,
}) => {
  await page.getByRole("button", { name: "New note" }).click();
  await expectOnFreshPage(page);
  const title = spaces.House[5];
  await stickOnNotebookPage(page, freshPage(page), title, undefined, { x: 0.5, y: 0.4 });
  const sticker = stickerOf(page, title);
  let from = { x: 0, y: 0 };
  let by = 0;
  await measure("carries a sticker across a notebook page", {
    prepare: async () => {
      const paper = await restingBoxOf(page, freshPage(page));
      from = middleOf(await restingBoxOf(page, sticker));
      by = (from.y < paper.y + paper.height / 2 ? 1 : -1) * paper.height * 0.2;
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
    },
    act: async () => {
      for (let step = 1; step <= 12; step++) {
        await page.waitForTimeout(16);
        await page.mouse.move(from.x, from.y + (by * step) / 12);
      }
      await page.mouse.up();
    },
    arrived: () =>
      expect
        .poll(async () => Math.abs(middleOf(await restingBoxOf(page, sticker)).y - from.y))
        .toBeGreaterThan(Math.abs(by) / 2),
  });
});

test("peels a sticker off a notebook page as it's let go on the desk", async ({
  page,
  measure,
}) => {
  await page.getByRole("button", { name: "New note" }).click();
  await expectOnFreshPage(page);
  const title = spaces.House[4];
  const sticker = stickerOf(page, title);
  let from = { x: 0, y: 0 };
  let desk = 0;
  await measure("peels a sticker off a notebook page", {
    prepare: async () => {
      if ((await sticker.count()) === 0) await stickOnNotebookPage(page, freshPage(page), title);
      desk = (await restingBoxOf(page, freshPage(page))).x;
      from = middleOf(await restingBoxOf(page, sticker));
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
    },
    act: async () => {
      for (let step = 1; step <= 12; step++) {
        await page.waitForTimeout(16);
        await page.mouse.move(from.x - ((from.x - desk - 4) * step) / 12, from.y);
      }
      await page.mouse.up();
    },
    arrived: () => expect(sticker).toHaveCount(0),
  });
});
