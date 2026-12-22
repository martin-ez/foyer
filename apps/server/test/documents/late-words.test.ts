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

const minute = 60 * 1000;
const tooLate = "What it says has changed since, or someone is writing there.";

let alex: Device;
let sam: Device;
let home: string;
let milk: string;

beforeEach(async () => {
  alex = await join("Alex");
  sam = await join("Sam");
  home = await makeSpace(alex, "Home");
  milk = newId();
  await alex.make(lineCreate(milk, home, "Milk"));
  await sam.sync();
});

afterEach(async () => {
  await checkDevices();
  await reset();
});

const wordsIn = (parentId: string) =>
  sam.rowsOf(parentId).map((id) => sam.lines.get(id)?.text ?? sam.items.get(id)?.title);

const say = (lineId: string, text: string, was: string, keptAsId = "") =>
  change("lineSetText", { lineId, text, was, keptAsId });

describe("words that say what they replace", () => {
  it("replace it when it hasn't changed, however far behind the device's clock is", async () => {
    await sam.make(say(milk, "Whole milk", "Milk"));

    const refused = await alex.makeAt(
      Date.now() - 10 * minute,
      say(milk, "Oat milk", "Whole milk"),
    );

    expect(refused).toBeNull();
    await sam.sync();
    expect(wordsIn(home)).toEqual(["Oat milk"]);
  });

  it("are refused when it has, unless they say where to be kept", async () => {
    const trip = newId();
    await alex.make(itemCreate(trip, home, { title: "Trip" }));
    await sam.make(say(milk, "Whole milk", "Milk"));

    const refused = await alex.make(
      say(milk, "Oat milk", "Milk"),
      change("itemSetTitle", { itemId: trip, title: "Porto", was: "Holiday" }),
    );

    expect(refused).toEqual([tooLate, tooLate]);
    await sam.sync();
    expect(wordsIn(home)).toEqual(["Whole milk", "Trip"]);
  });

  it("have no effect when it says the same already", async () => {
    await sam.make(say(milk, "Oat milk", "Milk"));

    expect(await alex.make(say(milk, "Oat milk", "Milk", newId()))).toEqual([null]);

    await sam.sync();
    expect(wordsIn(home)).toEqual(["Oat milk"]);
  });
});

describe("words that come too late", () => {
  it("are kept as a line of the same kind under the one they were for", async () => {
    const [bullet, kept] = [newId(), newId()];
    await alex.make(
      lineCreate(bullet, home, "Eggs", { kind: LineKind.BULLET }),
      lineCreate(newId(), home, "Bread"),
    );
    await sam.make(say(bullet, "Six eggs", "Eggs"));

    await alex.make(say(bullet, "Brown eggs", "Eggs", kept));

    await sam.sync();
    expect(wordsIn(home)).toEqual(["Milk", "Six eggs", "Brown eggs", "Bread"]);
    expect(sam.lines.get(kept)).toMatchObject({
      kind: LineKind.BULLET,
      createdBy: alex.memberId,
    });
  });

  it("stay in the line that keeps them as they go on changing", async () => {
    const kept = newId();
    await sam.make(say(milk, "Whole milk", "Milk"));

    await alex.make(
      say(milk, "Oat", "Milk", kept),
      say(milk, "Oat milk", "Oat", kept),
      say(kept, "Oat milk, two", "Oat milk"),
    );

    await sam.sync();
    expect(wordsIn(home)).toEqual(["Whole milk", "Oat milk, two"]);
  });

  it("are kept as text when they were under a picture", async () => {
    const [shown, kept] = [newId(), newId()];
    const picture = { pictureId: newId(), width: 1600, height: 1200 };
    await alex.make(lineCreate(shown, home, "Sea", { kind: LineKind.PICTURE, picture }));
    await sam.make(say(shown, "The sea", "Sea"));

    await alex.make(say(shown, "The beach", "Sea", kept));

    await sam.sync();
    expect(sam.lines.get(kept)).toMatchObject({ kind: LineKind.TEXT, text: "The beach" });
    expect(sam.lines.get(kept)?.picture).toBeUndefined();
  });

  it("change the title of an item the line became, if it still says the same", async () => {
    await sam.make(change("lineTurnIntoItem", { lineId: milk, title: "Milk", task: true }));

    await alex.make(say(milk, "Oat milk", "Milk", newId()));

    await sam.sync();
    expect(sam.items.get(milk)?.title).toBe("Oat milk");
    expect(wordsIn(home)).toEqual(["Oat milk"]);
  });

  it("are kept inside an item the line became, if it says something else", async () => {
    const kept = newId();
    await sam.make(change("lineTurnIntoItem", { lineId: milk, title: "Shopping", task: true }));

    await alex.make(say(milk, "Oat milk", "Milk", kept));

    await sam.sync();
    expect(wordsIn(home)).toEqual(["Shopping"]);
    expect(wordsIn(milk)).toEqual(["Oat milk"]);
  });

  it("go to their writer's Inbox when the line moved out of their sight", async () => {
    const kept = newId();
    await sam.make(change("move", { id: milk, parentId: sam.space(SpaceKind.INBOX) }));

    await alex.make(say(milk, "Oat milk", "Milk", kept));

    await alex.sync();
    await sam.sync();
    expect(alex.rowsOf(alex.space(SpaceKind.INBOX))).toEqual([kept]);
    expect(sam.has(kept)).toBe(false);
    expect(sam.lines.get(milk)?.text).toBe("Milk");
  });

  it("leave nothing when there are none", async () => {
    await sam.make(say(milk, "Whole milk", "Milk"));

    expect(await alex.make(say(milk, "", "Milk", newId()))).toEqual([null]);

    await sam.sync();
    expect(wordsIn(home)).toEqual(["Whole milk"]);
  });

  it("are refused once the line that kept them is gone", async () => {
    const kept = newId();
    await sam.make(say(milk, "Whole milk", "Milk"));
    await alex.make(say(milk, "Oat", "Milk", kept));
    await sam.make(change("delete", { id: kept }));

    const refused = await alex.make(say(milk, "Oat milk", "Oat", kept));

    expect(refused).toEqual(["The line that kept these words is gone."]);
  });
});
