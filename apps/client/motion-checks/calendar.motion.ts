import { expect, type Page } from "@playwright/test";
import {
  backToToday,
  columnInView,
  dayLabel,
  describeWeekday,
  layPaper,
  paperPile,
  show,
  weekdayDateInBrowser,
} from "../web-checks/calendar-pages";
import { penOn } from "../web-checks/ink";
import { fingerOn, onPhone } from "../web-checks/moving";
import { describeDayInBrowser, describeMonthInBrowser } from "../web-checks/pages";
import {
  boxOf,
  closeItem,
  drag,
  openDetails,
  openFromList,
  pickTaskWhen,
  stickerOf,
  viewTitle,
} from "../web-checks/tasks";
import { sizeOf, test, untilStill } from "./measure";
import {
  captureTasks,
  inView,
  openHousehold,
  restingBoxOf,
  restingMiddleOf,
  slide,
  tap,
} from "./motion";

test.beforeEach(async ({ page }) => {
  await openHousehold(page);
  await inView(page, "Calendar");
  await backToToday(page);
});

async function showOnly(page: Page, span: "Day" | "Week") {
  const putBack = page.getByRole("button", { name: "Put them back", exact: true });
  if (await putBack.isVisible()) await putBack.click();
  await show(page, span);
  if (!onPhone(page)) await expect(page.getByRole("radio", { name: span })).toBeChecked();
}

test("turns the Calendar's day to the next", async ({ page, measure }) => {
  let at = { x: 0, y: 0 };
  let before = "";
  await showOnly(page, "Day");
  await measure("turns the Calendar to the next day", {
    prepare: async () => {
      before = (await viewTitle(page).textContent()) ?? "";
      at = await restingMiddleOf(page, page.getByRole("button", { name: "Next day", exact: true }));
    },
    act: () => tap(page, at),
    arrived: () => expect(viewTitle(page)).not.toHaveText(before),
  });
});

test("swipes the Calendar's list to the next day on a phone", async ({ page, measure }) => {
  test.skip(!onPhone(page), "Only a phone's list moves a day with a swipe.");
  let from = { x: 0, y: 0 };
  let to = { x: 0, y: 0 };
  let before = "";
  await measure("swipes the list to the next day", {
    prepare: async () => {
      await showOnly(page, "Day");
      await untilStill(page);
      before = (await viewTitle(page).textContent()) ?? "";
      const { width, height } = await sizeOf(page);
      from = { x: width * 0.85, y: height * 0.4 };
      to = { x: width * 0.15, y: from.y };
    },
    act: async () => slide(page, await fingerOn(page), from, to),
    arrived: () => expect(viewTitle(page)).not.toHaveText(before),
  });
});

test("swipes the Calendar's day page along to the next day", async ({ page, measure }) => {
  let from = { x: 0, y: 0 };
  let to = { x: 0, y: 0 };
  let before = "";
  await dayPageShown(page);
  await measure("swipes the day's page to the next day", {
    prepare: async () => {
      await laidAt(page, "fitted");
      before = (await viewTitle(page).textContent()) ?? "";
      const { width, height } = await sizeOf(page);
      from = { x: onPhone(page) ? width - 4 : width * 0.92, y: height * 0.6 };
      to = { x: width * (onPhone(page) ? 0.3 : 0.52), y: from.y };
    },
    act: async () => slide(page, await fingerOn(page), from, to),
    arrived: () => expect(viewTitle(page)).not.toHaveText(before),
  });
});

test("swipes the Calendar's month along to the next month", async ({ page, measure }) => {
  let months = 0;
  let from = { x: 0, y: 0 };
  let to = { x: 0, y: 0 };
  let before = "";
  await show(page, "Month");
  await measure("swipes the month to the next month", {
    prepare: async () => {
      const month = page.getByLabel(await describeMonthInBrowser(page, months), { exact: true });
      const box = await restingBoxOf(page, month);
      months += 1;
      before = (await viewTitle(page).textContent()) ?? "";
      const { width } = await sizeOf(page);
      const y = box.y + box.height / 2;
      from = { x: Math.min(box.x + box.width, width) - 8, y };
      to = { x: Math.max(box.x, 0) + 8, y };
    },
    act: async () => slide(page, await fingerOn(page), from, to),
    arrived: () => expect(viewTitle(page)).not.toHaveText(before),
  });
});

test("switches the Calendar from its day to its week, on a wide screen", async ({
  page,
  measure,
}) => {
  test.skip(onPhone(page), "A phone lays the week over the day from its pile.");
  let at = { x: 0, y: 0 };
  await measure("switches the Calendar from day to week", {
    prepare: async () => {
      await showOnly(page, "Day");
      at = await restingMiddleOf(page, page.getByRole("radio", { name: "Week" }));
    },
    act: () => tap(page, at),
    arrived: () => expect(page.getByRole("radio", { name: "Week" })).toBeChecked(),
  });
});

test("switches the Calendar from its week to its month, on a wide screen", async ({
  page,
  measure,
}) => {
  test.skip(onPhone(page), "A phone lays the month over the day from its pile.");
  let at = { x: 0, y: 0 };
  await measure("switches the Calendar from week to month", {
    prepare: async () => {
      await showOnly(page, "Week");
      at = await restingMiddleOf(page, page.getByRole("radio", { name: "Month" }));
    },
    act: () => tap(page, at),
    arrived: () => expect(page.getByRole("radio", { name: "Month" })).toBeChecked(),
  });
});

test("opens the pile of the Calendar's papers on a phone", async ({ page, measure }) => {
  test.skip(!onPhone(page), "Only a phone keeps the week and the month in a pile.");
  let at = { x: 0, y: 0 };
  await measure("opens the pile of the Calendar's papers", {
    prepare: async () => {
      await showOnly(page, "Day");
      at = await restingMiddleOf(page, paperPile(page));
    },
    act: () => tap(page, at),
    arrived: () => expect(page.getByRole("button", { name: /^Week, / })).toBeVisible(),
  });
});

test("lays the Calendar's week over its day on a phone", async ({ page, measure }) => {
  test.skip(!onPhone(page), "Only a phone lays the week over the day.");
  let at = { x: 0, y: 0 };
  await measure("lays the week over the day", {
    prepare: async () => {
      await showOnly(page, "Day");
      await paperPile(page).click();
      at = await restingMiddleOf(page, page.getByRole("button", { name: /^Week, / }));
    },
    act: () => tap(page, at),
    arrived: () => expect(paperPile(page)).not.toHaveAttribute("aria-label", /week/i),
  });
});

test("pulls the Calendar's week off its day on a phone", async ({ page, measure }) => {
  test.skip(!onPhone(page), "Only a phone lays the week over the day.");
  let from = { x: 0, y: 0 };
  let to = { x: 0, y: 0 };
  await measure("pulls the week off the day", {
    prepare: async () => {
      await showOnly(page, "Week");
      await untilStill(page);
      const { width, height } = await sizeOf(page);
      from = { x: width * 0.85, y: height * 0.68 };
      to = { x: width * 0.85, y: height * 0.99 };
    },
    act: async () => slide(page, await fingerOn(page), from, to),
    arrived: () =>
      expect(paperPile(page)).toHaveAttribute("aria-label", "Day page, week and month"),
  });
});

test("settles the day's page on its next step once two fingers let go past its let-go point", async ({
  page,
  measure,
}) => {
  let middle = { x: 0, y: 0 };
  await dayPageShown(page);
  await measure("settles the day's page on its next step", {
    prepare: async () => {
      await laidAt(page, "fitted");
      middle = await restingMiddleOf(
        page,
        page.getByLabel(await describeDayInBrowser(page, 0), { exact: true }),
      );
    },
    act: () => pinch(page, middle, 60, onPhone(page) ? 66 : 90),
    arrived: () => expect(stepBack(page, onPhone(page) ? "edge" : "across")).toBeVisible(),
  });
});

test("glides the day's page on once a finger flicks it, zoomed in", async ({ page, measure }) => {
  let from = { x: 0, y: 0 };
  let to = { x: 0, y: 0 };
  let before = 0;
  await dayPageShown(page);
  await measure("glides the day's page on after a flick", {
    prepare: async () => {
      await zoomedIn(page);
      const { width, height } = await sizeOf(page);
      from = { x: width / 2, y: height * 0.7 };
      to = { x: width / 2, y: height * 0.4 };
      before = (await tenAm(page)).y;
    },
    act: async () => slide(page, await fingerOn(page), from, to),
    arrived: () =>
      expect.poll(async () => (await tenAm(page)).y).toBeLessThan(before - (from.y - to.y) - 20),
  });
});

test("makes room for the pen as it lifts near the edge of the day's page, zoomed in", async ({
  page,
  measure,
}) => {
  test.skip(onPhone(page), "A phone doesn't write.");
  let stroke: { x: number; y: number }[] = [];
  let before = 0;
  let width = 0;
  await dayPageShown(page);
  const pen = await penOn(page);
  await measure("makes room for the pen", {
    prepare: async () => {
      await zoomedIn(page);
      const size = await sizeOf(page);
      width = size.width;
      stroke = Array.from({ length: 12 }, (_, step) => ({
        x: size.width * (0.75 + (0.2 * step) / 11),
        y: size.height * 0.6,
      }));
      before = (await tenAm(page)).x;
    },
    act: () => pen.draw(stroke),
    arrived: () => expect.poll(async () => (await tenAm(page)).x).toBeLessThan(before - width / 4),
  });
});

test("glides a week's sticker back to its place when it's put back rather than moved to another day", async ({
  page,
  measure,
}) => {
  const title = "Put the bins out";
  await inView(page, "House");
  await captureTasks(page, [title]);
  await untilStill(page);
  await openFromList(page, title);
  await untilStill(page);
  await openDetails(page, title);
  await untilStill(page);
  await pickTaskWhen(page, await weekdayDateInBrowser(page, 1, 1), "09:00");
  await page.getByRole("button", { name: "Save" }).click();
  await untilStill(page);
  await closeItem(page, title);
  await inView(page, "Calendar");
  await showOnly(page, "Week");
  await page.getByRole("button", { name: "Next week", exact: true }).click();
  const tuesday = await describeWeekday(page, 1, 1);
  const wednesday = await describeWeekday(page, 1, 2);
  await columnInView(page, tuesday);
  const sticker = stickerOf(page, title);
  const question = page.getByRole("dialog", { name: new RegExp(`^Move “${title}” to `) });
  let from = 0;
  let at = { x: 0, y: 0 };
  await measure("glides a week's sticker back to its place", {
    prepare: async () => {
      from = (await restingBoxOf(page, sticker)).x;
      const across =
        (await restingBoxOf(page, dayLabel(page, wednesday))).x -
        (await restingBoxOf(page, dayLabel(page, tuesday))).x;
      await drag(page, sticker, { x: across, y: 0 });
      at = await restingMiddleOf(page, question.getByRole("button", { name: "Put it back" }));
    },
    act: () => tap(page, at),
    arrived: async () => {
      await expect(question).toBeHidden();
      await expect.poll(async () => Math.abs((await boxOf(sticker)).x - from)).toBeLessThan(1);
    },
  });
});

async function dayPageShown(page: Page) {
  await showOnly(page, "Day");
  if (onPhone(page)) await layPaper(page, "Day page");
}

function tenAm(page: Page) {
  return boxOf(page.getByText(/^10\sAM$/));
}

function stepBack(page: Page, from: "across" | "edge") {
  const name =
    from === "across"
      ? "Bring the list back beside the day's page"
      : onPhone(page)
        ? "Lay the day's page back over the list"
        : "Lay the day's page back across the width";
  return page.getByRole("button", { name, exact: true });
}

async function laidAt(page: Page, step: "fitted" | "edge") {
  await page.keyboard.press("Meta+Digit0");
  await untilStill(page);
  if (step === "fitted") return;
  for (let press = 0; press < 3 && !(await stepBack(page, "edge").isVisible()); press++) {
    await page.keyboard.press("Meta+Equal");
    await untilStill(page);
  }
  await expect(stepBack(page, "edge")).toBeVisible();
}

async function zoomedIn(page: Page) {
  await laidAt(page, "edge");
  const { width, height } = await sizeOf(page);
  await page.mouse.move(width / 2, height / 2);
  await page.mouse.wheel(0, -30_000);
  await untilStill(page);
  await pinch(page, { x: width / 2, y: height / 2 }, 60, 120);
  await untilStill(page);
}

async function pinch(page: Page, middle: { x: number; y: number }, from: number, to: number) {
  const touch = await page.context().newCDPSession(page);
  let time = Date.now();
  const send = (type: "touchStart" | "touchMove" | "touchEnd", apart: number | null) => {
    time += 16;
    return touch.send("Input.dispatchTouchEvent", {
      type,
      touchPoints:
        apart === null
          ? []
          : [
              { x: middle.x - apart, y: middle.y, id: 1 },
              { x: middle.x + apart, y: middle.y, id: 2 },
            ],
      timestamp: time / 1000,
    });
  };
  await send("touchStart", from);
  for (let step = 1; step <= 12; step++) {
    await page.waitForTimeout(16);
    await send("touchMove", from + ((to - from) * step) / 12);
  }
  await send("touchEnd", null);
  await touch.detach();
}
