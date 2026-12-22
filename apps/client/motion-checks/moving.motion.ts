import { expect } from "@playwright/test";
import {
  allCardsHeading,
  backToTheCards,
  card,
  cardNames,
  fingerOn,
  onPhone,
  titleHandle,
} from "../web-checks/moving";
import { viewTitle } from "../web-checks/tasks";
import { sizeOf, test } from "./measure";
import {
  inView,
  openHousehold,
  restingBoxOf,
  restingMiddleOf,
  showCards,
  slide,
  tap,
} from "./motion";

test.beforeEach(async ({ page }) => {
  await openHousehold(page);
});

test("opens a space from all the cards", async ({ page, measure }) => {
  let at = { x: 0, y: 0 };
  await measure("opens a space from all the cards", {
    budget: { phone: 55 },
    prepare: async () => {
      await showCards(page);
      if (await cardNames(page).isVisible()) {
        await cardNames(page).getByRole("tab", { name: "House", exact: true }).click();
      }
      at = await restingMiddleOf(page, card(page, "House"));
    },
    act: () => tap(page, at),
    arrived: async () => {
      await expect(allCardsHeading(page)).toBeHidden();
      await expect(viewTitle(page)).toHaveText("House");
    },
  });
});

test("goes out to all the cards from a space with the back button", async ({ page, measure }) => {
  let at = { x: 0, y: 0 };
  await measure("goes out to all the cards with the back button", {
    budget: { phone: 70 },
    prepare: async () => {
      await inView(page, "House");
      at = await restingMiddleOf(page, backToTheCards(page));
    },
    act: () => tap(page, at),
    arrived: () => expect(allCardsHeading(page)).toBeAttached(),
  });
});

test("pulls a space's title down out to all the cards", async ({ page, measure }) => {
  let from = { x: 0, y: 0 };
  await measure("pulls the title down out to all the cards", {
    budget: { phone: 70 },
    prepare: async () => {
      await inView(page, "House");
      const title = await restingBoxOf(page, titleHandle(page));
      from = { x: title.x + 10, y: title.y + title.height / 2 };
    },
    act: async () => {
      const { height } = await sizeOf(page);
      const down = onPhone(page) ? height / 4 + 40 : 140;
      await slide(page, await fingerOn(page), from, { x: from.x, y: from.y + down });
    },
    arrived: () => expect(allCardsHeading(page)).toBeAttached(),
  });
});

test("swipes along a space's title row to the place beside", async ({ page, measure }) => {
  let from = { x: 0, y: 0 };
  let to = { x: 0, y: 0 };
  await measure("swipes along the title row to the place beside", {
    budget: { phone: 140, ipad: 55 },
    prepare: async () => {
      await inView(page, "House");
      const title = await restingBoxOf(page, titleHandle(page));
      const { width } = await sizeOf(page);
      const row = onPhone(page) ? width : width / 2;
      from = { x: row * 0.2, y: title.y + title.height / 2 };
      to = { x: row * 0.8, y: from.y };
    },
    act: async () => slide(page, await fingerOn(page), from, to),
    arrived: () => expect(viewTitle(page)).not.toHaveText("House"),
  });
});
