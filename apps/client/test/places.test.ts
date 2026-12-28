import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OpenThings } from "../src/frame/open-things";
import { Places } from "../src/frame/places";
import type { Trail } from "../src/frame/trail";
import { PretendBrowser } from "./pretend-browser";

const minutes = 60_000;
const ways: Record<string, Trail> = {
  today: [{ id: "today", way: "place" }],
  inbox: [{ id: "inbox", way: "place" }],
  habits: [{ id: "habits", way: "place" }],
  xmas: [{ id: "xmas", way: "place" }],
  goose: [
    { id: "xmas", way: "place" },
    { id: "goose", way: "row" },
  ],
  tin: [
    { id: "xmas", way: "place" },
    { id: "goose", way: "row" },
    { id: "tin", way: "row" },
  ],
};
const wayTo = (id: string) => ways[id] ?? null;
const pages = {
  besideOf: (id: string) => (id === "today" ? "hours" : null),
  isWhole: (id: string) => id === "yarn",
};

function opened(address: string, browser = new PretendBrowser(address)) {
  const open = new OpenThings();
  const places = new Places(browser.load(), open, wayTo, pages);
  const at = () => places.place.get().trail.map(({ id }) => id);
  return { browser, open, places, at };
}

const settled = () => vi.advanceTimersByTimeAsync(50);

beforeEach(() => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 21, 12) });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("Places", () => {
  it("says in the address what's open", async () => {
    const { browser, places } = opened("/");
    expect(browser.address).toBe("/today");

    places.open("goose", "row");
    await settled();

    expect(browser.address).toBe("/goose");
  });

  it("goes back a page at a time with the browser's Back, and forward again", async () => {
    const { browser, places, at } = opened("/");
    places.open("goose", "row");
    places.open("tin", "row");
    await settled();

    browser.go(-1);
    expect(at()).toEqual(["today", "goose"]);
    browser.go(-1);
    expect(at()).toEqual(["today"]);
    browser.go(2);
    expect(at()).toEqual(["today", "goose", "tin"]);
  });

  it("goes back in the browser's history when someone goes back in Foyer", async () => {
    const { browser, places, at } = opened("/");
    places.open("goose", "row");
    await settled();

    expect(places.back()).toBe(true);
    await settled();

    expect(at()).toEqual(["today"]);
    expect(browser.address).toBe("/today");
    expect(browser.index).toBe(0);
    expect(places.back()).toBe(false);
  });

  it("turns a page into another in its place, in the browser's history too", async () => {
    const { browser, places, at } = opened("/");
    places.open("2026-12-21", "row");
    await settled();

    places.turnTo("2026-12-22");
    places.turnTo("2026-12-23");
    await settled();

    expect(at()).toEqual(["today", "2026-12-23"]);
    expect(browser.address).toBe("/2026-12-23");
    browser.go(-1);
    expect(at()).toEqual(["today"]);
  });

  it("goes by the last row that opened a page beside, in the browser's history and a reload too", async () => {
    const { browser, places, at } = opened("/");
    places.fits(3);
    const [tuesday, friday] = ["goose 2026-12-22", "goose 2026-12-25"];
    const rowOfGoose = (from = places) =>
      from.place.get().trail.find(({ id }) => id === "goose")?.row;
    places.open("goose", "listed", tuesday, "today");
    places.open("tin", "row");
    await settled();

    places.open("goose", "listed", friday, "today");
    await settled();

    expect(at()).toEqual(["today", "goose", "tin"]);
    expect(rowOfGoose()).toBe(friday);
    expect(places.inUse.get()).toBe("goose");
    browser.go(-1);
    expect(at()).toEqual(["today", "goose"]);
    expect(rowOfGoose()).toBe(friday);
    const again = opened("/", browser);
    expect(rowOfGoose(again.places)).toBe(friday);
    browser.go(-1);
    expect(again.at()).toEqual(["today"]);
  });

  it("goes by the last row even when another opened the page in the same touch", async () => {
    const { browser, places } = opened("/");
    places.fits(3);
    places.open("goose", "listed", "goose 2026-12-22", "today");
    places.open("goose", "listed", "goose 2026-12-25", "today");
    places.open("tin", "row");
    await settled();

    browser.go(-1);

    expect(places.place.get().trail.at(-1)?.row).toBe("goose 2026-12-25");
  });

  it("goes up to any page above", async () => {
    const { browser, places, at } = opened("/");
    places.open("goose", "row");
    places.open("tin", "row");
    await settled();

    places.goUpTo(0);
    await settled();

    expect(at()).toEqual(["today"]);
    expect(browser.index).toBe(0);
  });

  it("closes what's open before it leaves the page, with either Back", async () => {
    const { browser, open, places, at } = opened("/");
    places.open("goose", "row");
    await settled();
    const closed: string[] = [];
    const show = (kind: "layer" | "question") => {
      const gone = open.add({
        kind,
        close: () => {
          closed.push(kind);
          gone();
        },
      });
    };
    show("layer");
    show("question");
    await settled();

    browser.go(-1);
    await settled();
    expect(closed).toEqual(["question"]);
    places.back();
    await settled();
    expect(closed).toEqual(["question", "layer"]);
    expect(at()).toEqual(["today", "goose"]);
    browser.go(-1);
    expect(at()).toEqual(["today"]);
  });

  it("opens a place from the menu in the menu's own entry, and Back returns", async () => {
    const { browser, open, places, at } = opened("/");
    const gone = open.add({ kind: "layer", close: () => gone() });
    await settled();

    places.goTo([{ id: "inbox", way: "place" }]);
    await settled();

    expect(browser.address).toBe("/inbox");
    expect(browser.index).toBe(1);
    browser.go(-1);
    expect(at()).toEqual(["today"]);
    expect(open.open.get()).toEqual([]);
  });

  it("keeps up when someone goes on before the browser has gone back", async () => {
    const { browser, places, at } = opened("/");
    places.open("goose", "row");
    await settled();

    places.back();
    await vi.advanceTimersByTimeAsync(1);
    places.open("tin", "row");
    await settled();

    expect(at()).toEqual(["today", "tin"]);
    expect(browser.entries.map(({ address }) => address)).toEqual(["/today", "/tin"]);
  });

  it("goes on from here when the browser never goes back", async () => {
    const browser = new PretendBrowser("/");
    const { places, at } = opened("/", browser);
    places.open("goose", "row");
    await settled();
    browser.go = () => {};

    places.back();
    await vi.advanceTimersByTimeAsync(2000);

    expect(at()).toEqual(["today"]);
    expect(browser.address).toBe("/today");
  });

  it("says when the browser has already shown the move", async () => {
    const { browser, places } = opened("/");
    places.open("goose", "row");
    await settled();

    browser.go(-1, true);

    expect(places.place.get().instant).toBe(true);
  });

  it("opens a page from any page on the way, closing what was open after it", async () => {
    const { browser, places, at } = opened("/");
    places.open("goose", "row");
    places.open("tin", "row");
    await settled();

    places.open("boiler", "row", undefined, "today");
    await settled();

    expect(at()).toEqual(["today", "boiler"]);
    browser.go(-1);
    expect(at()).toEqual(["today"]);
  });

  it("closes a page with all that was opened from it", async () => {
    const { places, at } = opened("/");
    places.open("goose", "row");
    places.open("tin", "row");

    places.closeFrom(1);

    expect(at()).toEqual(["today"]);
  });

  it("turns a page that others were opened from, and closes them", async () => {
    const { places, at } = opened("/");
    places.open("2026-12-21", "row");
    places.open("goose", "listed");

    places.turnTo("2026-12-22", "2026-12-21");

    expect(at()).toEqual(["today", "2026-12-22"]);
  });

  it("opens an address on the way to where the page lives, with each page to go back to", () => {
    const { browser, at } = opened("/tin");

    expect(at()).toEqual(["xmas", "goose", "tin"]);
    expect(browser.entries.map(({ address }) => address)).toEqual(["/xmas", "/goose", "/tin"]);
  });

  it("says when its address names a page there isn't", () => {
    expect(opened("/gone").places.openedAtNothing).toBe(true);
    expect(opened("/").places.openedAtNothing).toBe(false);
  });

  it("keeps the way someone came when the tab reloads", async () => {
    const { browser, places } = opened("/");
    places.open("goose", "row");
    await settled();

    const again = opened("/", browser);

    expect(again.at()).toEqual(["today", "goose"]);
    browser.go(-1);
    expect(again.at()).toEqual(["today"]);
  });

  it("opens a new tab where someone was within the hour, and on Today after that", async () => {
    const { browser, places } = opened("/");
    places.open("goose", "row");
    await settled();
    const later = new PretendBrowser("/");
    later.device = browser.device;

    vi.advanceTimersByTime(50 * minutes);
    expect(opened("/", later).at()).toEqual(["today", "goose"]);

    const muchLater = new PretendBrowser("/");
    muchLater.device = browser.device;
    vi.advanceTimersByTime(20 * minutes);
    expect(opened("/", muchLater).at()).toEqual(["today"]);
  });

  it("goes to Today when someone comes back to the tab after an hour", async () => {
    const { browser, places, at } = opened("/");
    places.goTo([{ id: "inbox", way: "place" }]);
    await settled();

    browser.leaveFor(59 * minutes);
    expect(at()).toEqual(["inbox"]);
    browser.leaveFor(61 * minutes);
    expect(at()).toEqual(["today"]);
  });
});

describe("Places on a screen that shows two pages side by side", () => {
  function openedWide() {
    const wide = opened("/");
    wide.places.fits(2);
    return wide;
  }

  it("goes up to a level with the one after it, and closes what's deeper", async () => {
    const { places, at } = openedWide();
    for (const id of ["goose", "tin", "shelf"]) places.open(id, "row");

    places.goUpTo(1);

    expect(at()).toEqual(["today", "goose", "tin"]);
    expect(places.inUse.get()).toBe("goose");
  });

  it("goes back up to the place in the menu someone is deep inside", async () => {
    const { places, at } = openedWide();
    places.open("goose", "row");
    places.open("tin", "row");

    places.goToPlace("today");
    expect(at()).toEqual(["today", "goose"]);
    places.goToPlace("today");
    expect(at()).toEqual(["today"]);
    places.goToPlace("inbox");
    expect(at()).toEqual(["inbox"]);
  });

  it("shows a game alone, and goes back from it a page at a time", () => {
    const { places, at } = openedWide();
    const shown = () => ["habits", "puzzle", "yarn"].map((id) => places.isShown(id));
    places.goToPlace("habits");
    places.open("puzzle", "row");
    expect(shown()).toEqual([true, true, false]);
    places.open("yarn", "row");
    expect(shown()).toEqual([false, false, true]);

    places.goUpTo(1);
    expect(at()).toEqual(["habits", "puzzle"]);
    expect(shown()).toEqual([true, true, false]);
    places.back();
    expect(at()).toEqual(["habits"]);
  });

  it("opens another game from the list both are in, so that Back leads there", async () => {
    const { browser, places, at } = openedWide();
    places.goToPlace("habits");
    places.open("puzzle", "row");
    places.open("yarn", "row");
    places.open("another", "row", undefined, "puzzle");
    await settled();

    expect(at()).toEqual(["habits", "puzzle", "another"]);
    browser.go(-1);
    expect(at()).toEqual(["habits", "puzzle"]);
  });

  it("shows the last two pages, and none of those above", () => {
    const { places } = openedWide();
    places.open("goose", "row");
    places.open("tin", "row");

    expect(["today", "goose", "tin"].map((id) => places.isShown(id))).toEqual([false, true, true]);
  });

  it("adds to the page someone touched last, while it shows", () => {
    const { places } = openedWide();
    places.open("goose", "row", undefined, "today", true);
    expect(places.inUse.get()).toBe("today");
    places.use("goose");
    expect(places.inUse.get()).toBe("goose");

    places.use("today");
    places.open("tin", "row", undefined, "goose");
    expect(places.inUse.get()).toBe("tin");
    places.use("today");
    expect(places.inUse.get()).toBe("tin");
  });

  it("keeps every page open when the window gets narrower, and adds to the one that shows", () => {
    const { places, at } = openedWide();
    places.open("goose", "row", undefined, "today", true);

    places.fits(1);

    expect(at()).toEqual(["today", "goose"]);
    expect(places.inUse.get()).toBe("goose");
  });

  it("shows what stands beside a place until something opens from it", () => {
    const { places } = openedWide();
    expect(places.isShown("hours")).toBe(true);
    places.use("hours");
    expect(places.inUse.get()).toBe("hours");

    places.open("goose", "row");
    expect(places.isShown("hours")).toBe(false);

    places.goToPlace("today");
    places.fits(1);
    expect(places.isShown("hours")).toBe(false);
    expect(places.inUse.get()).toBe("today");
  });
});
