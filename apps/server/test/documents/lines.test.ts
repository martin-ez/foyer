import { reset } from "cloudflare:test";
import { newId } from "@foyer/shared/documents";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  change,
  checkDevices,
  type Device,
  itemCreate,
  join,
  lineCreate,
  makeSpace,
} from "./device";

const noThing = "There's no such item or line.";
const minute = 60 * 1000;

let alex: Device;
let sam: Device;
let home: string;

beforeEach(async () => {
  alex = await join("Alex");
  sam = await join("Sam");
  home = await makeSpace(alex, "Home");
  await makeSpace(alex, "Personal", false);
  await sam.sync();
});

afterEach(async () => {
  await checkDevices();
  await reset();
});

const syncBoth = () => Promise.all([alex.sync(), sam.sync()]);

const picture = () => ({ pictureId: newId(), width: 1600, height: 1200 });

describe("adding a line", () => {
  it("shows every kind of line to everyone who sees its space, in order", async () => {
    const kinds = [
      LineKind.HEADING,
      LineKind.TEXT,
      LineKind.SMALL_HEADING,
      LineKind.BULLET,
      LineKind.NUMBER,
    ];
    const lines = kinds.map((kind) => ({ id: newId(), kind }));
    const shown = { id: newId(), picture: picture() };

    await alex.make(
      ...lines.map(({ id, kind }) => lineCreate(id, home, `Kind *${kind}*`, { kind })),
      lineCreate(shown.id, home, "The view", { kind: LineKind.PICTURE, picture: shown.picture }),
    );

    await sam.sync();
    expect(sam.rowsOf(home)).toEqual([...lines, shown].map(({ id }) => id));
    for (const { id, kind } of lines) {
      const line = { kind, text: `Kind *${kind}*`, parentId: home, createdBy: alex.memberId };
      expect(sam.lines.get(id)).toMatchObject(line);
    }
    expect(sam.lines.get(shown.id)).toMatchObject({ text: "The view", picture: shown.picture });
  });

  it("keeps one in a private space to its owner", async () => {
    const [id, inside, item] = [newId(), newId(), newId()];
    const inbox = alex.space(SpaceKind.INBOX);

    await alex.make(
      lineCreate(id, inbox, "Gift ideas"),
      itemCreate(item, alex.space("Personal")),
      lineCreate(inside, item, "A kite"),
    );

    await syncBoth();
    for (const line of [id, inside]) {
      expect(alex.lines.has(line)).toBe(true);
      expect(sam.lines.has(line)).toBe(false);
    }
    expect(await sam.make(lineCreate(newId(), inbox, "Hello"))).toEqual([noThing]);
    expect(await sam.make(lineCreate(newId(), item, "Hello"))).toEqual([noThing]);
  });

  it("keeps a style it doesn't know", async () => {
    const id = newId();
    await alex.make(lineCreate(id, home, "Meet [at **noon**](underline:red)"));

    await sam.sync();
    expect(sam.lines.get(id)?.text).toBe("Meet [at **noon**](underline:red)");
  });

  it("refuses one that can't be, or whose id was used", async () => {
    const [used, erased] = [newId(), newId()];
    await alex.make(itemCreate(used, home), lineCreate(erased, home, "Milk"));

    expect(
      await alex.make(
        lineCreate("line", home, "Milk"),
        lineCreate(used, home, "Milk"),
        lineCreate(erased, home, "Milk"),
        lineCreate(newId(), newId(), "Milk"),
        lineCreate(newId(), home, "Milk\nEggs"),
        lineCreate(newId(), home, "Milk", { kind: LineKind.UNSPECIFIED }),
        lineCreate(newId(), home, "Milk", { kind: 99 as LineKind }),
        lineCreate(newId(), home, "Milk", { position: "V0" }),
        lineCreate(newId(), home, "", { kind: LineKind.PICTURE }),
        lineCreate(newId(), home, "", { picture: picture() }),
        lineCreate(newId(), home, "", {
          kind: LineKind.PICTURE,
          picture: { ...picture(), pictureId: "view" },
        }),
        lineCreate(newId(), home, "", {
          kind: LineKind.PICTURE,
          picture: { ...picture(), height: 0 },
        }),
        lineCreate(newId(), home, "Rent", { budgetKind: 1 }),
      ),
    ).toEqual([
      "A new item's or line's id must be a UUID version 7.",
      "An item or a line with this id already exists.",
      "An item or a line with this id already exists.",
      noThing,
      "A line can't hold line breaks.",
      "There's no such kind of line.",
      "There's no such kind of line.",
      "A position is made of 0-9, A-Z and a-z, doesn't end in 0, and is at most 1,000 long.",
      "A picture's line has its picture, and no other line has one.",
      "A picture's line has its picture, and no other line has one.",
      "A picture's id must be a UUID version 7.",
      "A picture has a width and a height.",
      "Only a line at the top of the Budget is in the section of a kind.",
    ]);
  });
});

describe("changing a line", () => {
  it("shows its new words and kind to everyone who sees it", async () => {
    const id = newId();
    await alex.make(lineCreate(id, home, "Milk"));

    expect(
      await sam.make(
        change("lineSetText", { lineId: id, text: "**Oat** milk" }),
        change("lineSetKind", { lineId: id, kind: LineKind.BULLET }),
      ),
    ).toEqual([null, null]);

    await alex.sync();
    expect(alex.lines.get(id)).toMatchObject({ text: "**Oat** milk", kind: LineKind.BULLET });
  });

  it("keeps the change made last, of its words and of its kind, whenever they arrive", async () => {
    const id = newId();
    await alex.make(lineCreate(id, home, "Milk"));
    const now = Date.now();
    const words = (text: string) => change("lineSetText", { lineId: id, text });

    await alex.makeAt(now - minute, words("Later"));
    await sam.makeAt(now - 2 * minute, words("Earlier"));
    await sam.makeAt(
      now - 2 * minute,
      change("lineSetKind", { lineId: id, kind: LineKind.HEADING }),
    );

    await alex.sync();
    expect(alex.lines.get(id)).toMatchObject({ text: "Later", kind: LineKind.HEADING });
  });

  it("changes a picture's caption, but never turns it into something else", async () => {
    const [shown, line] = [newId(), newId()];
    const kind = LineKind.PICTURE;
    await alex.make(
      lineCreate(shown, home, "", { kind, picture: picture() }),
      lineCreate(line, home, "Milk"),
    );
    const never = "A picture can't turn into another kind of line, or another kind into a picture.";

    expect(
      await alex.make(
        change("lineSetText", { lineId: shown, text: "The *view*" }),
        change("lineSetKind", { lineId: shown, kind: LineKind.TEXT }),
        change("lineSetKind", { lineId: line, kind }),
        change("lineTurnIntoItem", { lineId: shown, title: "The view" }),
      ),
    ).toEqual([null, never, never, "A picture can't turn into an item."]);

    await sam.sync();
    expect(sam.lines.get(shown)).toMatchObject({ kind, text: "The *view*" });
  });

  it("refuses what a line can't be, and any change to one the member can't see", async () => {
    const [id, secret] = [newId(), newId()];
    await alex.make(
      lineCreate(id, home, "Milk"),
      lineCreate(secret, alex.space(SpaceKind.INBOX), "A kite"),
    );

    expect(
      await alex.make(
        change("lineSetText", { lineId: id, text: "_Milk_" }),
        change("lineSetText", { lineId: id, text: "a".repeat(10_001) }),
        change("lineSetKind", { lineId: id, kind: 99 as LineKind }),
        change("lineTurnIntoItem", { lineId: id, title: "a".repeat(501) }),
      ),
    ).toEqual([
      "A line can only hold bold, italic and marks, with anything else escaped.",
      "A line can't be longer than 10,000 characters.",
      "There's no such kind of line.",
      "A title can't be longer than 500 characters.",
    ]);
    expect(
      await sam.make(
        change("lineSetText", { lineId: secret, text: "Found" }),
        change("lineSetKind", { lineId: secret, kind: LineKind.BULLET }),
        change("lineTurnIntoItem", { lineId: secret, title: "Found" }),
        change("lineSetText", { lineId: newId(), text: "Found" }),
      ),
    ).toEqual([noThing, noThing, noThing, noThing]);
  });
});

describe("turning a line into an item", () => {
  it("keeps its id, its place and who wrote it, for everyone who sees it", async () => {
    const [before, id, after] = [newId(), newId(), newId()];
    await alex.make(
      lineCreate(before, home, "Before"),
      lineCreate(id, home, "Call the plumber", { kind: LineKind.BULLET }),
      lineCreate(after, home, "After"),
    );
    await sam.sync();

    expect(
      await sam.make(
        change("lineTurnIntoItem", { lineId: id, title: " Call the plumber ", task: true }),
      ),
    ).toEqual([null]);

    await syncBoth();
    for (const device of [alex, sam]) {
      expect(device.lines.has(id)).toBe(false);
      expect(device.items.get(id)).toMatchObject({
        title: "Call the plumber",
        task: true,
        createdBy: alex.memberId,
      });
      expect(device.rowsOf(home)).toEqual([before, id, after]);
    }
  });

  it("leaves a change on its way to the line without effect, and a second turn too", async () => {
    const id = newId();
    const turn = change("lineTurnIntoItem", { lineId: id, title: "Call the plumber" });
    await alex.make(lineCreate(id, home, "Call the plumber"), turn);

    expect(
      await sam.make(change("lineSetText", { lineId: id, text: "Call the electrician" }), turn),
    ).toEqual([null, null]);

    await alex.sync();
    expect(alex.items.get(id)?.title).toBe("Call the plumber");
  });

  it("can go back and forth, and only its owner sees any of it in a private space", async () => {
    const id = newId();
    await alex.make(
      lineCreate(id, alex.space("Personal"), "A kite"),
      change("lineTurnIntoItem", { lineId: id, title: "A kite" }),
      change("itemTurnIntoText", { itemId: id }),
      change("lineTurnIntoItem", { lineId: id, title: "A red kite" }),
    );

    await syncBoth();
    expect(alex.items.get(id)?.title).toBe("A red kite");
    expect(alex.lines.has(id)).toBe(false);
    expect(sam.has(id)).toBe(false);
    expect((await sam.pull(0n)).rows.some(({ row }) => row.case === "gone")).toBe(false);
  });
});

describe("linking to an item", () => {
  it("keeps a link to something others can't see, and tells them nothing of it", async () => {
    const [secret, line] = [newId(), newId()];
    await alex.make(
      itemCreate(secret, alex.space("Personal"), { title: "A kite" }),
      lineCreate(line, home, `For Sam: [](item:${secret})`),
    );

    await sam.sync();
    expect(sam.lines.get(line)?.text).toBe(`For Sam: [](item:${secret})`);
    expect(sam.has(secret)).toBe(false);
    expect(await sam.make(change("itemSetTitle", { itemId: secret, title: "?" }))).toEqual([
      noThing,
    ]);
  });

  it("doesn't turn a line the member can't see into an item", async () => {
    const secret = newId();
    await alex.make(lineCreate(secret, alex.space("Personal"), "A kite"));

    expect(await sam.make(lineCreate(newId(), home, `See [](item:${secret})`))).toEqual([null]);

    await alex.sync();
    expect(alex.lines.has(secret)).toBe(true);
  });
});
