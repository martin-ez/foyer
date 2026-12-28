import { reset } from "cloudflare:test";
import type { MessageInitShape } from "@bufbuild/protobuf";
import { newId } from "@foyer/shared";
import type { PuzzleSolvedSchema } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type ChangeInit,
  change,
  checkDevices,
  type Device,
  itemCreate,
  join,
  lineCreate,
  makeSpace,
} from "./device";

const now = Date.UTC(2054, 11, 22, 9);
const today = "2054-12-22";

const stays = "The daily puzzle can't be changed. Solving it is what ticks it.";
const solved = { squares: "012120201", slides: 3 };
const handMeDowns = { letters: "102", places: "013" };
const blanket = { columns: "01201", rows: "10021", cut: 2 };

let alex: Device;
let sam: Device;
let puzzle: string;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now });
  alex = await join("Alex");
  sam = await join("Sam");
  puzzle = puzzleOf(alex);
});

afterEach(async () => {
  await checkDevices();
  vi.useRealTimers();
  await reset();
});

const puzzlesOn = (device: Device) =>
  [...device.items.values()].filter(({ habit }) => habit?.puzzle);

function puzzleOf(device: Device): string {
  const [found] = puzzlesOn(device);
  if (!found) throw new Error("This member has no puzzle.");
  return found.id;
}

const solve = (
  occurrence: string,
  how: MessageInitShape<typeof PuzzleSolvedSchema> = solved,
  itemId = puzzle,
) => change("itemTick", { tickId: newId(), itemId, occurrence, today, solved: how });

const explain = (name: string, itemId = puzzle) => change("puzzleSetExplained", { itemId, name });

async function does(...changes: ChangeInit[]): Promise<void> {
  expect(await alex.make(...changes)).toEqual(changes.map(() => null));
  await alex.sync();
}

describe("a member's daily puzzle", () => {
  it("is made with their Habits, one for each, in the household's plum and with no name", async () => {
    for (const device of [alex, sam]) {
      expect(puzzlesOn(device)).toMatchObject([
        {
          parentId: device.space(SpaceKind.HABITS),
          title: "",
          icon: "",
          position: "",
          task: false,
          habit: { colour: "plum", puzzle: { explained: [] } },
        },
      ]);
    }
    expect(puzzleOf(alex)).not.toBe(puzzleOf(sam));
  });

  it("is only ever sent to them, with how they solved it", async () => {
    await does(solve(today), explain("rules"));
    await does(solve(today, { handMeDowns }), explain("hand-me-downs"));
    await does(solve(today, { blanket }), explain("blanket"), explain("blanket-cat"));

    await sam.sync();

    expect(sam.has(puzzle)).toBe(false);
    expect(sam.ticks.size).toBe(0);
    expect(await sam.make(solve(today), explain("rules"))).toEqual(
      Array(2).fill("There's no such item or line."),
    );
  });

  it("is the only one they can have", async () => {
    const habit = { colour: "plum", puzzle: {} };
    const another = itemCreate(newId(), alex.space(SpaceKind.HABITS), { habit });

    expect(await alex.make(another)).toEqual([
      "Everyone has a daily puzzle already, and only one.",
    ]);
  });

  it("can't be changed, moved, deleted, unticked or written in", async () => {
    const home = await makeSpace(alex, "Home");
    const [door, line] = [newId(), newId()];
    await does(itemCreate(door, home), lineCreate(line, home, "Paint"), solve(today));
    const when = { starts: today, ends: "", timeZone: "" };
    const late = { was: "Before", keptAsId: newId() };

    const changes = [
      change("itemSetTitle", { itemId: puzzle, title: "Yarn" }),
      change("itemSetTitle", { itemId: puzzle, title: "Yarn", ...late }),
      change("lineSetText", { lineId: puzzle, text: "Yarn", ...late }),
      change("itemSetIcon", { itemId: puzzle, icon: "cat" }),
      change("habitSetColour", { itemId: puzzle, colour: "moss" }),
      change("itemSetWhen", { itemId: puzzle, when }),
      change("itemSetRepeat", { itemId: puzzle, repeat: "FREQ=DAILY", repeatFrom: 1 }),
      change("itemSetTask", { itemId: puzzle, task: true }),
      change("move", { id: puzzle, parentId: home, position: "V" }),
      change("move", { id: puzzle, parentId: alex.space(SpaceKind.HABITS), position: "V" }),
      change("delete", { id: puzzle }),
      change("habitSetEnded", { itemId: puzzle, ended: true }),
      change("itemUntick", { itemId: puzzle, occurrence: today }),
      itemCreate(newId(), puzzle),
      lineCreate(newId(), puzzle, "A thought"),
      change("move", { id: door, parentId: puzzle, position: "V" }),
      change("move", { id: line, parentId: puzzle, position: "V" }),
    ];
    const before = alex.items.get(puzzle);

    expect(await alex.make(...changes)).toEqual(changes.map(() => stays));
    await does(change("itemTurnIntoText", { itemId: puzzle }));

    expect(alex.items.get(puzzle)).toEqual(before);
    expect(alex.ticks.size).toBe(1);
  });
});

describe("solving the daily puzzle", () => {
  it("ticks its day with the board and the slides, and the first to arrive stays", async () => {
    await does(solve(today));
    await does(solve(today, { squares: "210210210", slides: 9 }));

    expect([...alex.ticks.values()]).toMatchObject([
      { itemId: puzzle, occurrence: today, doneBy: alex.memberId, solved },
    ]);
  });

  it("ticks the day it was opened on, once midnight has passed", async () => {
    const larger = { squares: "0120120120120120", slides: 40 };
    await does(solve("2054-12-21", larger));

    expect([...alex.ticks.values()]).toMatchObject([{ occurrence: "2054-12-21", solved: larger }]);
  });

  it("says how, and only the puzzle can be", async () => {
    const [read, unticked] = [newId(), newId()];
    await does(
      itemCreate(read, alex.space(SpaceKind.HABITS), { title: "Read", habit: { colour: "moss" } }),
      itemCreate(unticked, alex.space(SpaceKind.INBOX), { title: "Milk", task: true }),
    );
    const squares = "The squares of a solved puzzle are 9 or 16 digits from 0 to 2.";
    const oneAtATime = "The daily puzzle is solved one game at a time.";
    const digits =
      "The letters of a solved Hand-me-downs and their places are 3 to 5 digits, as many of each.";
    const cloths =
      "The columns and the rows of a finished Blanket are 5 to 8 digits from 0 to 4, as many of each.";
    const plainTick = change("itemTick", {
      tickId: newId(),
      itemId: puzzle,
      occurrence: today,
      today,
    });

    expect(
      await alex.make(
        plainTick,
        solve(today, { squares: "0120", slides: 3 }),
        solve(today, { squares: "012012013", slides: 3 }),
        solve(today, { ...solved, slides: 2 }),
        solve(today, {}),
        solve(today, { ...solved, handMeDowns }),
        solve(today, { handMeDowns: { letters: "10", places: "01" } }),
        solve(today, { handMeDowns: { letters: "102345", places: "013567" } }),
        solve(today, { handMeDowns: { letters: "102", places: "0135" } }),
        solve(today, { handMeDowns: { letters: "one", places: "013" } }),
        solve(today, { handMeDowns, blanket }),
        solve(today, { blanket: { ...blanket, columns: "0120" } }),
        solve(today, { blanket: { ...blanket, rows: "100210" } }),
        solve(today, { blanket: { ...blanket, rows: "10025" } }),
        solve(today, { blanket: { ...blanket, cut: 6 } }),
        solve("2054-12-23"),
        solve(today, solved, read),
        solve("", solved, unticked),
      ),
    ).toEqual([
      stays,
      squares,
      squares,
      "A puzzle takes at least 3 slides.",
      oneAtATime,
      oneAtATime,
      ...Array(4).fill(digits),
      oneAtATime,
      ...Array(3).fill(cloths),
      "The long cloth of a Blanket is cut 5 squares along at most.",
      "A habit can't be ticked for a day that's still to come.",
      "Only the daily puzzle can be solved.",
      "Only the daily puzzle can be solved.",
    ]);
  });
});

describe("solving another game of the day's puzzle", () => {
  const [yarn, passedDown] = [solved, { handMeDowns }];

  it.each([
    { first: yarn, second: passedDown, clock: "later", at: now + 1000 },
    { first: yarn, second: passedDown, clock: "earlier", at: now - 60_000 },
    { first: passedDown, second: yarn, clock: "later", at: now + 1000 },
    { first: passedDown, second: yarn, clock: "earlier", at: now - 60_000 },
  ])("adds it to the day's tick, by a clock that's $clock: $first, then $second", async (each) => {
    await does(solve(today, each.first));
    const [ticked] = alex.ticks.values();

    expect(await alex.makeAt(each.at, solve(today, each.second))).toBeNull();
    await alex.sync();

    expect([...alex.ticks.values()]).toEqual([{ ...ticked, solved: expect.anything() }]);
    expect(ticked?.solved).toMatchObject(each.first);
    expect(alex.ticks.get(ticked?.id ?? "")?.solved).toMatchObject({ ...yarn, ...passedDown });
  });

  it.each([
    { first: { blanket }, second: solved },
    { first: solved, second: { blanket } },
    { first: { blanket }, second: { handMeDowns } },
    { first: { handMeDowns }, second: { blanket } },
  ])("adds Blanket in either order: $first, then $second", async ({ first, second }) => {
    await does(solve(today, first), solve(today, second));

    expect(alex.ticks.size).toBe(1);
    expect([...alex.ticks.values()]).toMatchObject([{ solved: { ...first, ...second } }]);
  });

  it("keeps the first answer to arrive to each", async () => {
    await does(solve(today), solve(today, { handMeDowns }), solve(today, { blanket }));

    await does(
      solve(today, { squares: "210210210", slides: 9 }),
      solve(today, { handMeDowns: { letters: "0000", places: "0000" } }),
      solve(today, { blanket: { columns: "000000", rows: "000000", cut: 0 } }),
    );

    expect([...alex.ticks.values()]).toMatchObject([
      { solved: { ...solved, handMeDowns, blanket } },
    ]);
  });

  it("leaves the other days as they were", async () => {
    await does(solve("2054-12-21"), solve(today, { handMeDowns }));

    const byDay = new Map([...alex.ticks.values()].map((tick) => [tick.occurrence, tick.solved]));
    expect(byDay.get("2054-12-21")).toMatchObject(solved);
    expect(byDay.get("2054-12-21")?.handMeDowns).toBeUndefined();
    expect(byDay.get(today)).toMatchObject({ squares: "", slides: 0, handMeDowns });
  });
});

describe("what's explained about the daily puzzle", () => {
  it("is remembered on every device, each once", async () => {
    const names = ["rules", "cat", "hand-me-downs", "blanket", "blanket-cat", "blanket-ribbon"];
    await does(...names.map((name) => explain(name)), explain("rules"));
    await does(explain("blanket-scissors"), explain("blanket"));

    const explained = alex.items.get(puzzle)?.habit?.puzzle?.explained;
    expect(explained).toEqual([...names, "blanket-scissors"]);
  });

  it("is only its games and their twists, and only the puzzle's", async () => {
    const read = newId();
    await does(itemCreate(read, alex.space(SpaceKind.HABITS), { habit: { colour: "moss" } }));

    expect(await alex.make(explain("dog"), explain("blanket-dog"), explain("rules", read))).toEqual(
      [
        "The daily puzzle has nothing by that name to explain.",
        "The daily puzzle has nothing by that name to explain.",
        "That isn't the daily puzzle.",
      ],
    );
  });
});
