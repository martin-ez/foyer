import { expect, type Page } from "@playwright/test";
import { fingerOn, middleOf } from "../web-checks/moving";
import {
  bringPapersOut,
  expectOnFreshPage,
  freshPage,
  leaveCorner,
  openNotebookOf,
  paperButton,
  paperButtonShows,
  papers,
  putNotebookBack,
} from "../web-checks/notes";
import { choosePageTool } from "../web-checks/pages";
import { openHousehold, restingBoxOf, slide, test, untilStill } from "./motion";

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

test("narrows a note's text a square at a time under a finger", async ({ page, measure }) => {
  await page.getByRole("button", { name: "New note" }).click();
  await expectOnFreshPage(page);
  await choosePageTool(page, "Add text");
  await expect(page.getByText("Tap the page where the text goes.")).toBeVisible();
  const paper = await restingBoxOf(page, freshPage(page));
  await page.mouse.click(paper.x + paper.width / 2, paper.y + paper.height * 0.3);
  await page.keyboard.type("Bring seeds in labelled envelopes; there will be tables, and tea.");
  const handle = page.getByLabel("Width of the text");
  let from = { x: 0, y: 0 };
  let finger: Awaited<ReturnType<typeof fingerOn>> | null = null;
  await measure("narrows text a square at a time", {
    prepare: async () => {
      const wide = middleOf(await restingBoxOf(page, handle));
      await page.mouse.move(wide.x, wide.y);
      await page.mouse.down();
      await page.mouse.move(paper.x + paper.width, wide.y, { steps: 4 });
      await page.mouse.up();
      from = middleOf(await restingBoxOf(page, handle));
      finger = await fingerOn(page);
    },
    act: async () => {
      if (finger) await slide(page, finger, from, { x: from.x - paper.width / 3, y: from.y });
    },
    arrived: () =>
      expect
        .poll(async () => middleOf(await restingBoxOf(page, handle)).x)
        .toBeLessThan(from.x - 1),
  });
});
