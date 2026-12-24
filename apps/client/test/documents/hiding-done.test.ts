import { change, newId } from "@foyer/shared/documents";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { messages } from "../../src/documents/frame/messages";
import { Store } from "../../src/documents/frame/store";
import type { Step } from "../../src/documents/frame/trail";
import { Holding } from "../../src/documents/moving/holding";
import { Paper } from "../../src/documents/writing/paper";
import { putsAwayDone } from "../../src/documents/writing/putting-away";
import { PretendDevice } from "./pretend-device";

const aFewSeconds = 5_000;

let device: PretendDevice;
let holding: Holding;
let home: string;
let made = 0;

beforeEach(async () => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 22, 9) });
  device = await new PretendDevice("/new").open();
  holding = new Holding(device.editor, device.household);
  home = device.home;
  made = 0;
});
afterEach(async () => {
  messages.drop();
  await device.close();
  vi.useRealTimers();
});

const place = () => {
  made += 1;
  return `a${made}`;
};

function add(title: string, { parentId = home, task = true, starts = "" } = {}): string {
  const itemId = newId();
  const when = starts ? { when: { starts, ends: "", timeZone: "" } } : {};
  const value = { itemId, parentId, position: place(), title, task, ...when };
  device.make(change({ case: "itemCreate", value }));
  return itemId;
}

function addDone(title: string, parentId = home): string {
  const id = add(title, { parentId });
  tick(id);
  return id;
}

function write(text: string, kind = LineKind.TEXT, parentId = home): string {
  const lineId = newId();
  const value = { lineId, parentId, position: place(), kind, text };
  device.make(change({ case: "lineCreate", value }));
  return lineId;
}

function tick(id: string, ticked = true) {
  vi.advanceTimersByTime(10);
  device.editor.tick(id, "", ticked);
}

function setsShowDone(showDone: boolean, spaceId = home) {
  device.make(change({ case: "spaceSetShowDone", value: { spaceId, showDone } }));
}

function martaHidesDone() {
  const space = { kind: SpaceKind.ORDINARY, shared: true, colour: "sage", showDone: false };
  device.send({ case: "item", value: { id: home, spaceId: home, title: "Home", space } });
}

function openLater(id = home): Paper {
  vi.advanceTimersByTime(aFewSeconds);
  const paper = new Paper(id, id);
  device.editor.shown(paper);
  return paper;
}

function said(id: string): string {
  return device.found(id)?.title ?? device.line(id)?.text ?? "";
}

function shown(paper: Paper): string[] {
  return paper
    .rows(device.view)
    .flatMap(({ row, inside }) => [
      said(row.id),
      ...inside.map((each) => `- ${said(each.row.id)}`),
    ]);
}

const stored = (id = home) => device.view.rowsIn(id).map((row) => said(row.id));

describe("the page of a space that hides its done tasks", () => {
  it("leaves them out, and shows text, headings and what isn't a task", () => {
    write("Hallway", LineKind.HEADING);
    addDone("Paint the hallway");
    add("Hang the mirror");
    write("The key is under the mat");
    add("Plumber", { task: false, starts: "2026-12-01" });
    const paper = openLater();
    expect(shown(paper)).toContain("Paint the hallway");

    setsShowDone(false);
    expect(shown(paper)).toEqual([
      "Hallway",
      "Hang the mirror",
      "The key is under the mat",
      "Plumber",
    ]);

    setsShowDone(true);
    expect(shown(paper)).toContain("Paint the hallway");
  });

  it("keeps a done task while something inside it is still to see", () => {
    const boiler = add("Fix the boiler");
    const call = add("Call the plumber", { parentId: boiler });
    addDone("Find the invoice", boiler);
    write("It leaks", LineKind.TEXT, boiler);
    tick(boiler);
    setsShowDone(false);
    const paper = openLater();
    paper.unfold(boiler);
    expect(shown(paper)).toEqual(["Fix the boiler", "- Call the plumber"]);

    tick(call);
    paper.putAway(device.view);

    expect(shown(paper)).toEqual([]);
  });

  it("is the only page they're left out of", () => {
    const boiler = add("Fix the boiler");
    addDone("Find the invoice", boiler);
    addDone("Buy stamps", device.inbox);
    setsShowDone(false);

    expect(shown(openLater(boiler))).toEqual(["Find the invoice"]);
    expect(shown(openLater(device.inbox))).toEqual(["Buy stamps"]);
  });

  it("shows a task again once someone else unticks it", () => {
    const mirror = addDone("Hang the mirror");
    setsShowDone(false);
    const paper = openLater();

    tick(mirror, false);

    expect(shown(paper)).toEqual(["Hang the mirror"]);
  });
});

describe("a task done on the page of a space that hides them", () => {
  let mirror: string;
  let shelf: string;
  let paper: Paper;
  let stop: () => void;
  const parts = { opened: new Store<Step | null>(null), inSight: new Store(true) };

  beforeEach(() => {
    mirror = add("Hang the mirror");
    shelf = add("Put up the shelf");
    setsShowDone(false);
    paper = openLater();
    stop = putsAwayDone(paper, device.household, { editor: device.editor, holding, parts });
  });
  afterEach(() => {
    stop();
    parts.opened.set(null);
    parts.inSight.set(true);
  });

  const waitABit = () => vi.advanceTimersByTime(aFewSeconds);

  it("stays for a few seconds, so it can be unticked", () => {
    tick(mirror);
    vi.advanceTimersByTime(3_000);
    expect(shown(paper)).toEqual(["Hang the mirror", "Put up the shelf"]);

    waitABit();

    expect(shown(paper)).toEqual(["Put up the shelf"]);
  });

  it("stays to do when it's unticked in time", () => {
    tick(mirror);
    vi.advanceTimersByTime(3_000);
    tick(mirror, false);
    waitABit();

    expect(shown(paper)).toContain("Hang the mirror");
  });

  it("waits for the next one, and for typing elsewhere on the page", () => {
    tick(mirror);
    vi.advanceTimersByTime(3_000);
    tick(shelf);
    vi.advanceTimersByTime(3_000);
    expect(shown(paper)).toHaveLength(2);
    device.editor.add(paper);
    device.type("Buy screws");
    vi.advanceTimersByTime(3_000);
    expect(shown(paper)).toHaveLength(3);

    waitABit();

    expect(shown(paper)).toEqual(["Buy screws"]);
  });

  it("stays while someone types in it", () => {
    device.tap(paper, mirror);
    tick(mirror);
    waitABit();
    expect(shown(paper)).toContain("Hang the mirror");

    device.editor.stop();
    waitABit();

    expect(shown(paper)).not.toContain("Hang the mirror");
  });

  it("stays while rows are chosen", () => {
    tick(mirror);
    holding.choose(paper, shelf);
    waitABit();
    expect(shown(paper)).toContain("Hang the mirror");

    holding.stop();
    waitABit();

    expect(shown(paper)).not.toContain("Hang the mirror");
  });

  it("stays while its page is open, and while another covers the list", () => {
    tick(mirror);
    parts.opened.set({ id: mirror, way: "row" });
    waitABit();
    expect(shown(paper)).toContain("Hang the mirror");

    parts.inSight.set(false);
    parts.opened.set(null);
    waitABit();
    expect(shown(paper)).toContain("Hang the mirror");

    parts.inSight.set(true);
    waitABit();

    expect(shown(paper)).not.toContain("Hang the mirror");
  });

  it("goes at once when someone hides what's done", () => {
    setsShowDone(true);
    tick(mirror);

    device.editor.setSpaceShowDone(home, false);

    expect(shown(paper)).toEqual(["Put up the shelf"]);
  });
});

describe("writing where done tasks are left out", () => {
  it("joins a line to the one above it on the page", () => {
    const hallway = write("Paint the hallway");
    addDone("Buy paint");
    const white = write(", white");
    setsShowDone(false);
    const paper = openLater();

    device.editor.goToRow(paper, white, 0);
    device.editor.press("Backspace", false);

    expect(shown(paper)).toEqual(["Paint the hallway, white"]);
    expect(device.editor.on.get()?.id).toBe(hallway);
  });

  it("adds a row like the last one on the page, right after it", () => {
    write("Paint", LineKind.BULLET);
    addDone("");
    setsShowDone(false);
    const paper = openLater();

    device.editor.add(paper);
    device.type("Brushes");
    expect(device.line(device.editor.on.get()?.id ?? "")?.kind).toBe(LineKind.BULLET);
    device.editor.stop();

    expect(shown(paper)).toEqual(["Paint", "Brushes"]);
  });

  it("goes from the title to the first line on the page when it's empty", () => {
    addDone("Buy paint");
    const empty = write("");
    write("Brushes");
    setsShowDone(false);
    const paper = openLater();

    device.editor.goToRow(paper, null, 99);
    device.editor.press("Enter", false);

    expect(device.editor.on.get()?.id).toBe(empty);
  });

  it("stops in a done task that someone else hides", () => {
    const paint = addDone("Buy paint");
    const paper = openLater();
    device.tap(paper, paint);

    martaHidesDone();

    expect(shown(paper)).toEqual([]);
    expect(device.editor.on.get()).toBeNull();
  });
});

describe("moving rows where done tasks are left out", () => {
  let paper: Paper;
  let rows: Record<"mirror" | "hallway" | "shelf", string>;

  beforeEach(() => {
    const mirror = add("Hang the mirror");
    addDone("Buy screws");
    const hallway = write("Hallway", LineKind.HEADING);
    addDone("Buy paint");
    const shelf = add("Put up the shelf");
    rows = { mirror, hallway, shelf };
    setsShowDone(false);
    paper = openLater();
  });

  it("steps past the row above it on the page", () => {
    device.editor.moves.step(paper, [rows.hallway], "up");

    expect(shown(paper)).toEqual(["Hallway", "Put up the shelf", "Hang the mirror"]);
  });

  it("changes nothing when rows land where they were on the page", () => {
    const before = stored();

    const { moves } = device.editor;
    const landing = { parentId: home, after: rows.mirror };

    expect(moves.land(paper, moves.heldWith(paper, rows.hallway), landing)).toBe(false);
    expect(stored()).toEqual(before);
    expect(messages.shown.get()).toBeNull();
  });

  it("puts a row inside the item above it on the page", () => {
    addDone("Buy a lamp");
    const hooks = add("Buy hooks");
    vi.advanceTimersByTime(aFewSeconds);
    paper.putAway(device.view);

    device.tap(paper, hooks);
    expect(device.editor.placesFor(device.editor.on.get()).inside).toBe(true);
    device.editor.putInside();

    expect(stored(rows.shelf)).toEqual(["Buy hooks"]);
  });

  it("takes what's left out under a heading along with it", () => {
    const garden = newId();
    const value = { spaceId: garden, name: "Garden", colour: "teal" };
    device.make(change({ case: "spaceCreate", value }));

    holding.choose(paper, rows.hallway);
    expect(holding.chosen.get()?.ids).toEqual([rows.hallway, rows.shelf]);
    holding.send(garden);

    expect(stored(garden)).toEqual(["Hallway", "Buy paint", "Put up the shelf"]);
    expect(messages.shown.get()?.words).toContain("2 lines");
  });

  it("never deletes what isn't in sight", () => {
    holding.choose(paper, rows.hallway);
    holding.delete();

    expect(stored()).toEqual(["Hang the mirror", "Buy screws", "Buy paint"]);
  });
});
