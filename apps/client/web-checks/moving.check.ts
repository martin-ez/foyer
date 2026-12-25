import { expect, type Locator, type Page, test } from "@playwright/test";
import {
  bundleBuildTimeout,
  closeMenuOf,
  fingerOn,
  goTo,
  hasColumns,
  menuOf,
  middleOf,
  openAddress,
  openApp,
  openMenu,
  pageOf,
  reopenWithTextOf,
  rowOf,
  titleOf,
  untilNothingMoves,
  wayBackFrom,
} from "./app";
import { oneViewport, onlyPhone } from "./browser";
import { dayFromNow } from "./days";
import { saveScreenshot } from "./screenshot";

test.beforeEach(async ({ page }) => {
  test.setTimeout(bundleBuildTimeout + 30_000);
  await openApp(page);
});

test("an item opens from its row, and Back returns to the same line and place", async ({
  page,
}, testInfo) => {
  const row = rowOf(page, "Ask the insurance company");
  await row.scrollIntoViewIfNeeded();
  await untilNothingMoves(page);
  const before = await row.boundingBox();

  await row.tap();
  await expect(titleOf(page, "Ask the insurance company")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1, name: /^Ask the insurance/ })).toBeVisible();
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "item");

  await wayBackFrom(page, "Ask the insurance company", "Today").click();
  await expect(titleOf(page, "Today")).toBeVisible();
  await untilNothingMoves(page);
  expect(await row.boundingBox()).toEqual(before);
});

test("an item grows out of its row wherever it's opened from, its name always in sight", {
  tag: onlyPhone,
}, async ({ page }) => {
  await expectToGrowFromRow(page, "Order the goose", rowOf(page, "Order the goose"));

  await page.goBack();
  await expect(titleOf(page, "Today")).toBeVisible();
  await goTo(page, "Christmas");
  await expectToGrowFromRow(page, "Order the goose", rowOf(page, "Order the goose"));

  await openAddress(page, dayFromNow(0).iso);
  await expect(titleOf(page, dayFromNow(0).title)).toBeVisible();
  await expectToGrowFromRow(page, "Boiler service", rowOf(page, "Boiler service"));

  const birthday = dayFromNow(6);
  await openAddress(page, birthday.iso);
  await expect(titleOf(page, birthday.title)).toBeVisible();
  await expectToGrowFromRow(page, "Grandpa’s birthday", rowOf(page, "Grandpa’s birthday"));
});

test("the phone's status bar changes colour with the page that opens, never all at once", {
  tag: onlyPhone,
}, async ({ page }) => {
  await untilNothingMoves(page);
  const opening = page.evaluate(statusBarAtEachFrame, 1000);
  await rowOf(page, "Order the goose").tap();
  expectToFade(await opening);

  await untilNothingMoves(page);
  const goingBack = page.evaluate(statusBarAtEachFrame, 1000);
  await page.goBack();
  expectToFade(await goingBack);
});

test("the phone's status bar changes colour at once for someone who asked for less motion", {
  tag: onlyPhone,
}, async ({ page }) => {
  await untilNothingMoves(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const opening = page.evaluate(statusBarAtEachFrame, 1000);
  await rowOf(page, "Order the goose").tap();
  const colours = new Set((await opening).map(String));
  expect(colours.size).toBe(2);
});

test("a move turns back from where it is when someone changes their mind", async ({ page }) => {
  await rowOf(page, "Order the goose").tap();
  await page.keyboard.press("Escape");
  await expect(titleOf(page, "Today")).toBeVisible();
  await expect(page).toHaveURL(/\/today$/);
  await untilNothingMoves(page);
  await expect(rowOf(page, "Order the goose")).toBeInViewport();
});

test(
  "the names above go back to each page, and fold when they don't fit",
  {
    tag: onlyPhone,
  },
  async ({ page }, testInfo) => {
    await goTo(page, "Christmas");
    for (const name of ["Dinner menu", "Roast goose", "Apple and sage stuffing"]) {
      await rowOf(page, name).tap();
      await expect(titleOf(page, name)).toBeVisible();
      await untilNothingMoves(page);
    }
    await rowOf(page, "What we still need").tap();
    await expect(titleOf(page, "What we still need")).toBeVisible();
    await untilNothingMoves(page);

    const above = page.getByRole("navigation", { name: "Pages above" });
    await above.getByRole("button", { name: "Pages between" }).click();
    await saveScreenshot(page, testInfo, "pages-between");
    await page
      .getByRole("navigation", { name: "Pages between" })
      .getByRole("button", { name: "Dinner menu" })
      .click();
    await expect(titleOf(page, "Dinner menu")).toBeVisible();
    await untilNothingMoves(page);
    await above.getByRole("button", { name: "Back to Christmas" }).click();
    await expect(titleOf(page, "Christmas")).toBeVisible();
    await expect(page).toHaveURL(/\/[0-9a-f-]{36}$/);
  },
);

test("a link slides to where it leads, and names only the page it's on above", {
  tag: onlyPhone,
}, async ({ page }) => {
  await rowOf(page, "Boiler service").tap();
  await expect(titleOf(page, "Boiler service")).toBeVisible();
  await untilNothingMoves(page);
  await page.getByRole("link", { name: "House manual" }).click();
  await expect(titleOf(page, "House manual")).toBeVisible();
  const above = page.getByRole("navigation", { name: "Pages above" });
  await expect(above.getByRole("button")).toHaveText(["Boiler service"]);
  await above.getByRole("button").click();
  await expect(titleOf(page, "Boiler service")).toBeVisible();
});

test("the title moves to the bar as the page scrolls, and a tap there goes to the top", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: page.viewportSize()?.width ?? 400, height: 500 });
  await goTo(page, "Christmas");
  await page.mouse.move(200, 400);
  await page.mouse.wheel(0, 300);
  const toTop = page.getByRole("button", { name: "Christmas, to the top" });
  await expect(toTop).toBeVisible();
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "scrolled");

  await toTop.click();
  await expect(titleOf(page, "Christmas")).toBeInViewport({ ratio: 1 });
});

test("the menu opens with the page's edge in view, and closes with Escape, Back or a tap", async ({
  page,
}, testInfo) => {
  await openMenu(page);
  await untilNothingMoves(page);
  await saveScreenshot(page, testInfo, "menu");
  await expect(menuOf(page).getByRole("button", { name: "Today" })).toHaveAttribute(
    "aria-current",
    "page",
  );

  await page.getByRole("button", { name: "Close the menu" }).click();
  await expect(closeMenuOf(page)).toBeHidden();
  await openMenu(page);
  await page.keyboard.press("Escape");
  await expect(closeMenuOf(page)).toBeHidden();
  await openMenu(page);
  await page.goBack();
  await expect(closeMenuOf(page)).toBeHidden();
  await expect(titleOf(page, "Today")).toBeVisible();
});

test("with a keyboard, Enter opens an item and Escape comes back to its row", async ({ page }) => {
  const row = rowOf(page, "Order the goose");
  await row.focus();
  await page.keyboard.press("Enter");
  const title = titleOf(page, "Order the goose");
  await expect(title).toBeVisible();
  await expect(hasColumns(page) ? row : title).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(title).toHaveCount(0);
  await expect(row).toBeFocused();
});

test("an item's page leads to the space it's in", { tag: oneViewport }, async ({ page }) => {
  await rowOf(page, "Order the goose").tap();
  await expect(titleOf(page, "Order the goose")).toBeVisible();
  await pageOf(page, "Order the goose").getByRole("button", { name: "Christmas" }).click();
  await expect(titleOf(page, "Christmas")).toBeVisible();
  await page.goBack();
  await expect(titleOf(page, "Order the goose")).toBeVisible();
});

test("a swipe from the left edge goes back, and opens the menu on a place", {
  tag: onlyPhone,
}, async ({ page }) => {
  await rowOf(page, "Order the goose").tap();
  await expect(titleOf(page, "Order the goose")).toBeVisible();
  await untilNothingMoves(page);

  await swipeSlowly(page, 5, 60);
  await expect(titleOf(page, "Order the goose")).toBeVisible();
  await swipeSlowly(page, 5, 300);
  await expect(titleOf(page, "Today")).toBeVisible();
  await untilNothingMoves(page);
  await swipeSlowly(page, 5, 300);
  await expect(menuOf(page)).toBeVisible();
  await swipeSlowly(page, 320, 40);
  await expect(closeMenuOf(page)).toBeHidden();
});

test("a swipe that opens the menu lets go of the page of the row it started on", {
  tag: onlyPhone,
}, async ({ page }) => {
  await untilNothingMoves(page);
  const drawn = titleInSightOrNotOf(page, "Boiler service");
  const { y } = await middleOf(rowOf(page, "Boiler service"));
  const finger = await fingerOn(page);

  await finger.down(20, y);
  await expect(drawn).toHaveCount(1);
  await finger.slideTo(300, y);
  await finger.up();
  await expect(closeMenuOf(page)).toBeVisible();
  await expect(drawn).toHaveCount(0);
});

test("a scroll lets go of the page of the row it started on, which still opens with a tap", {
  tag: onlyPhone,
}, async ({ page }) => {
  await goTo(page, "Christmas");
  await untilNothingMoves(page);
  const row = rowOf(page, "Wrap the small presents");
  const drawn = titleInSightOrNotOf(page, "Wrap the small presents");
  const { x, y } = await middleOf(row);
  const finger = await fingerOn(page);

  await finger.down(x, y);
  await expect(drawn).toHaveCount(1);
  await finger.slideTo(x, y - 200);
  await finger.up();
  expect((await middleOf(row)).y).toBeLessThan(y - 100);
  await expect(drawn).toHaveCount(0);

  await row.tap();
  await expect(titleOf(page, "Wrap the small presents")).toBeVisible();
});

test("a page someone starts to pull back stays under their finger", { tag: onlyPhone }, async ({
  page,
}) => {
  await rowOf(page, "Order the goose").tap();
  const title = titleOf(page, "Order the goose");
  await expect(title).toBeVisible();
  await untilNothingMoves(page);
  const rests = await title.boundingBox();

  const finger = await fingerOn(page);
  await finger.down(5, 420);
  await finger.moveTo(16, 420);
  await page.waitForTimeout(80);

  const now = await title.boundingBox();
  expect(Math.abs((now?.y ?? 0) - (rests?.y ?? 0))).toBeLessThan(12);
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  await finger.up();
  await expect(title).toBeVisible();
});

test("moves are instant for someone who asked for less motion", {
  tag: oneViewport,
}, async ({ page }) => {
  await untilNothingMoves(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await rowOf(page, "Order the goose").tap();
  await expect(titleOf(page, "Order the goose")).toBeVisible();
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
});

test("everything grows with the text someone set", async ({ page }, testInfo) => {
  const usual = await sizesOf(page);
  await reopenWithTextOf(page, 24, "Today");
  await saveScreenshot(page, testInfo, "large-text");
  const large = await sizesOf(page);
  for (const [name, size] of Object.entries(usual)) expect(large[name], name).toBeGreaterThan(size);
});

test(
  "in the largest text, an item still says when it is, how often and where",
  {
    tag: onlyPhone,
  },
  async ({ page }, testInfo) => {
    await reopenWithTextOf(page, 32, "Today");
    await rowOf(page, "Boiler service").tap();
    await expect(titleOf(page, "Boiler service")).toBeVisible();
    await untilNothingMoves(page);
    await saveScreenshot(page, testInfo, "largest-text-item");
    const when = page.getByRole("button", {
      name: "Today, 10:00 to 11:00 · every year",
      exact: true,
    });
    await expect(when).toBeInViewport({ ratio: 1 });

    await wayBackFrom(page, "Boiler service", "Today").click();
    await openMenu(page);
    await menuOf(page).getByRole("button", { name: "Search" }).click();
    const search = page.getByRole("dialog", { name: "Search" });
    await search.getByRole("textbox").fill("boiler");
    const found = search.getByRole("link", { name: /^Boiler service/ });
    await expect(found).toHaveAccessibleName("Boiler service Home · Today, 10:00 · every year");
  },
);

async function expectToGrowFromRow(page: Page, name: string, row: Locator) {
  await row.scrollIntoViewIfNeeded();
  await untilNothingMoves(page);
  const watching = page.evaluate(seenAtEachFrameOfTheNextMove, name);
  await row.tap();
  const seen = await watching;

  expect(Math.min(...seen.map(({ shown }) => shown))).toBeGreaterThan(0.6);
  const tops = seen.map(({ top }) => Math.round(top));
  expect(tops).toEqual([...tops].sort((a, b) => b - a));
  expect(tops.at(-1)).toBeLessThan(tops[0] ?? 0);
}

function expectToFade(colours: number[][]) {
  const apart = (one: number[] = [], other: number[] = []) =>
    Math.max(...one.map((channel, index) => Math.abs(channel - (other[index] ?? 0))));
  const whole = apart(colours[0], colours.at(-1));
  expect(whole).toBeGreaterThan(20);
  const steps = colours.slice(1).map((colour, index) => apart(colours[index], colour));
  expect(Math.max(...steps)).toBeLessThan(whole / 2);
}

async function sizesOf(page: Page): Promise<Record<string, number>> {
  const things = {
    title: titleOf(page, "Today"),
    row: rowOf(page, "Order the goose"),
    button: page.getByRole("button", { name: "Add something", exact: true }),
  };
  const sizes = Object.entries(things).map(async ([name, thing]) => {
    return [name, (await thing.boundingBox())?.height ?? 0] as const;
  });
  return Object.fromEntries(await Promise.all(sizes));
}

function titleInSightOrNotOf(page: Page, name: string): Locator {
  return page
    .getByRole("heading", { level: 1, includeHidden: true })
    .filter({ has: page.getByText(name, { exact: true }) });
}

async function swipeSlowly(page: Page, from: number, to: number) {
  const finger = await fingerOn(page);
  await finger.down(from, 420);
  await finger.slideTo(to, 420);
  await finger.up();
}

function statusBarAtEachFrame(milliseconds: number): Promise<number[][]> {
  const context = new OffscreenCanvas(1, 1).getContext("2d");
  const statusBar = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  const colours: number[][] = [];
  const until = performance.now() + milliseconds;
  return new Promise((resolve) => {
    const look = () => {
      if (!context || !statusBar || performance.now() > until) return resolve(colours);
      context.fillStyle = statusBar.content;
      context.fillRect(0, 0, 1, 1);
      colours.push([...context.getImageData(0, 0, 1, 1).data.slice(0, 3)]);
      requestAnimationFrame(look);
    };
    look();
  });
}

function seenAtEachFrameOfTheNextMove(name: string): Promise<{ top: number; shown: number }[]> {
  return new Promise((resolve) => {
    const seen: { top: number; shown: number }[] = [];
    const look = () => {
      const moving = document.getAnimations().length > 0;
      if (!moving && seen.length > 0) return resolve(seen);
      if (moving) {
        const drawn = [...document.querySelectorAll<HTMLElement>("[dir]")]
          .filter((words) => words.textContent === name && !words.closest("[inert]"))
          .map((words) => ({ top: words.getBoundingClientRect().top, shown: shownOf(words) }));
        const all = drawn.reduce((sum, { shown }) => sum + shown, 0);
        const top = drawn.reduce((sum, each) => sum + (each.top * each.shown) / all, 0);
        const hidden = drawn.reduce((left, { shown }) => left * (1 - shown), 1);
        seen.push({ top, shown: 1 - hidden });
      }
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);

    function shownOf(words: HTMLElement): number {
      let shown = 1;
      let { top, bottom } = words.getBoundingClientRect();
      const height = bottom - top;
      for (let at: HTMLElement | null = words; at; at = at.parentElement) {
        const { opacity, visibility, overflowY } = getComputedStyle(at);
        if (visibility === "hidden") return 0;
        shown *= Number(opacity);
        if (overflowY === "visible") continue;
        const clip = at.getBoundingClientRect();
        top = Math.max(top, clip.top);
        bottom = Math.min(bottom, clip.bottom);
      }
      return bottom - top > height / 2 ? shown : 0;
    }
  });
}
