import { reset } from "cloudflare:test";
import { Code } from "@connectrpc/connect";
import { newId } from "@foyer/shared";
import { HabitUnit, type Item, SpaceKind } from "@foyer/shared/gen/foyer/api/v1/document_pb";
import { SpaceKind as StoredSpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { change, itemCreate, lineCreate } from "../device";
import { refusalOf } from "../programs";
import { connect, type Household, make, type Program, startHousehold } from "./program-writing";

const today = "2054-12-22";

let household: Household;
let program: Program;

beforeEach(async () => {
  household = await startHousehold();
  ({ program } = household);
});

afterEach(async () => {
  vi.useRealTimers();
  await reset();
});

const add = async (title: string, looks: { colour?: string; icon?: string } = {}) =>
  (await program.habits.add({ title, ...looks })).habit?.id ?? "";

const tick = (id: string, ...days: string[]) =>
  Promise.all(days.map((only) => program.items.tick({ ids: [id], only })));

const listed = async (asked: { on?: string; deleted?: boolean } = {}) =>
  (await program.habits.list(asked)).habits.filter(({ title }) => title !== "Daily puzzle");

const oneListed = async (asked: { on?: string; deleted?: boolean } = {}): Promise<Item> => {
  const [habit, ...others] = await listed(asked);
  if (!habit || others.length > 0) throw new Error(`${others.length} other habits are listed.`);
  return habit;
};

describe("a program's habits", () => {
  it("are its member's, in the colour the fewest have, and nobody else's", async () => {
    await add("Read", { icon: "book" });
    await add("Stretch", { colour: "plum" });
    await add("Draw");

    expect((await listed()).map(({ title, icon, habit }) => [title, icon, habit?.colour])).toEqual([
      ["Read", "book", "terracotta"],
      ["Stretch", "", "plum"],
      ["Draw", "", "sage"],
    ]);
    const theirs = await connect(household.alex);
    expect((await theirs.habits.list({})).habits.map(({ title }) => title)).toEqual([
      "Daily puzzle",
    ]);
  });

  it("say how long each was kept up, and whether it's done on a day", async () => {
    const id = await add("Read");
    await tick(id, "2054-12-18", "2054-12-19", "2054-12-20");

    expect(await oneListed()).toMatchObject({
      late: false,
      habit: { inARow: 3, unit: HabitUnit.DAYS, times: 3, deletedOn: "" },
    });
    expect((await oneListed()).done).toBeUndefined();
    expect((await oneListed({ on: "2054-12-19" })).done).toMatchObject({ by: "housemate" });
    expect((await program.habits.list({})).on).toBe(today);

    await program.items.untick({ ids: [id], only: "2054-12-19" });
    await program.items.untick({ ids: [id], only: "2054-12-18" });
    expect((await oneListed()).habit).toMatchObject({ inARow: 0, times: 1 });
  });

  it("are ticked for today unless a day is given, and never for one still to come", async () => {
    const id = await add("Read");

    const { action, items } = await program.items.tick({ ids: [id] });
    const yesterday = await program.items.tick({ ids: [id], only: "2054-12-21" });
    const again = await program.items.tick({ ids: [id] });

    expect(action?.what).toBe("Ticked “Read”");
    expect(items[0]?.done).toBeDefined();
    expect(yesterday.action?.what).toBe("Ticked “Read” for Mon 21 Dec");
    expect(again.action).toBeUndefined();
    expect(await refusalOf(program.items.tick({ ids: [id], only: "2054-12-23" }))).toMatchObject({
      message: expect.stringContaining("still to come"),
    });
    await program.items.untick({ ids: [id] });
    expect((await oneListed()).habit?.times).toBe(1);
  });

  it("can have a date, which can be moved or skipped, and stays one habit", async () => {
    const id = await add("Read");
    const dating = { date: "2054-12-23", time: "21:00", repeat: "FREQ=DAILY" };
    await program.items.set({ ids: [id], dating });

    await program.items.skip({ ids: [id], only: "2054-12-24" });
    const { rows } = await program.items.set({
      ids: [id],
      dating: { date: "2054-12-25", time: "20:00" },
      dates: { case: "only", value: "2054-12-25" },
    });

    expect(rows[0]?.row).toMatchObject({ value: { id, repeat: { words: "every day" } } });
    const from = { case: "from", value: "2054-12-26" } as const;
    const later = program.items.set({ ids: [id], dating: { time: "19:00" }, dates: from });
    expect((await refusalOf(later))?.code).toBe(Code.FailedPrecondition);
    const icon = { ids: [id], icon: "book", dates: { ...from, case: "only" } as const };
    expect((await refusalOf(program.items.set(icon)))?.code).toBe(Code.FailedPrecondition);
    expect(await listed()).toHaveLength(1);
  });

  it("change their colour together, once", async () => {
    const ids = [await add("Read"), await add("Stretch")];

    const { action, habits } = await program.habits.set({ ids, colour: "berry" });

    expect(action?.what).toBe("Changed the colour of 2 habits");
    expect(habits.map(({ habit }) => habit?.colour)).toEqual(["berry", "berry"]);
    expect((await program.habits.set({ ids, colour: "berry" })).action).toBeUndefined();
  });
});

describe("a habit a program deletes", () => {
  it("keeps its days, and can be brought back or started again", async () => {
    const id = await add("Read");
    await tick(id, "2054-12-20", "2054-12-21");
    const [tent, line] = [newId(), newId()];
    const { sams } = household;
    await make(sams, itemCreate(tent, id), lineCreate(line, id, "Ten pages"));

    const deleted = await program.habits.delete({ ids: [id] });

    expect(deleted.action?.what).toBe("Deleted “Read”");
    expect(await listed()).toEqual([]);
    expect((await oneListed({ deleted: true })).habit).toMatchObject({
      times: 2,
      deletedOn: today,
    });
    expect((await program.habits.delete({ ids: [id] })).action).toBeUndefined();
    await sams.sync();
    expect([sams.has(tent), sams.has(line)]).toEqual([false, false]);

    await program.history.undo({ actionId: deleted.action?.id ?? "" });
    expect((await oneListed()).holdsMore).toBe(true);
    await program.habits.delete({ ids: [id] });
    const { action, habits } = await program.habits.restart({ ids: [id] });
    expect(action?.what).toBe("Started “Read” again");
    expect(habits[0]).toMatchObject({ habit: { times: 2, inARow: 2 }, holdsMore: false });
    expect((await program.habits.restart({ ids: [id] })).action).toBeUndefined();
  });

  it("goes altogether when it was never done, or when its days are to go too", async () => {
    const [never, done] = [await add("Read"), await add("Stretch")];
    await tick(done, today);

    await program.habits.delete({ ids: [never] });
    await program.habits.delete({ ids: [done] });
    const { habits } = await program.habits.delete({ ids: [done], daysToo: true });

    expect(habits).toEqual([]);
    expect(await listed({ deleted: true })).toEqual([]);
    expect((await refusalOf(program.items.get({ id: done })))?.code).toBe(Code.NotFound);
  });
});

describe("Habits, the place", () => {
  it("opens by its name, after any space called that, and isn't listed among the spaces", async () => {
    const id = await add("Read");

    const { document } = await program.spaces.get({ space: "habits" });
    expect(document?.item).toMatchObject({ title: "Habits", space: { kind: SpaceKind.HABITS } });
    expect(document?.rows.map(({ row }) => row.value?.id)).toEqual([id]);
    const { spaces } = await program.spaces.list({});
    expect(spaces.map(({ title }) => title)).not.toContain("Habits");

    const { space } = await program.spaces.add({ name: "Habits" });
    expect((await program.spaces.get({ space: "habits" })).document?.item?.id).toBe(space?.id);
  });

  it("takes only habits, which are deleted and changed as such", async () => {
    const id = await add("Read");
    const { program: other, home } = household;
    const task = (await other.items.add({ title: "Bins", in: home })).item?.id ?? "";
    const { sams } = household;
    await sams.sync();
    const habits = sams.space(StoredSpaceKind.HABITS);

    const refused = await Promise.all(
      [
        program.items.add({ title: "Bins", in: habits }),
        program.items.move({ ids: [task], in: habits }),
        program.items.move({ ids: [id], in: home }),
        program.items.delete({ ids: [id] }),
        program.items.set({ ids: [id], task: true }),
        program.habits.delete({ ids: [task] }),
        program.habits.set({ ids: [task], colour: "plum" }),
      ].map(refusalOf),
    );
    expect(refused.map((each) => each?.code)).toEqual(Array(7).fill(Code.FailedPrecondition));

    const mistyped = await Promise.all(
      [
        program.habits.add({ title: " " }),
        program.habits.add({ title: "Read", colour: "neon" }),
        program.habits.list({ on: "yesterday" }),
        program.habits.list({ on: "2054-12-23" }),
      ].map(refusalOf),
    );
    expect(mistyped.map((each) => each?.code)).toEqual(Array(4).fill(Code.InvalidArgument));
  });

  it("keeps its order, which moving a habit beside another changes", async () => {
    const [read, stretch] = [await add("Read"), await add("Stretch")];
    const { sams } = household;
    await make(
      sams,
      change("itemTick", { tickId: newId(), itemId: read, occurrence: today, today }),
    );

    await program.items.move({ ids: [read], beside: { case: "after", value: stretch } });

    expect((await listed()).map(({ title }) => title)).toEqual(["Stretch", "Read"]);
  });
});

describe("the daily puzzle, for a program", () => {
  const puzzle = async () => (await program.habits.list({})).habits[0] as Item;

  const solve = async (occurrence: string) => {
    const solved = { squares: "012120201", slides: 3 };
    const { id: itemId } = await puzzle();
    const value = { tickId: newId(), itemId, occurrence, today, solved };
    await make(household.sams, change("itemTick", value));
  };

  it("is the first of its member's habits, with its name and its number", async () => {
    await add("Read");
    await solve("2054-12-20");
    await solve("2054-12-21");
    await solve(today);

    const { id } = await puzzle();
    const { document } = await program.items.get({ id });

    for (const item of [await puzzle(), document?.item]) {
      expect(item).toMatchObject({
        title: "Daily puzzle",
        done: { by: "housemate" },
        habit: { colour: "plum", inARow: 3, unit: HabitUnit.DAYS, times: 3 },
      });
    }
  });

  it("isn't ticked or changed, and says that solving it is what ticks it", async () => {
    const [{ id }, read] = [await puzzle(), await add("Read")];
    const ids = [id];

    const refused = await Promise.all(
      [
        program.items.tick({ ids }),
        program.items.untick({ ids }),
        program.items.set({ ids, icon: "cat" }),
        program.items.set({ ids, dating: { date: "2054-12-23" } }),
        program.items.move({ ids, beside: { case: "after", value: read } }),
        program.items.delete({ ids }),
        program.items.add({ title: "A thought", in: id }),
        program.items.move({ ids: [read], beside: { case: "after", value: id } }),
        program.lines.add({ markdown: "A thought", in: id }),
        program.habits.set({ ids, colour: "moss" }),
        program.habits.delete({ ids }),
        program.habits.restart({ ids }),
      ].map(refusalOf),
    );

    for (const refusal of refused) {
      expect(refusal?.code).toBe(Code.FailedPrecondition);
      expect(refusal?.message).toContain("Solving it is what ticks it.");
    }
    expect((await puzzle()).habit?.times).toBe(0);
  });

  it("isn't found by searching", async () => {
    const { results } = await program.items.search({ words: "daily puzzle" });

    expect(results).toEqual([]);
  });
});
