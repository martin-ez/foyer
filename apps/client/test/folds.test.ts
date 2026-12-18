import { create } from "@bufbuild/protobuf";
import { ItemKind, ItemSchema } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type * as Folds from "../src/tasks/folds";

const keychain = vi.hoisted(() => new Map<string, string>());
const unreadable = vi.hoisted(() => ({ value: null as string | null }));

vi.mock("expo-secure-store", () => ({
  getItem: (key: string) => unreadable.value ?? keychain.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => {
    keychain.set(key, value);
  },
}));

const alex = "019a8f4e-5c00-7000-8000-000000000001";
const sam = "019a8f4e-5c00-7000-8000-000000000002";
const space = "019a8f4e-5c00-7000-8000-0000000000a1";

function item(id: string, parentId = "") {
  return create(ItemSchema, { id, kind: ItemKind.TASK, spaceId: space, title: id, parentId });
}

const party = item("party");
const cake = item("cake", "party");
const candles = item("candles", "cake");
const shopping = item("shopping");
const milk = item("milk", "shopping");
const items = [party, cake, candles, shopping, milk];
const byId = new Map(items.map((each) => [each.id, each]));

async function launchApp(): Promise<typeof Folds> {
  vi.resetModules();
  return import("../src/tasks/folds");
}

async function expectKeptFor(memberId: string, itemIds: string[]): Promise<void> {
  await vi.waitFor(async () =>
    expect([...(await launchApp()).foldedBy(memberId)].sort()).toEqual([...itemIds].sort()),
  );
}

beforeEach(() => {
  keychain.clear();
  unreadable.value = null;
});

describe("folding the items under an item", () => {
  it("folds an item, unfolds it again, and tells whoever listens each time", async () => {
    const app = await launchApp();
    const heard = vi.fn();
    const stop = app.onFoldsChanged(heard);

    app.toggleFold(alex, party.id, items);
    expect([...app.foldedBy(alex)]).toEqual([party.id]);

    app.toggleFold(alex, party.id, items);
    expect([...app.foldedBy(alex)]).toEqual([]);
    expect(heard).toHaveBeenCalledTimes(2);

    stop();
    app.toggleFold(alex, party.id, items);
    expect(heard).toHaveBeenCalledTimes(2);
  });

  it("gives the same set until a fold changes it", async () => {
    const app = await launchApp();
    const before = app.foldedBy(alex);

    expect(app.foldedBy(alex)).toBe(before);
    app.toggleFold(alex, party.id, items);
    expect(app.foldedBy(alex)).not.toBe(before);
  });

  it("is remembered by the device for the next launch", async () => {
    const app = await launchApp();
    app.toggleFold(alex, party.id, items);
    app.toggleFold(alex, shopping.id, items);

    await expectKeptFor(alex, [party.id, shopping.id]);
  });

  it("is remembered for each member apart", async () => {
    const app = await launchApp();
    app.toggleFold(alex, party.id, items);
    await expectKeptFor(alex, [party.id]);
    app.toggleFold(sam, shopping.id, items);

    await expectKeptFor(sam, [shopping.id]);
    await expectKeptFor(alex, [party.id]);
  });

  it("forgets items that no longer have items under them", async () => {
    const app = await launchApp();
    app.toggleFold(alex, party.id, items);

    app.toggleFold(alex, shopping.id, [party, shopping, milk]);

    expect([...app.foldedBy(alex)]).toEqual([shopping.id]);
  });

  it("unfolds an item that an item is put under, and the items it's under, remembering it", async () => {
    const app = await launchApp();
    app.toggleFold(alex, party.id, items);
    app.toggleFold(alex, cake.id, items);
    app.toggleFold(alex, shopping.id, items);
    const heard = vi.fn();
    app.onFoldsChanged(heard);

    app.unfold(alex, cake.id, byId);

    expect([...app.foldedBy(alex)]).toEqual([shopping.id]);
    expect(heard).toHaveBeenCalledTimes(1);
    await expectKeptFor(alex, [shopping.id]);
  });

  it("leaves the folds as they are when neither the item nor those it's under is folded", async () => {
    const app = await launchApp();
    app.toggleFold(alex, shopping.id, items);
    const before = app.foldedBy(alex);
    const heard = vi.fn();
    app.onFoldsChanged(heard);

    app.unfold(alex, candles.id, byId);

    expect(app.foldedBy(alex)).toBe(before);
    expect(heard).not.toHaveBeenCalled();
  });

  it("unfolds only the member's own folds", async () => {
    const app = await launchApp();
    app.toggleFold(alex, party.id, items);
    await expectKeptFor(alex, [party.id]);
    app.toggleFold(sam, party.id, items);

    app.unfold(sam, cake.id, byId);

    await expectKeptFor(sam, []);
    await expectKeptFor(alex, [party.id]);
  });

  it.each(["not JSON", '{"party":true}'])(
    "starts with nothing folded when the device kept %s",
    async (kept) => {
      unreadable.value = kept;

      expect([...(await launchApp()).foldedBy(alex)]).toEqual([]);
    },
  );
});

describe("folding headings", () => {
  const jobs = "019a8f4e-5c00-7000-8000-0000000000b1";
  const tools = "019a8f4e-5c00-7000-8000-0000000000b2";
  const ideas = "019a8f4e-5c00-7000-8000-0000000000b3";

  async function expectHeadingsKeptFor(memberId: string, folded: string[]): Promise<void> {
    await vi.waitFor(async () =>
      expect([...(await launchApp()).headingFoldsOf(memberId).folded].sort()).toEqual(
        [...folded].sort(),
      ),
    );
  }

  it("folds and unfolds headings, and tells whoever listens each time", async () => {
    const app = await launchApp();
    const heard = vi.fn();
    app.onFoldsChanged(heard);

    app.foldHeadings(alex, { fold: [jobs, tools] });
    app.foldHeadings(alex, { unfold: [jobs] });

    expect([...app.headingFoldsOf(alex).folded]).toEqual([tools]);
    expect(heard).toHaveBeenCalledTimes(2);
  });

  it("gives the same folds, and tells no one, until a fold changes them", async () => {
    const app = await launchApp();
    app.foldHeadings(alex, { fold: [jobs] });
    const before = app.headingFoldsOf(alex);
    const heard = vi.fn();
    app.onFoldsChanged(heard);

    app.foldHeadings(alex, { fold: [jobs], unfold: [ideas] });

    expect(app.headingFoldsOf(alex)).toBe(before);
    expect(heard).not.toHaveBeenCalled();
  });

  it("keeps them apart from folded items", async () => {
    const app = await launchApp();
    app.toggleFold(alex, party.id, items);
    app.foldHeadings(alex, { fold: [jobs] });

    expect([...app.foldedBy(alex)]).toEqual([party.id]);
    expect([...app.headingFoldsOf(alex).folded]).toEqual([jobs]);
  });

  it("remembers them, and the headings that folded themselves, for each member", async () => {
    const app = await launchApp();
    app.foldHeadings(alex, { fold: [jobs], themselves: new Map([[jobs, "2026-12-16"]]) });
    await expectHeadingsKeptFor(alex, [jobs]);
    app.foldHeadings(sam, { fold: [tools] });

    await expectHeadingsKeptFor(sam, [tools]);
    const kept = (await launchApp()).headingFoldsOf(alex);
    expect([...kept.folded]).toEqual([jobs]);
    expect(kept.themselves).toEqual(new Map([[jobs, "2026-12-16"]]));
  });

  it("forgets headings no longer in lists", async () => {
    const app = await launchApp();
    app.foldHeadings(alex, { fold: [jobs, tools], themselves: new Map([[tools, "2026-12-16"]]) });

    app.foldHeadings(alex, { fold: [ideas] }, new Set([jobs, ideas]));

    expect([...app.headingFoldsOf(alex).folded].sort()).toEqual([jobs, ideas].sort());
    expect(app.headingFoldsOf(alex).themselves.size).toBe(0);
  });

  it.each(["not JSON", "[1, 2]", '{"folded":"jobs","themselves":{"a":3}}'])(
    "starts with no heading folded when the device kept %s",
    async (kept) => {
      unreadable.value = kept;
      const folds = (await launchApp()).headingFoldsOf(alex);

      expect([...folds.folded]).toEqual([]);
      expect(folds.themselves.size).toBe(0);
    },
  );
});

describe("folded items in the browser", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("are kept in the browser's storage for the next visit", async () => {
    const kept = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => kept.set(key, value),
    });
    const browser = await import("../src/tasks/folded-items.web");

    await browser.keepFolded("items", alex, [party.id]);

    expect(browser.readFolded("items", alex)).toEqual([party.id]);
    expect(browser.readFolded("headings", alex)).toBeUndefined();
    expect(browser.readFolded("items", sam)).toBeUndefined();
  });

  it("are none when the browser keeps nothing", async () => {
    const failing = () => {
      throw new DOMException("The browser keeps nothing", "SecurityError");
    };
    vi.stubGlobal("localStorage", { getItem: failing, setItem: failing });
    const browser = await import("../src/tasks/folded-items.web");

    await browser.keepFolded("items", alex, [party.id]);

    expect(browser.readFolded("items", alex)).toBeUndefined();
  });
});

describe("opening the sections at the end of a space's list", () => {
  const other = "019a8f4e-5c00-7000-8000-0000000000a2";

  it("keeps every section folded until it's opened", async () => {
    const app = await launchApp();

    expect([...app.openSectionsOf(alex)]).toEqual([]);
  });

  it("opens a section, folds it again, and tells whoever listens each time", async () => {
    const app = await launchApp();
    const notes = app.sectionKey(space, "notes");
    const heard = vi.fn();
    app.onFoldsChanged(heard);

    app.openSection(alex, notes, true);
    expect([...app.openSectionsOf(alex)]).toEqual([notes]);

    app.openSection(alex, notes, false);
    expect([...app.openSectionsOf(alex)]).toEqual([]);
    expect(heard).toHaveBeenCalledTimes(2);
  });

  it("opens only the section asked, of only the space asked", async () => {
    const app = await launchApp();

    app.openSection(alex, app.sectionKey(space, "notes"), true);

    const opened = app.openSectionsOf(alex);
    expect(opened.has(app.sectionKey(space, "notes"))).toBe(true);
    expect(opened.has(app.sectionKey(space, "events"))).toBe(false);
    expect(opened.has(app.sectionKey(other, "notes"))).toBe(false);
  });

  it("changes nothing when a section is already as asked", async () => {
    const app = await launchApp();
    const before = app.openSectionsOf(alex);
    const heard = vi.fn();
    app.onFoldsChanged(heard);

    app.openSection(alex, app.sectionKey(space, "events"), false);

    expect(app.openSectionsOf(alex)).toBe(before);
    expect(heard).not.toHaveBeenCalled();
  });

  it("is remembered by the device for each member apart, and each space's sections apart", async () => {
    const app = await launchApp();
    app.openSection(alex, app.sectionKey(space, "notes"), true);
    app.openSection(sam, app.sectionKey(other, "events"), true);

    await vi.waitFor(async () =>
      expect([...(await launchApp()).openSectionsOf(alex)]).toEqual([
        app.sectionKey(space, "notes"),
      ]),
    );
    expect([...(await launchApp()).openSectionsOf(sam)]).toEqual([app.sectionKey(other, "events")]);
  });

  it.each(["not JSON", '{"notes":true}'])(
    "starts with every section folded when the device kept %s",
    async (kept) => {
      unreadable.value = kept;

      expect([...(await launchApp()).openSectionsOf(alex)]).toEqual([]);
    },
  );
});
