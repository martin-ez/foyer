import { reset } from "cloudflare:test";
import { create, fromBinary, type MessageInitShape, toBinary } from "@bufbuild/protobuf";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import { newId } from "@foyer/shared/documents";
import {
  type ChangeSchema,
  PushReplySchema,
  PushSchema,
} from "@foyer/shared/gen/foyer/documents/v1/change_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  change,
  checkDevices,
  type Device,
  itemCreate,
  join,
  lineCreate,
  makeSpace,
  theStore,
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
  await makeSpace(alex, "Personal", false);
  await sam.sync();
});

afterEach(async () => {
  await checkDevices();
  vi.useRealTimers();
  await reset();
});

async function push(device: Device, ...changes: MessageInitShape<typeof ChangeSchema>[]) {
  const sent = toBinary(PushSchema, create(PushSchema, { changes }));
  const reply = await theStore().push(device.memberId, sent);
  return fromBinary(PushReplySchema, reply).results;
}

const now = () => timestampFromMs(Date.now());

describe("pushing changes", () => {
  it("answers each with its number, or why it's refused, and applies the rest", async () => {
    const [first, last] = [newId(), newId()];

    const results = await push(
      alex,
      { changeId: first, at: now(), change: lineCreate(newId(), home, "Milk") },
      { changeId: newId(), at: now(), change: lineCreate(newId(), newId(), "Eggs") },
      { changeId: last, at: now(), change: lineCreate(newId(), home, "Bread") },
    );

    const [made, refused, after] = results;
    expect(refused?.result).toEqual({ case: "refused", value: noThing });
    expect(made).toMatchObject({ changeId: first, result: { case: "seq" } });
    expect(after).toMatchObject({ changeId: last, result: { case: "seq" } });
    await sam.sync();
    expect(sam.rowsOf(home)).toHaveLength(2);
  });

  it("makes one sent again only once, and gives it the same answer for 90 days", async () => {
    const start = Date.UTC(2026, 11, 22);
    vi.useFakeTimers({ toFake: ["Date"], now: start });
    const id = newId();
    const sent = [
      { changeId: newId(), at: now(), change: lineCreate(id, home, "Milk") },
      { changeId: newId(), at: now(), change: lineCreate(newId(), newId(), "Eggs") },
    ];
    const answers = await push(alex, ...sent);
    await alex.make(change("delete", { id }));

    expect(await push(alex, ...sent)).toEqual(answers);
    vi.setSystemTime(start + 89 * day);
    expect(await push(alex, ...sent)).toEqual(answers);

    await sam.sync();
    expect(sam.has(id)).toBe(false);
  });

  it("makes the changes of one action together, or none of them", async () => {
    const [task, inside, line] = [newId(), newId(), newId()];

    expect(
      await alex.makeTogether(itemCreate(task, home), lineCreate(inside, newId(), "Milk")),
    ).toEqual([noThing, noThing]);
    await sam.sync();
    expect(sam.has(task)).toBe(false);

    expect(await alex.makeTogether(itemCreate(task, home), lineCreate(line, task, "Milk"))).toEqual(
      [null, null],
    );
    await sam.sync();
    expect(sam.rowsOf(task)).toEqual([line]);
  });

  it("refuses one without an id, a time or anything to do", async () => {
    const milk = () => lineCreate(newId(), home, "Milk");

    const results = await push(
      alex,
      { changeId: "one", at: now(), change: milk() },
      { changeId: newId(), change: milk() },
      { changeId: newId(), at: now() },
    );

    expect(results.map(({ result }) => result.value)).toEqual([
      "A change's id must be a UUID version 7.",
      "A change must say when it was made.",
      "The household doesn't know this kind of change.",
    ]);
  });
});

describe("mixing the household's paint", () => {
  const early = { strength: 0.5, edges: 0, colours: 1, variety: 0.25, shuffle: 7 };
  const paint = { ...early, grain: 0, rims: 0.75, blooms: 1 };

  it("shows it to everyone, keeping the mix made last", async () => {
    expect(await alex.make(change("paintSet", { paint }))).toEqual([null]);
    await sam.makeAt(
      Date.now() - minute,
      change("paintSet", { paint: { ...paint, strength: 0.1 } }),
    );

    await sam.sync();
    expect(sam.household?.paint).toMatchObject(paint);
  });

  it("refuses a mix out of range, or none", async () => {
    expect(
      await alex.make(
        change("paintSet", { paint: { ...paint, edges: 1.5 } }),
        change("paintSet", {}),
      ),
    ).toEqual(["Each part of the paint is from 0 to 1.", "The change has no mix of paint."]);
  });

  it("keeps the household's own of what an app from before it doesn't say", async () => {
    await alex.make(change("paintSet", { paint: { ...early, strength: 0.1 } }));
    await alex.sync();
    expect(alex.household?.paint).toMatchObject({ grain: 0.5, rims: 0.5, blooms: 0.5 });

    await alex.make(change("paintSet", { paint: { ...paint, strength: 0.2 } }));
    await alex.make(change("paintSet", { paint: early }));
    await alex.sync();
    expect(alex.household?.paint).toMatchObject(paint);
  });
});

describe("pulling what changed", () => {
  it("comes in parts when there's a lot, and gives everything once", async () => {
    const lines = Array.from({ length: 1200 }, newId);
    await alex.make(...lines.slice(0, 300).map((id) => lineCreate(id, home, "Milk")));
    await alex.makeTogether(...lines.slice(300, 600).map((id) => lineCreate(id, home, "Eggs")));
    await alex.make(...lines.slice(600).map((id) => lineCreate(id, home, "Bread")));

    const { rows, cursor, done } = await sam.pull(0n);
    expect(done).toBe(false);
    expect(rows.length).toBeLessThanOrEqual(500);
    const rest = await sam.pull(cursor);
    const both = [...rows, ...rest.rows].map(({ seq }) => seq);
    expect(both).toEqual([...both].sort((a, b) => Number(a - b)));

    await sam.sync();
    expect(sam.rowsOf(home)).toEqual(lines);
  });

  it("never splits what one change did, however much it was", async () => {
    const [outer, inner] = [newId(), newId()];
    const lines = Array.from({ length: 700 }, newId);
    await alex.make(
      itemCreate(outer, home),
      itemCreate(inner, outer),
      ...lines.map((id) => lineCreate(id, inner, "Milk")),
    );
    await sam.sync();
    const { cursor } = await sam.pull((await sam.pull((await sam.pull(0n)).cursor)).cursor);

    await alex.make(change("delete", { id: outer }));

    const { rows, done } = await sam.pull(cursor);
    expect(rows).toHaveLength(702);
    expect(done).toBe(true);
  });

  it("gives nothing new to a device that's up to date", async () => {
    await alex.make(lineCreate(newId(), alex.space("Personal"), "A kite"));
    const { cursor } = await sam.pull(0n);

    const again = await sam.pull(cursor);

    expect(again.rows).toEqual([]);
    expect(again.cursor).toBe(cursor);
    expect(again.done).toBe(true);
  });
});
