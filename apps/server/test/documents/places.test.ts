import { reset } from "cloudflare:test";
import { newId, orderBetween } from "@foyer/shared/documents";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  change,
  checkDevices,
  type Device,
  itemCreate,
  join,
  lineCreate,
  makeSpace,
  runAlarm,
} from "./device";

const noThing = "There's no such item or line.";
const minute = 60 * 1000;
const day = 24 * 60 * minute;

let alex: Device;
let sam: Device;
let home: string;

beforeEach(async () => {
  alex = await join("Alex");
  sam = await join("Sam");
  home = await makeSpace(alex, "Home");
  await sam.sync();
});

afterEach(async () => {
  await checkDevices();
  vi.useRealTimers();
  await reset();
});

const syncBoth = () => Promise.all([alex.sync(), sam.sync()]);

const move = (id: string, parentId: string, position = "") =>
  change("move", { id, parentId, position });

const remove = (id: string) => change("delete", { id });

const restore = (id: string) => change("restore", { id });

/** Makes a task with a tick, and in it a line and an item that holds another line. */
async function makeTree(device: Device, parentId: string) {
  const [task, line, inner, innerLine] = [newId(), newId(), newId(), newId()];
  const made = [
    itemCreate(task, parentId, { task: true }),
    change("itemTick", { tickId: newId(), itemId: task }),
    lineCreate(line, task, "In the shed"),
    itemCreate(inner, task),
    lineCreate(innerLine, inner, "Deeper"),
  ];
  expect(await device.make(...made)).toEqual(made.map(() => null));
  return { task, line, inner, innerLine, all: [task, line, inner, innerLine] };
}

describe("moving something", () => {
  it("puts an item or a line where it was dropped, for everyone who sees it", async () => {
    const [first, second, third] = [newId(), newId(), newId()];
    await alex.make(
      lineCreate(first, home, "First"),
      itemCreate(second, home),
      lineCreate(third, home, "Third"),
    );
    await alex.sync();
    const start = alex.lines.get(first)?.position ?? null;

    expect(
      await alex.make(move(third, home, orderBetween(null, start)), move(first, second)),
    ).toEqual([null, null]);

    await syncBoth();
    for (const device of [alex, sam]) {
      expect(device.rowsOf(home)).toEqual([third, second]);
      expect(device.rowsOf(second)).toEqual([first]);
    }
  });

  it("takes everything inside along, out of others' sight into a private space", async () => {
    const tree = await makeTree(alex, home);
    await sam.sync();
    for (const id of tree.all) expect(sam.has(id)).toBe(true);
    expect(sam.ticks.size).toBe(1);

    await alex.make(move(tree.task, alex.space("Personal")));

    await syncBoth();
    for (const id of tree.all) {
      expect(alex.has(id)).toBe(true);
      expect(sam.has(id)).toBe(false);
    }
    expect(alex.items.get(tree.inner)?.spaceId).toBe(alex.space("Personal"));
    expect(alex.ticks.size).toBe(1);
    expect(sam.ticks.size).toBe(0);
    expect(await sam.make(move(tree.line, home), remove(tree.task))).toEqual([noThing, noThing]);
  });

  it("shows everyone what comes out of a private space, with what's inside and its ticks", async () => {
    const tree = await makeTree(alex, alex.space(SpaceKind.INBOX));
    await sam.sync();
    for (const id of tree.all) expect(sam.has(id)).toBe(false);

    await alex.make(move(tree.task, home));

    await sam.sync();
    expect(sam.rowsOf(home)).toEqual([tree.task]);
    for (const id of tree.all) expect(sam.has(id)).toBe(true);
    expect(sam.ticks.size).toBe(1);
  });

  it("keeps the move made last, whenever it arrives", async () => {
    const [id, first, second] = [newId(), newId(), newId()];
    await alex.make(
      itemCreate(first, home),
      itemCreate(second, home),
      lineCreate(id, home, "Milk"),
    );
    const now = Date.now();

    await alex.makeAt(now - minute, move(id, first));
    await sam.makeAt(now - 2 * minute, move(id, second));

    await alex.sync();
    expect(alex.rowsOf(first)).toEqual([id]);
    expect(alex.rowsOf(second)).toEqual([]);
  });

  it("keeps the move made last when a line turned into an item since, or back", async () => {
    const [id, other] = [newId(), newId()];
    await alex.make(itemCreate(other, home), lineCreate(id, home, "Bins"));
    await alex.make(move(id, other), change("lineTurnIntoItem", { lineId: id, title: "Bins" }));
    await sam.makeAt(Date.now() - minute, move(id, home));
    await sam.sync();
    expect(sam.items.get(id)?.parentId).toBe(other);

    await alex.make(change("itemTurnIntoText", { itemId: id }));
    await sam.makeAt(Date.now() - minute, move(id, home));
    await sam.sync();
    expect(sam.lines.get(id)?.parentId).toBe(other);
  });

  it("takes along what was deleted inside an item that became text", async () => {
    const personal = alex.space("Personal");
    const [id, inside] = [newId(), newId()];
    await alex.make(itemCreate(id, home), lineCreate(inside, id, "Secret"), remove(inside));
    await alex.make(change("itemTurnIntoText", { itemId: id }), move(id, personal));

    expect(await alex.make(restore(inside))).toEqual([null]);

    await syncBoth();
    expect(alex.lines.get(inside)).toMatchObject({ parentId: id, spaceId: personal });
    expect(sam.has(id)).toBe(false);
    expect(sam.has(inside)).toBe(false);
  });

  it("refuses a line into itself, which stays a line", async () => {
    const id = newId();
    await alex.make(lineCreate(id, home, "Bins"));

    expect(await alex.make(move(id, id))).toEqual(["Something can't go inside itself."]);

    await alex.sync();
    expect(alex.lines.has(id)).toBe(true);
  });

  it("keeps something off the rows of a document off them, until it's dropped in one", async () => {
    const [dinner, trip] = [newId(), newId()];
    await alex.make(
      itemCreate(dinner, home, { when: { starts: "2026-12-22" } }),
      itemCreate(trip, home),
      move(dinner, trip),
    );
    await alex.sync();
    expect(alex.items.get(dinner)).toMatchObject({ parentId: trip, position: "" });

    await alex.make(move(dinner, trip, "V"));
    await alex.sync();
    expect(alex.rowsOf(trip)).toEqual([dinner]);
  });

  it("refuses what can't move, and where something can't go", async () => {
    const tree = await makeTree(alex, home);
    const secret = newId();
    await alex.make(itemCreate(secret, alex.space(SpaceKind.INBOX)));

    expect(
      await sam.make(
        move(tree.task, tree.task),
        move(tree.task, tree.inner),
        move(home, sam.space("Personal")),
        move(tree.line, home, "V0"),
        move(tree.line, sam.space(SpaceKind.BUDGET)),
        move(tree.line, secret),
        move(secret, home),
        move(newId(), home),
      ),
    ).toEqual([
      "Something can't go inside itself.",
      "Something can't go inside itself.",
      "A space isn't something in a document.",
      "A position is made of 0-9, A-Z and a-z, doesn't end in 0, and is at most 1,000 long.",
      "Only budget items, and lines in their documents, go in the Budget.",
      noThing,
      noThing,
      noThing,
    ]);
  });
});

describe("deleting something", () => {
  it("hides it at once from everyone who saw it, with everything inside, and says who did it", async () => {
    const tree = await makeTree(alex, home);
    const line = newId();
    await alex.make(lineCreate(line, home, "Milk"));
    await sam.sync();

    expect(await sam.make(remove(tree.task), remove(line))).toEqual([null, null]);

    await syncBoth();
    for (const id of [...tree.all, line]) {
      expect(alex.has(id)).toBe(false);
      expect(sam.has(id)).toBe(false);
      expect(alex.deletedBy.get(id)).toBe(sam.memberId);
    }
    expect(alex.ticks.size).toBe(0);
  });

  it("leaves changes on their way to it without effect", async () => {
    const tree = await makeTree(alex, home);
    await alex.make(remove(tree.task));

    expect(
      await sam.make(
        change("itemSetTitle", { itemId: tree.task, title: "Later" }),
        change("itemTick", { tickId: newId(), itemId: tree.task }),
        change("lineSetText", { lineId: tree.line, text: "Later" }),
        move(tree.inner, home),
        remove(tree.task),
        lineCreate(newId(), tree.task, "Later"),
        move(home, tree.task),
      ),
    ).toEqual([
      null,
      null,
      null,
      null,
      null,
      "What it was in is deleted. Bring that back first.",
      "A space isn't something in a document.",
    ]);

    await alex.make(restore(tree.task));
    await alex.sync();
    expect(alex.items.get(tree.task)?.title).toBe("Bins");
  });

  it("refuses a space, and what the member can't see or that never was", async () => {
    const secret = newId();
    await alex.make(lineCreate(secret, alex.space("Personal"), "A kite"));

    expect(
      await sam.make(
        remove(home),
        remove(secret),
        restore(secret),
        remove(newId()),
        restore(newId()),
      ),
    ).toEqual(["A space isn't something in a document.", noThing, noThing, noThing, noThing]);
  });
});

describe("undoing a deletion", () => {
  it("brings back the same things, where they were, with links to them still working", async () => {
    const tree = await makeTree(alex, home);
    const [linking, last] = [newId(), newId()];
    await alex.make(
      lineCreate(linking, home, `See [](item:${tree.task})`),
      lineCreate(last, home, "Last"),
      remove(tree.task),
    );
    await syncBoth();

    expect(await sam.make(restore(tree.task))).toEqual([null]);

    await syncBoth();
    for (const device of [alex, sam]) {
      expect(device.rowsOf(home)).toEqual([tree.task, linking, last]);
      expect(device.rowsOf(tree.task)).toEqual([tree.line, tree.inner]);
      expect(device.rowsOf(tree.inner)).toEqual([tree.innerLine]);
      expect(device.ticks.size).toBe(1);
      expect(device.lines.get(linking)?.text).toBe(`See [](item:${tree.task})`);
    }
  });

  it("leaves deleted what an earlier change deleted inside", async () => {
    const tree = await makeTree(alex, home);
    await alex.make(remove(tree.line), remove(tree.task), restore(tree.task));

    await alex.sync();
    expect(alex.rowsOf(tree.task)).toEqual([tree.inner]);
    expect(await alex.make(restore(tree.line), restore(tree.line))).toEqual([null, null]);
    await alex.sync();
    expect(alex.rowsOf(tree.task)).toEqual([tree.line, tree.inner]);
  });

  it("needs what it was in", async () => {
    const tree = await makeTree(alex, home);
    await alex.make(remove(tree.innerLine), remove(tree.task));

    expect(await alex.make(restore(tree.innerLine))).toEqual([
      "What it was in is deleted. Bring that back first.",
    ]);
  });

  it("works for 30 days, then what's deleted is gone for good", async () => {
    const start = Date.UTC(2026, 11, 22);
    vi.useFakeTimers({ toFake: ["Date"], now: start });
    const [early, late] = [await makeTree(alex, home), await makeTree(alex, home)];
    await alex.make(remove(early.task), remove(late.task));
    await sam.sync();

    vi.setSystemTime(start + 30 * day - minute);
    await runAlarm();
    expect(await alex.make(restore(early.task))).toEqual([null]);

    vi.setSystemTime(start + 30 * day);
    await runAlarm();
    const tooLate = "It was deleted too long ago to bring back.";
    expect(await alex.make(restore(late.task), restore(late.line))).toEqual([tooLate, tooLate]);
    expect(
      await sam.make(
        change("itemSetTitle", { itemId: late.task, title: "Later" }),
        change("lineSetText", { lineId: late.line, text: "Later" }),
        itemCreate(late.task, home),
      ),
    ).toEqual([null, null, "An item or a line with this id already exists."]);

    await syncBoth();
    for (const id of early.all) expect(alex.has(id)).toBe(true);
    for (const id of late.all) expect(alex.has(id)).toBe(false);
    expect(alex.ticks.size).toBe(1);
  });
});
