import { change, newId } from "@foyer/shared";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { messages } from "../src/frame/messages";
import type { Photo } from "../src/pictures/photos";
import { pageRows } from "../src/writing/page-rows";
import { Paper } from "../src/writing/paper";
import type { Spot } from "../src/writing/spot";
import { noPhotos, PretendDevice } from "./pretend-device";

type Prepared = Photo | "inCloud" | null;

const photo: Photo = {
  picture: new Uint8Array([1]),
  thumbnail: new Uint8Array([1]),
  width: 1200,
  height: 800,
};
const aMoment = 200;
const aWhile = 2_000;

let device: PretendDevice;
let paper: Paper;
let preparing: Map<string, (photo: Prepared | Promise<Prepared>) => void>;
let made = 0;

beforeEach(async () => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 22, 9) });
  preparing = new Map();
  made = 0;
  const prepare = ({ name }: { name: string }) =>
    new Promise<Prepared>((resolve) => preparing.set(name, resolve));
  device = new PretendDevice("/", "USD", { ...noPhotos, prepare });
  await device.open();
  paper = new Paper(device.home, device.home);
  device.editor.shown(paper);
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

function write(text: string, parentId = device.home, kind = LineKind.TEXT): string {
  const lineId = newId();
  device.make(
    change({ case: "lineCreate", value: { lineId, parentId, position: place(), kind, text } }),
  );
  return lineId;
}

function add(title: string): string {
  const itemId = newId();
  const value = { itemId, parentId: device.home, position: place(), title, task: true };
  device.make(change({ case: "itemCreate", value }));
  return itemId;
}

function pick(...names: string[]) {
  const spot = device.editor.spot();
  if (!spot) throw new Error("Nobody is writing.");
  pickAt(spot, ...names);
}

function pickAt(spot: Spot, ...names: string[]) {
  device.editor.pictures.add(
    spot,
    names.map((name) => ({ name })),
  );
}

async function comes(name: string, prepared: Prepared = photo) {
  const ready = preparing.get(name);
  if (!ready) throw new Error(`Nobody is waiting for ${name}.`);
  ready(prepared);
  await passes(0);
}

const passes = (time: number) => vi.advanceTimersByTimeAsync(time);

function page(on = paper): string[] {
  const { view, editor } = device;
  return pageRows(on, view, editor.pictures.coming.all.get()).map(({ id, isComing }) => {
    if (isComing) return "(coming)";
    const line = view.rows.line.get(id);
    return line?.kind === LineKind.PICTURE
      ? "(picture)"
      : (line?.text ?? view.item(id)?.title ?? "");
  });
}

describe("a photo that takes long to come", () => {
  it("has a place on the page until it's there", async () => {
    device.tap(paper, write("The garden"));
    write("The wall");
    pick("bed");
    await passes(aWhile);
    expect(page()).toEqual(["The garden", "(coming)", "The wall"]);
    await comes("bed");
    expect(page()).toEqual(["The garden", "(picture)", "The wall"]);
  });

  it("has none when it's ready at once", async () => {
    device.tap(paper, write("The garden"));
    pick("bed");
    await passes(aMoment);
    expect(page()).toEqual(["The garden"]);
    await comes("bed");
    await passes(aWhile);
    expect(page()).toEqual(["The garden", "(picture)"]);
  });

  it("has none any more when it can't be added, and a message says why", async () => {
    device.tap(paper, write("The garden"));
    pick("bed");
    await passes(aWhile);
    await comes("bed", "inCloud");
    expect(page()).toEqual(["The garden"]);
    expect(messages.shown.get()?.words).toBe(
      "“bed” can’t be added now, because it’s still in iCloud. Try again once you’re online",
    );
  });

  it("has none any more when preparing it fails", async () => {
    device.tap(paper, write("The garden"));
    const spot = device.editor.spot();
    if (!spot) throw new Error("Nobody is writing.");
    const adding = device.editor.pictures.add(spot, [{ name: "bed" }]);
    await passes(aWhile);
    preparing.get("bed")?.(Promise.reject(new Error("It broke.")));
    await expect(adding).rejects.toThrow("It broke.");
    expect(page()).toEqual(["The garden"]);
  });

  it("goes under what someone goes on writing in the line they picked it from", async () => {
    write("The garden");
    device.editor.add(paper);
    pick("bed");
    await passes(aWhile);
    expect(page()).toEqual(["The garden", "", "(coming)"]);
    device.type("By the wall");
    device.editor.save();
    expect(page()).toEqual(["The garden", "By the wall", "(coming)"]);
    await comes("bed");
    expect(page()).toEqual(["The garden", "By the wall", "(picture)"]);
  });

  it("takes the place of the line it was picked from when that stays empty", async () => {
    write("The garden");
    device.editor.add(paper);
    pick("bed");
    await passes(aWhile);
    await comes("bed");
    expect(page()).toEqual(["The garden", "(picture)"]);
  });

  it("goes under the line above once the one it was picked from has gone", async () => {
    write("The garden");
    const empty = write("The gate");
    write("The wall");
    device.tap(paper, empty);
    pick("bed");
    device.editor.stop();
    device.make(change({ case: "delete", value: { id: empty } }));
    await passes(aWhile);
    expect(page()).toEqual(["The garden", "(coming)", "The wall"]);
  });

  it("goes last once the line it was picked from and the one above have gone", async () => {
    const garden = write("The garden");
    const gate = write("The gate");
    write("The wall");
    device.tap(paper, gate);
    pick("bed");
    device.editor.stop();
    device.make(
      change({ case: "delete", value: { id: gate } }),
      change({ case: "delete", value: { id: garden } }),
    );
    await passes(aWhile);
    expect(page()).toEqual(["The wall", "(coming)"]);
    await comes("bed");
    expect(page()).toEqual(["The wall", "(picture)"]);
  });

  it("goes first when it was picked from the title", async () => {
    write("The garden");
    device.editor.goToRow(paper, null, 0);
    pick("bed");
    await passes(aWhile);
    expect(page()).toEqual(["(coming)", "The garden"]);
  });
});

describe("someone typing as a photo comes", () => {
  const typed = () => {
    const { text, from, typing } = device.editor.on.get() ?? {};
    return typing && text !== undefined ? `${text.slice(0, from)}|${text.slice(from)}` : null;
  };

  it("goes on in the line they picked it from, once that has words", async () => {
    write("The garden");
    device.editor.add(paper);
    pick("bed");
    device.type("By the");
    await comes("bed");
    expect(typed()).toBe("By the|");
    device.type(" wall");
    device.editor.stop();
    expect(page()).toEqual(["The garden", "By the wall", "(picture)"]);
  });

  it("goes on in a line that was there without words, and loses none of them", async () => {
    write("The garden");
    device.tap(paper, write(""));
    pick("bed");
    device.type("By");
    await comes("bed");
    expect(typed()).toBe("By|");
    device.editor.stop();
    expect(page()).toEqual(["The garden", "By", "(picture)"]);
  });

  it("goes on in a line that had words before they picked it", async () => {
    device.tap(paper, write("The garden"));
    pick("bed");
    await comes("bed");
    expect(typed()).toBe("The garden|");
  });

  it("goes to its caption when the line they picked it from is empty", async () => {
    write("The garden");
    device.editor.add(paper);
    pick("bed");
    await comes("bed");
    expect(typed()).toBe("|");
    device.type("June");
    device.editor.stop();
    expect(device.view.rowsIn(device.home).at(-1)).toMatchObject({ line: { text: "June" } });
    expect(page()).toEqual(["The garden", "(picture)"]);
  });

  it("goes on in the caption of one that came before it", async () => {
    device.tap(paper, write("The garden"));
    pick("bed", "pots");
    await comes("bed");
    const bed = device.view.rowsIn(device.home).at(-1)?.id ?? "";
    device.tap(paper, bed);
    await comes("pots");
    expect(device.editor.on.get()).toMatchObject({ id: bed, typing: true });
    expect(page()).toEqual(["The garden", "(picture)", "(picture)"]);
  });
});

describe("a page someone leaves before its photo comes", () => {
  const goHome = () => device.places.goTo([{ id: device.home, way: "place" }]);
  let line: string;

  beforeEach(() => {
    goHome();
    line = write("The shed. By the wall");
  });

  function open(id: string): Paper {
    device.editor.open({ paper, id, parentId: device.home, isTitle: false });
    const opened = new Paper(id, id);
    device.editor.shown(opened);
    return opened;
  }

  async function leave(left: Paper) {
    goHome();
    device.editor.left(left);
    await passes(aWhile);
  }

  it("stays a page, with the photo in it, when it was opened from a line", async () => {
    const shed = open(line);
    pick("bed");
    await leave(shed);
    expect(device.found(line)?.title).toBe("The shed.");
    await comes("bed");
    await passes(aWhile);
    expect(page(shed)).toEqual(["By the wall", "(picture)"]);
    expect(page()).toEqual(["The shed."]);
    expect(messages.shown.get()).toBeNull();
  });

  it("is the line it was once the photo can't be added", async () => {
    const shed = open(line);
    pick("bed");
    await leave(shed);
    const { waiting } = device;
    await comes("bed", "inCloud");
    await passes(aWhile);
    expect(device.found(line)).toBeUndefined();
    expect(page()).toEqual(["The shed. By the wall"]);
    expect(device.waiting).toBe(waiting);
  });

  it("stays while any of several photos can still come", async () => {
    const shed = open(line);
    pick("bed", "pots");
    await leave(shed);
    await comes("bed", null);
    await passes(aWhile);
    expect(device.found(line)).toBeDefined();
    await comes("pots");
    await passes(aWhile);
    expect(page(shed)).toEqual(["By the wall", "(picture)"]);
  });

  it("stays when they open another line meanwhile", async () => {
    const gate = write("The gate");
    const shed = open(line);
    pick("bed");
    await leave(shed);
    await leave(open(gate));
    expect(page()).toEqual(["The shed.", "The gate"]);
    await comes("bed");
    expect(page(shed)).toEqual(["By the wall", "(picture)"]);
  });

  it("stays when they take back something else meanwhile", async () => {
    const shed = open(write("The shed"));
    device.type("Nails");
    device.editor.type(device.editor.on.get()?.id ?? "", "", 0);
    pick("bed");
    await leave(shed);
    device.tap(paper, line);
    device.type("s");
    device.editor.takeBack();
    await passes(aWhile);
    await comes("bed");
    expect(page(shed)).toEqual(["(picture)"]);
  });

  describe("when nothing is left of what was in it", () => {
    let shed: string;
    let opened: Paper;

    beforeEach(async () => {
      shed = newId();
      const value = { itemId: shed, parentId: device.home, position: place(), title: "Tools" };
      device.make(change({ case: "itemCreate", value }));
      opened = open(shed);
      device.editor.add(opened);
      device.type("Saw");
      device.editor.type(device.editor.on.get()?.id ?? "", "", 0);
      pick("bed");
      await leave(opened);
    });

    it("stays a page, with the photo in it", async () => {
      expect(device.found(shed)?.title).toBe("Tools");
      await comes("bed");
      await passes(aWhile);
      expect(page(opened)).toEqual(["(picture)"]);
    });

    it("stays one when its row is left too", async () => {
      device.tap(paper, shed);
      device.editor.stop();
      await comes("bed");
      expect(page(opened)).toEqual(["(picture)"]);
    });

    it("stays one when it's a task no longer", async () => {
      device.tap(paper, shed);
      device.editor.makeTask(true);
      device.editor.makeTask(false);
      device.editor.stop();
      await comes("bed");
      expect(page(opened)).toEqual(["(picture)"]);
    });

    it("is text once the photo can't be added", async () => {
      await comes("bed", null);
      await passes(aWhile);
      expect(device.found(shed)).toBeUndefined();
      expect(device.line(shed)?.text).toBe("Tools");
    });
  });

  describe("when it's a space without a name", () => {
    function start(): Paper {
      device.editor.addSpace();
      const { id = "" } = device.places.place.get().trail.at(-1) ?? {};
      const space = new Paper(id, id);
      device.editor.shown(space);
      return space;
    }

    it("stays, with the photo in it", async () => {
      const space = start();
      pick("bed");
      await leave(space);
      await comes("bed");
      await passes(aWhile);
      expect(page(space)).toEqual(["(picture)"]);
    });

    it("stays when they start another one meanwhile", async () => {
      const space = start();
      pick("bed");
      start();
      await comes("bed");
      expect(page(space)).toEqual(["(picture)"]);
    });

    it("goes once the photo can't be added", async () => {
      const space = start();
      pick("bed");
      await leave(space);
      expect(device.found(space.id)).toBeDefined();
      await comes("bed", null);
      await passes(aWhile);
      expect(device.found(space.id)).toBeUndefined();
    });
  });

  it("says that its photo wasn't added once it's deleted", async () => {
    const shed = open(line);
    pick("bed");
    await leave(shed);
    device.editor.moves.delete([line]);
    await comes("bed");
    expect(messages.shown.get()?.words).toBe("“bed” wasn’t added, because its page is gone");
    expect(page()).toEqual([]);
  });

  it("says which of several photos weren't added once it's deleted", async () => {
    const shed = open(line);
    pick("bed", "pots", "gate");
    await comes("bed");
    await leave(shed);
    device.make(change({ case: "delete", value: { id: line } }));
    await comes("pots");
    expect(messages.shown.get()?.words).toBe(
      "“pots” and “gate” weren’t added, because their page is gone",
    );
  });
});

describe("several photos that take long to come", () => {
  it("each have a place, which each photo takes as it's ready", async () => {
    device.tap(paper, write("The garden"));
    write("The wall");
    pick("bed", "pots", "gate");
    await passes(aWhile);
    expect(page()).toEqual(["The garden", "(coming)", "(coming)", "(coming)", "The wall"]);
    await comes("bed");
    expect(page()).toEqual(["The garden", "(picture)", "(coming)", "(coming)", "The wall"]);
    await comes("pots", null);
    expect(page()).toEqual(["The garden", "(picture)", "(coming)", "The wall"]);
    await comes("gate");
    expect(page()).toEqual(["The garden", "(picture)", "(picture)", "The wall"]);
  });

  it("have none while each is ready at once, however many there are", async () => {
    device.tap(paper, write("The garden"));
    const names = ["bed", "pots", "gate", "wall"];
    pick(...names);
    for (const name of names) {
      await passes(aMoment);
      expect(page()).not.toContain("(coming)");
      await comes(name);
    }
    expect(page()).toEqual(["The garden", ...names.map(() => "(picture)")]);
  });

  it("stay in the order they were picked in, one pick after another", async () => {
    device.tap(paper, write("The garden"));
    pick("bed");
    pick("pots");
    await passes(aWhile);
    expect(page()).toEqual(["The garden", "(coming)", "(coming)"]);
    await comes("bed", { ...photo, width: 1000 });
    await comes("pots", { ...photo, width: 900 });
    const lines = [...device.view.rowsIn(device.home)];
    const widths = lines.map((row) => row.is === "line" && row.line.picture?.width);
    expect(widths.slice(1)).toEqual([1000, 900]);
  });
});

describe("a photo that takes long to come to an item", () => {
  let shed: string;
  let nails: string;

  beforeEach(() => {
    shed = add("The shed");
    nails = newId();
    const value = { itemId: nails, parentId: shed, position: "a1", title: "Nails", task: true };
    device.make(change({ case: "itemCreate", value }));
    add("The wall");
  });

  it("has a place under it only while it's unfolded, where it was picked", async () => {
    paper.unfold(shed);
    pickAt({ paper, parentId: shed, rowId: nails, aboveId: null }, "bed");
    await passes(aWhile);
    expect(page()).toEqual(["The shed", "Nails", "(coming)", "The wall"]);
    paper.turn(shed);
    expect(page()).toEqual(["The shed", "The wall"]);
  });

  it("has a place on the item's own page, and not where the item is a row", async () => {
    const own = new Paper(shed, shed);
    paper.unfold(shed);
    pickAt({ paper: own, parentId: shed, rowId: nails, aboveId: null }, "bed");
    await passes(aWhile);
    expect(page(own)).toEqual(["Nails", "(coming)"]);
    expect(page()).toEqual(["The shed", "Nails", "The wall"]);
  });

  it("goes under the nearest row the page shows when it goes after one it doesn't", async () => {
    const hidden = write("Two sizes", shed);
    paper.unfold(shed);
    pickAt({ paper, parentId: shed, rowId: hidden, aboveId: nails }, "bed");
    await passes(aWhile);
    expect(page()).toEqual(["The shed", "Nails", "(coming)", "The wall"]);
  });
});
