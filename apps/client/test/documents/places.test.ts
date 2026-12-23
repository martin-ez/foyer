import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Browser } from "../../src/documents/frame/browser";
import { OpenThings } from "../../src/documents/frame/open-things";
import { Places } from "../../src/documents/frame/places";
import type { Trail } from "../../src/documents/frame/trail";

const minutes = 60_000;
const ways: Record<string, Trail> = {
  today: [{ id: "today", way: "place" }],
  inbox: [{ id: "inbox", way: "place" }],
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

class PretendBrowser {
  entries: { address: string; at: number | null }[];
  index = 0;
  tab: string | null = null;
  device: string | null = null;
  #popped: (shownAlready: boolean) => void = () => {};
  #seen = { left: () => {}, back: () => {} };

  constructor(address: string) {
    this.entries = [{ address, at: null }];
  }

  get address() {
    return this.entries[this.index]?.address;
  }

  load(): Browser {
    const kept = (name: "tab" | "device") => ({
      read: () => JSON.parse(this[name] ?? "null"),
      write: (value: unknown) => {
        this[name] = JSON.stringify(value);
      },
    });
    return {
      pathname: () => this.address ?? "",
      at: () => this.entries[this.index]?.at ?? null,
      push: (at, address) => {
        this.entries = [...this.entries.slice(0, this.index + 1), { address, at }];
        this.index += 1;
      },
      replace: (at, address) => {
        this.entries[this.index] = { address, at };
      },
      go: (by) => {
        setTimeout(() => this.go(by), 5);
      },
      whenPopped: (popped) => {
        this.#popped = popped;
      },
      whenSeen: (seen) => {
        this.#seen = seen;
      },
      entries: kept("tab"),
      lastPlace: kept("device"),
      now: () => Date.now(),
    };
  }

  go(by: number, shownAlready = false) {
    if (!this.entries[this.index + by]) return;
    this.index += by;
    this.#popped(shownAlready);
  }

  leaveFor(time: number) {
    this.#seen.left();
    vi.advanceTimersByTime(time);
    this.#seen.back();
  }
}

function opened(address: string, browser = new PretendBrowser(address)) {
  const open = new OpenThings();
  const places = new Places(browser.load(), open, wayTo);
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
    const { browser, places } = opened("/new");
    expect(browser.address).toBe("/new/today");

    places.open("goose", "row");
    await settled();

    expect(browser.address).toBe("/new/goose");
  });

  it("goes back a page at a time with the browser's Back, and forward again", async () => {
    const { browser, places, at } = opened("/new");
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
    const { browser, places, at } = opened("/new");
    places.open("goose", "row");
    await settled();

    expect(places.back()).toBe(true);
    await settled();

    expect(at()).toEqual(["today"]);
    expect(browser.address).toBe("/new/today");
    expect(browser.index).toBe(0);
    expect(places.back()).toBe(false);
  });

  it("turns a page into another in its place, in the browser's history too", async () => {
    const { browser, places, at } = opened("/new");
    places.open("2026-12-21", "row");
    await settled();

    places.turnTo("2026-12-22");
    places.turnTo("2026-12-23");
    await settled();

    expect(at()).toEqual(["today", "2026-12-23"]);
    expect(browser.address).toBe("/new/2026-12-23");
    browser.go(-1);
    expect(at()).toEqual(["today"]);
  });

  it("goes up to any page above", async () => {
    const { browser, places, at } = opened("/new");
    places.open("goose", "row");
    places.open("tin", "row");
    await settled();

    places.goUpTo(0);
    await settled();

    expect(at()).toEqual(["today"]);
    expect(browser.index).toBe(0);
  });

  it("closes what's open before it leaves the page, with either Back", async () => {
    const { browser, open, places, at } = opened("/new");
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
    const { browser, open, places, at } = opened("/new");
    const gone = open.add({ kind: "layer", close: () => gone() });
    await settled();

    places.goTo([{ id: "inbox", way: "place" }]);
    await settled();

    expect(browser.address).toBe("/new/inbox");
    expect(browser.index).toBe(1);
    browser.go(-1);
    expect(at()).toEqual(["today"]);
    expect(open.open.get()).toEqual([]);
  });

  it("keeps up when someone goes on before the browser has gone back", async () => {
    const { browser, places, at } = opened("/new");
    places.open("goose", "row");
    await settled();

    places.back();
    await vi.advanceTimersByTimeAsync(1);
    places.open("tin", "row");
    await settled();

    expect(at()).toEqual(["today", "tin"]);
    expect(browser.entries.map(({ address }) => address)).toEqual(["/new/today", "/new/tin"]);
  });

  it("goes on from here when the browser never goes back", async () => {
    const browser = new PretendBrowser("/new");
    const { places, at } = opened("/new", browser);
    places.open("goose", "row");
    await settled();
    browser.go = () => {};

    places.back();
    await vi.advanceTimersByTimeAsync(2000);

    expect(at()).toEqual(["today"]);
    expect(browser.address).toBe("/new/today");
  });

  it("says when the browser has already shown the move", async () => {
    const { browser, places } = opened("/new");
    places.open("goose", "row");
    await settled();

    browser.go(-1, true);

    expect(places.place.get().instant).toBe(true);
  });

  it("opens an address on the way to where the page lives, with each page to go back to", () => {
    const { browser, at } = opened("/new/tin");

    expect(at()).toEqual(["xmas", "goose", "tin"]);
    expect(browser.entries.map(({ address }) => address)).toEqual([
      "/new/xmas",
      "/new/goose",
      "/new/tin",
    ]);
  });

  it("says when its address names a page there isn't", () => {
    expect(opened("/new/gone").places.openedAtNothing).toBe(true);
    expect(opened("/new").places.openedAtNothing).toBe(false);
  });

  it("keeps the way someone came when the tab reloads", async () => {
    const { browser, places } = opened("/new");
    places.open("goose", "row");
    await settled();

    const again = opened("/new", browser);

    expect(again.at()).toEqual(["today", "goose"]);
    browser.go(-1);
    expect(again.at()).toEqual(["today"]);
  });

  it("opens a new tab where someone was within the hour, and on Today after that", async () => {
    const { browser, places } = opened("/new");
    places.open("goose", "row");
    await settled();
    const later = new PretendBrowser("/new");
    later.device = browser.device;

    vi.advanceTimersByTime(50 * minutes);
    expect(opened("/new", later).at()).toEqual(["today", "goose"]);

    const muchLater = new PretendBrowser("/new");
    muchLater.device = browser.device;
    vi.advanceTimersByTime(20 * minutes);
    expect(opened("/new", muchLater).at()).toEqual(["today"]);
  });

  it("goes to Today when someone comes back to the tab after an hour", async () => {
    const { browser, places, at } = opened("/new");
    places.goTo([{ id: "inbox", way: "place" }]);
    await settled();

    browser.leaveFor(59 * minutes);
    expect(at()).toEqual(["inbox"]);
    browser.leaveFor(61 * minutes);
    expect(at()).toEqual(["today"]);
  });
});
