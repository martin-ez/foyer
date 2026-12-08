import { create, type MessageInitShape } from "@bufbuild/protobuf";
import { type Item, ItemKind, ItemSchema } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { CalendarState, SpaceKind, SpaceSchema } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { describe, expect, it } from "vitest";
import { cardUnder, trayCards, trayPlace, trayScrolled } from "../src/cards/tray";
import { layoutFor } from "../src/design/tokens";

const alex = "019a8f4e-5c00-7000-8000-000000000001";
const sam = "019a8f4e-5c00-7000-8000-000000000002";

function space(
  id: string,
  kind: SpaceKind,
  name: string,
  extra: { ownerId?: string; calendarState?: CalendarState; archived?: boolean } = {},
) {
  return create(SpaceSchema, { id, kind, name, calendarState: CalendarState.NONE, ...extra });
}

const inbox = space("019a8f4e-5c00-7000-8000-0000000000a0", SpaceKind.INBOX, "", { ownerId: alex });
const home = space("019a8f4e-5c00-7000-8000-0000000000a1", SpaceKind.SHARED, "Home", {
  calendarState: CalendarState.SYNCING,
});
const christmas = space("019a8f4e-5c00-7000-8000-0000000000a2", SpaceKind.SHARED, "Christmas");
const garden = space("019a8f4e-5c00-7000-8000-0000000000a3", SpaceKind.PERSONAL, "Garden", {
  ownerId: alex,
});
const samsOwn = space("019a8f4e-5c00-7000-8000-0000000000a4", SpaceKind.PERSONAL, "Sam's", {
  ownerId: sam,
});
const archived = space("019a8f4e-5c00-7000-8000-0000000000a5", SpaceKind.SHARED, "Old", {
  archived: true,
});
const spaces = [garden, christmas, inbox, home, samsOwn, archived];

function item(id: string, spaceId: string, extra: MessageInitShape<typeof ItemSchema> = {}): Item {
  return create(ItemSchema, { id, spaceId, kind: ItemKind.TASK, title: id, ...extra });
}

function itemsOf(...items: Item[]): Map<string, Item> {
  return new Map(items.map((each) => [each.id, each]));
}

describe("the cards in the tray", () => {
  it("holds the Inbox's and the spaces' cards in the row's order, but the item's own", () => {
    const bulbs = item("bulbs", christmas.id);

    const cards = trayCards(bulbs, alex, spaces, itemsOf(bulbs));

    expect(cards.map(({ spaceId, name }) => ({ spaceId, name }))).toEqual([
      { spaceId: inbox.id, name: "the Inbox" },
      { spaceId: home.id, name: "Home" },
      { spaceId: garden.id, name: "Garden" },
    ]);
    expect(cards.map(({ place }) => place)).toEqual([
      { kind: "inbox" },
      { kind: "space", spaceId: home.id },
      { kind: "space", spaceId: garden.id },
    ]);
  });

  it("says which cards won't take an event, and why", () => {
    const dentist = item("dentist", christmas.id, { kind: ItemKind.EVENT, title: "Dentist" });

    const cards = trayCards(dentist, alex, spaces, itemsOf(dentist));

    expect(cards.map(({ name, refusal }) => ({ name, refusal }))).toEqual([
      {
        name: "the Inbox",
        refusal: "Events go in spaces with a Google calendar, and the Inbox has none.",
      },
      { name: "Home", refusal: null },
      {
        name: "Garden",
        refusal: "Events go in spaces with a Google calendar, and Garden has none.",
      },
    ]);
  });

  it("won't take a task holding an occurrence of a repeating event anywhere", () => {
    const party = item("party", home.id);
    const visit = item("visit", home.id, {
      kind: ItemKind.EVENT,
      parentId: party.id,
      seriesId: "series",
    });

    const cards = trayCards(party, alex, spaces, itemsOf(party, visit));

    expect(new Set(cards.map(({ refusal }) => refusal))).toEqual(
      new Set(["A repeating event moves with its series, in Google Calendar."]),
    );
  });
});

describe("where the tray lies", () => {
  it("takes a phone's whole width", () => {
    const layer = { width: 390, height: 844 };
    const list = { left: 0, top: 0, width: 390, height: 844 };

    expect(trayPlace({ layer, layout: layoutFor(layer.width, "web"), list })).toEqual({
      left: 0,
      width: 390,
    });
  });

  it("lies under the list on a wide screen, never under the page beside it", () => {
    const layer = { width: 1280, height: 800 };
    const list = { left: 0, top: 120, width: 580, height: 680 };

    expect(trayPlace({ layer, layout: layoutFor(layer.width, "web"), list })).toEqual({
      left: 0,
      width: 580,
    });
  });

  it("takes the whole width of a wide screen without a list", () => {
    const layer = { width: 1280, height: 800 };

    expect(trayPlace({ layer, layout: layoutFor(layer.width, "web"), list: null })).toEqual({
      left: 0,
      width: 1280,
    });
  });
});

describe("the card under a row carried over the tray", () => {
  const tray = { left: 0, top: 600, width: 390, height: 244 };
  const row = {
    inset: 0,
    scrolled: 0,
    gap: 24,
    cards: [
      { x: 20, width: 100 },
      { x: 144, width: 100 },
      { x: 268, width: 100 },
    ],
  };

  it("is the card whose column the point is in, anywhere up or down the tray", () => {
    expect(cardUnder({ x: 70, y: 700 }, tray, row)).toBe(0);
    expect(cardUnder({ x: 190, y: 610 }, tray, row)).toBe(1);
    expect(cardUnder({ x: 300, y: 840 }, tray, row)).toBe(2);
  });

  it("takes half the gap on each side, so there's no gap between cards", () => {
    expect(cardUnder({ x: 131, y: 700 }, tray, row)).toBe(0);
    expect(cardUnder({ x: 133, y: 700 }, tray, row)).toBe(1);
  });

  it("is none beside the first and the last cards, or outside the tray", () => {
    expect(cardUnder({ x: 4, y: 700 }, tray, row)).toBe(null);
    expect(cardUnder({ x: 385, y: 700 }, tray, row)).toBe(null);
    expect(cardUnder({ x: 70, y: 590 }, tray, row)).toBe(null);
  });

  it("follows the row as it's scrolled", () => {
    expect(cardUnder({ x: 70, y: 700 }, tray, { ...row, scrolled: 124 })).toBe(1);
  });
});

describe("scrolling the tray while a row is carried near its ends", () => {
  const tray = { left: 0, top: 600, width: 390, height: 244 };
  const scroll = { tray, content: 1000, edge: 44, elapsed: 100 };

  it("doesn't scroll away from the ends, or with a point outside the tray", () => {
    expect(trayScrolled({ ...scroll, at: { x: 200, y: 700 }, scrolled: 50 })).toBe(50);
    expect(trayScrolled({ ...scroll, at: { x: 380, y: 500 }, scrolled: 50 })).toBe(50);
  });

  it("scrolls towards the end the point is near, faster the nearer it is", () => {
    const near = trayScrolled({ ...scroll, at: { x: 380, y: 700 }, scrolled: 50 });
    const nearer = trayScrolled({ ...scroll, at: { x: 389, y: 700 }, scrolled: 50 });
    const back = trayScrolled({ ...scroll, at: { x: 10, y: 700 }, scrolled: 50 });

    expect(near).toBeGreaterThan(50);
    expect(nearer).toBeGreaterThan(near);
    expect(back).toBeLessThan(50);
  });

  it("stops at either end", () => {
    expect(trayScrolled({ ...scroll, at: { x: 389, y: 700 }, scrolled: 600 })).toBe(610);
    expect(trayScrolled({ ...scroll, at: { x: 1, y: 700 }, scrolled: 10 })).toBe(0);
  });

  it("doesn't scroll when the cards fit", () => {
    expect(trayScrolled({ ...scroll, content: 380, at: { x: 389, y: 700 }, scrolled: 0 })).toBe(0);
  });
});
