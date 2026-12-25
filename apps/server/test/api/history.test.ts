import { reset, runInDurableObject } from "cloudflare:test";
import { timestampMs } from "@bufbuild/protobuf/wkt";
import { Code } from "@connectrpc/connect";
import { newId } from "@foyer/shared";
import { RepeatFrom } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { change, itemCreate, lineCreate, runAlarm, theStore } from "../device";
import { closeApps, OpenApp } from "../open-app";
import { refusalOf, settings } from "../programs";
import {
  connect,
  type Household,
  idsOf,
  make,
  pass,
  startHousehold,
  tuesday,
  undoLast,
  wordsIn,
} from "./program-writing";

const day = 24 * 60 * 60_000;

let household: Household;

beforeEach(async () => {
  household = await startHousehold();
});

afterEach(async () => {
  await closeApps();
  vi.useRealTimers();
  await reset();
});

const storedActions = () =>
  runInDurableObject(theStore(), (_, { storage: { sql } }) =>
    sql.exec("SELECT id FROM connection_actions").toArray(),
  );

const whyLastStaysOnUndo = () => undoLast(household.program);

describe("what a connection did", () => {
  it("is listed newest first, to its member alone, for 30 days", async () => {
    const { program, sam, alex, home } = household;
    await program.items.add({ title: "Milk", in: home });
    pass(1000);
    const { rows } = await program.lines.add({ in: home, markdown: "- [ ] Bread\n- [ ] Eggs" });
    pass(1000);
    await program.items.tick({ ids: idsOf(rows) });

    const { actions, more } = await program.history.list({});
    expect(actions.map(({ what }) => what)).toEqual([
      "Ticked 2 tasks",
      "Added 2 tasks to Home",
      "Added “Milk” to Home",
    ]);
    expect(actions[2]?.at && timestampMs(actions[2].at)).toBe(tuesday);
    expect(more).toBe(false);
    expect(await program.history.list({ limit: 2 })).toMatchObject({ more: true });
    expect((await refusalOf(program.history.list({ limit: 501 })))?.code).toBe(
      Code.InvalidArgument,
    );

    const { connectionId } = program;
    const inSettings = await settings(sam.token).listActions({ connectionId });
    expect(inSettings.actions.map(({ id, what }) => ({ id, what }))).toEqual(
      actions.map(({ id, what }) => ({ id, what })),
    );
    expect((await refusalOf(settings(alex.token).listActions({ connectionId })))?.code).toBe(
      Code.NotFound,
    );
    expect((await (await connect(sam)).history.list({})).actions).toEqual([]);

    pass(30 * day);
    expect((await program.history.list({})).actions).toEqual([]);
    expect((await refusalOf(program.history.undo({ actionId: actions[0]?.id ?? "" })))?.code).toBe(
      Code.NotFound,
    );
  });

  it("is erased after 30 days, and with its connection", async () => {
    const { program, sam } = household;
    await program.items.add({ title: "Milk" });
    pass(20 * day);
    await program.items.add({ title: "Bread" });
    expect(await storedActions()).toHaveLength(2);

    pass(12 * day);
    await runAlarm();
    expect(await storedActions()).toHaveLength(1);

    await settings(sam.token).removeConnection({ id: program.connectionId });
    expect(
      (await settings(sam.token).listActions({ connectionId: program.connectionId })).actions,
    ).toHaveLength(1);
    pass(30 * day);
    await runAlarm();
    expect(await storedActions()).toHaveLength(0);
  });
});

describe("an action sent twice", () => {
  it("is done once, and answered as things are now", async () => {
    const { program, sams, home } = household;
    const asked = { actionId: newId(), title: "Milk", in: home };

    const first = await program.items.add(asked);
    await make(sams, change("itemSetTitle", { itemId: first.item?.id, title: "Oat milk" }));
    const again = await program.items.add(asked);

    expect(again.action).toEqual(first.action);
    expect(again.item).toMatchObject({ id: first.item?.id, title: "Oat milk" });
    expect(await wordsIn(sams, home)).toEqual(["Oat milk"]);
    expect((await program.history.list({})).actions).toHaveLength(1);
  });

  it("is done once when both arrive together", async () => {
    const { program, sams, home } = household;
    const asked = { actionId: newId(), in: home, markdown: "- [ ] Milk" };
    const [one, other] = await Promise.all([program.lines.add(asked), program.lines.add(asked)]);
    expect(idsOf(one.rows)).toEqual(idsOf(other.rows));
    expect(await wordsIn(sams, home)).toEqual(["Milk"]);
  });

  it("can be tried again after it was refused, but not by another connection", async () => {
    const { program, sam, sams, home } = household;
    const [actionId, milk] = [newId(), newId()];
    expect(await refusalOf(program.items.tick({ actionId, ids: [milk] }))).not.toBeNull();
    await make(sams, itemCreate(milk, home, { title: "Milk", task: true }));
    expect((await program.items.tick({ actionId, ids: [milk] })).action?.id).toBe(actionId);

    const other = await connect(sam);
    const refusal = await refusalOf(other.items.untick({ actionId, ids: [milk] }));
    expect(refusal?.message).toContain("Another action has this id");
  });
});

describe("undoing an action", () => {
  it("takes back only that one, once", async () => {
    const { program, sams, home } = household;
    const milk = await program.items.add({ title: "Milk", in: home });
    await program.items.add({ title: "Bread", in: home });

    const actionId = milk.action?.id ?? "";
    const { action } = await program.history.undo({ actionId });

    expect(action).toMatchObject({ id: actionId, undone: true });
    expect(await wordsIn(sams, home)).toEqual(["Bread"]);
    expect((await program.history.undo({ actionId })).action?.undone).toBe(true);
    const { actions } = await program.history.list({});
    expect(actions.map(({ undone }) => undone)).toEqual([false, true]);
    expect(await refusalOf(program.history.undo({ actionId: newId() }))).toMatchObject({
      code: Code.NotFound,
    });
  });

  it("puts back all it did, whatever that was", async () => {
    const { program, sams, home, presents } = household;
    const [party, milk, bins, text] = [newId(), newId(), newId(), newId()];
    const repeats = { repeat: "FREQ=WEEKLY;BYDAY=TU", repeatFrom: RepeatFrom.SCHEDULE };
    await make(
      sams,
      itemCreate(party, home, { title: "Party" }),
      lineCreate(text, party, "The leak is back. The plumber comes on Monday."),
      itemCreate(milk, party, { title: "Milk", task: true }),
      itemCreate(bins, home, {
        ...{ title: "Bins", task: true, position: "z", when: { starts: "2054-12-22" } },
        ...repeats,
      }),
    );
    const { items, lines } = program;
    const only = { case: "only", value: "2054-12-29" } as const;
    const from = { ...only, case: "from" } as const;
    const things = [
      () => items.set({ ids: [milk], title: "Oats", was: "Milk", dating: { date: "2054-12-24" } }),
      () => items.set({ ids: [milk], task: false }),
      () => items.set({ ids: [bins], dates: only, dating: { date: "2054-12-30" } }),
      () => items.set({ ids: [bins], dates: only, title: "Glass", was: "Bins" }),
      () => items.set({ ids: [bins], dates: from, dating: { time: "09:00" } }),
      () => items.set({ ids: [bins], dating: { noDate: true } }),
      () => items.set({ ids: [bins], dating: { repeat: "FREQ=DAILY" } }),
      () => items.skip({ ids: [bins], only: "2054-12-29" }),
      () => items.tick({ ids: [bins, milk] }),
      () => items.move({ ids: [bins, party], in: presents }),
      () => items.delete({ ids: [party, bins] }),
      () => lines.add({ in: party, markdown: "# Food\n- [x] Bread\n- [ ] Butter" }),
      () =>
        lines.set({
          ids: [text],
          text: "Dry",
          was: "The leak is back. The plumber comes on Monday.",
        }),
      () => lines.set({ ids: [text], kind: 2 }),
      () => lines.convert({ ids: [text] }),
      () => lines.move({ ids: [text], in: home }),
      () => lines.delete({ ids: [text] }),
    ];
    const seen = async () => {
      const { document } = await items.get({ id: party });
      const space = await program.spaces.get({ space: home, withDone: true });
      return [document, space.document];
    };
    const before = await seen();
    for (const [index, act] of things.entries()) {
      pass(1000);
      expect((await act()).action, `action ${index}`).toBeDefined();
      pass(1000);
      expect(await whyLastStaysOnUndo(), `undoing action ${index}`).toBeNull();
      expect(await seen(), `after action ${index}`).toEqual(before);
    }
  });

  it("mixes the paint as it was, unless someone mixed it since", async () => {
    const { program, alexes } = household;
    const paint = async () => (await program.household.getPaint({})).paint;
    const before = await paint();
    await program.household.setPaint({ strength: 1, rims: 0 });
    pass(1000);
    await program.household.shufflePaint({});
    expect(await whyLastStaysOnUndo()).toBeNull();
    expect(await paint()).toMatchObject({ strength: 1, shuffle: before?.shuffle });
    pass(1000);
    const [, mixed] = (await program.history.list({})).actions;
    await program.history.undo({ actionId: mixed?.id ?? "" });
    expect(await paint()).toEqual(before);

    pass(1000);
    await program.household.setPaint({ strength: 1 });
    pass(1000);
    const { $typeName: _, ...now } = (await paint()) ?? {};
    await make(alexes, change("paintSet", { paint: { ...now, strength: 0.2 } }));
    expect(await whyLastStaysOnUndo()).toBe("It has changed since, so it stays.");
    expect(await paint()).toMatchObject({ strength: 0.2 });
  });

  it("shows on the household's devices at once", async () => {
    const { program, alex, home } = household;
    const app = await OpenApp.open(alex);
    await program.items.add({ title: "Milk", in: home });
    await app.shows(() => expect(app.words(home)).toEqual(["Milk"]));
    expect(await whyLastStaysOnUndo()).toBeNull();
    await app.shows(() => expect(app.words(home)).toEqual([]));
  });

  it("works from Settings, also once the connection is removed, and for no one else", async () => {
    const { program, sam, alex, sams, home } = household;
    const { connectionId } = program;
    const { action } = await program.items.add({ title: "Milk", in: home });
    const asked = { connectionId, actionId: action?.id ?? "" };
    await settings(sam.token).removeConnection({ id: connectionId });

    expect((await refusalOf(settings(alex.token).undoAction(asked)))?.code).toBe(Code.NotFound);
    expect((await settings(sam.token).undoAction(asked)).stays).toBe("");
    expect(await wordsIn(sams, home)).toEqual([]);
  });
});

describe("an action that someone changed since", () => {
  async function party() {
    const { program, home } = household;
    const { rows } = await program.lines.add({ in: home, markdown: "- [ ] Milk\nBread" });
    const [milk = "", bread = ""] = idsOf(rows);
    return { milk, bread };
  }

  it("stays when what it wrote or changed says something else", async () => {
    const { alexes, sams, home } = household;
    const { bread } = await party();
    await make(alexes, change("lineSetText", { lineId: bread, text: "Rye bread" }));
    expect(await whyLastStaysOnUndo()).toBe("It has changed since, so it stays.");
    expect(await wordsIn(sams, home)).toEqual(["Milk", "Rye bread"]);
  });

  it("stays when someone wrote inside, ticked or deleted what it made, and says who", async () => {
    const { program, alexes, sams, home } = household;
    const { milk, bread } = await party();
    await make(alexes, change("itemTick", { tickId: newId(), itemId: milk }));
    expect(await whyLastStaysOnUndo()).toBe("It has changed since, so it stays.");

    await program.items.add({ title: "Dinner", in: home, page: true });
    await alexes.sync();
    const dinner = [...alexes.items.values()].find(({ title }) => title === "Dinner")?.id ?? "";
    await make(alexes, lineCreate(newId(), dinner, "At eight"));
    expect(await whyLastStaysOnUndo()).toBe("It has changed since, so it stays.");
    expect(await wordsIn(sams, dinner)).toEqual(["At eight"]);

    await program.lines.set({ ids: [bread], text: "Rye", was: "Bread" });
    await make(alexes, change("delete", { id: bread }));
    expect(await whyLastStaysOnUndo()).toBe("member has deleted it since, so it stays.");
  });

  it("says in Settings whether it stays for good", async () => {
    const { program, sam, alexes } = household;
    const { bread } = await party();
    const [action] = (await program.history.list({})).actions;
    await make(alexes, change("delete", { id: bread }));
    const asked = { connectionId: program.connectionId, actionId: action?.id ?? "" };
    expect(await settings(sam.token).undoAction(asked)).toMatchObject({
      stays: "member has deleted it since, so it stays",
      onlyForNow: false,
    });
  });

  it("goes back in part when only something else about it changed", async () => {
    const { program, alexes, sams } = household;
    const { milk } = await party();
    await program.items.set({ ids: [milk], dating: { date: "2054-12-24" } });
    await make(alexes, change("itemSetTitle", { itemId: milk, title: "Oat milk" }));
    expect(await whyLastStaysOnUndo()).toBeNull();
    await sams.sync();
    expect(sams.items.get(milk)?.title).toBe("Oat milk");
    expect(sams.items.get(milk)?.when).toBeUndefined();
  });

  it("says which later action of its own to undo first", async () => {
    const { program } = household;
    const { milk } = await party();
    pass(1000);
    const later = await program.items.set({ ids: [milk], title: "Oats", was: "Milk" });
    const [, first] = (await program.history.list({})).actions;
    const refusal = await refusalOf(program.history.undo({ actionId: first?.id ?? "" }));
    expect(refusal).toEqual({
      code: Code.FailedPrecondition,
      message: `It has changed since with a later action: Renamed “Milk” to “Oats” (${later.action?.id}). Undo that one first.`,
    });
    expect(await whyLastStaysOnUndo()).toBeNull();
    await program.history.undo({ actionId: first?.id ?? "" });
  });

  it("stays when someone moved the same date, or holds the line now", async () => {
    const { program, alex, sam, alexes, sams, home } = household;
    const bins = newId();
    const when = { starts: "2054-12-22" };
    const repeats = { repeat: "FREQ=WEEKLY;BYDAY=TU", repeatFrom: RepeatFrom.SCHEDULE };
    await make(sams, itemCreate(bins, home, { title: "Bins", when, position: "D", ...repeats }));
    const occurrence = "2054-12-29";
    await program.items.skip({ ids: [bins], only: occurrence });
    await make(
      alexes,
      change("occurrenceSet", { itemId: bins, occurrence, when: { starts: "2054-12-30" } }),
    );
    expect(await whyLastStaysOnUndo()).toBe("It has changed since, so it stays.");

    const { bread } = await party();
    pass(1000);
    const { action } = await program.lines.set({ ids: [bread], text: "Rye", was: "Bread" });
    const [alexs, samsOwn] = [await OpenApp.open(alex), await OpenApp.open(sam)];
    const asked = { connectionId: program.connectionId, actionId: action?.id ?? "" };
    const stays = async () => {
      const { stays: why, onlyForNow } = await settings(sam.token).undoAction(asked);
      expect(onlyForNow).toBe(true);
      return why;
    };
    const writing = alexs.write(bread);
    writing.type("Rye", 3);
    await vi.waitFor(async () => {
      const refusal = await refusalOf(program.items.delete({ ids: [home] }));
      expect(refusal).not.toBeNull();
      const held = await refusalOf(program.lines.delete({ ids: [bread] }));
      expect(held?.message).toContain("member is writing in “Rye” now");
    });
    expect(await stays()).toContain("member is writing in “Rye” now");
    writing.leave();
    await alexs.sent();
    await samsOwn.shows(() => samsOwn.write(bread).type("Rye", 3));
    await vi.waitFor(async () => {
      expect((await refusalOf(program.lines.delete({ ids: [bread] })))?.message).toContain(
        "housemate",
      );
    });
    expect(await stays()).toContain("You are writing in “Rye” now");
  });

  describe("by moving one date, after it changed how often something comes", () => {
    const [tuesdayAfter, thursday] = ["2054-12-29", "2054-12-24"];
    const when = { starts: "2054-12-22" };
    const repeats = { repeat: "FREQ=WEEKLY;BYDAY=TU", repeatFrom: RepeatFrom.SCHEDULE };
    const bins = newId();
    const moves = (occurrence: string, starts: string) =>
      change("occurrenceSet", { itemId: bins, occurrence, when: { starts } });

    beforeEach(async () => {
      const { sams, home } = household;
      await make(sams, itemCreate(bins, home, { title: "Bins", when, ...repeats }));
    });

    const comesDaily = () =>
      household.program.items.set({ ids: [bins], dating: { repeat: "FREQ=DAILY" } });

    it("stays when that date would be gone", async () => {
      await comesDaily();
      await make(household.alexes, moves(thursday, "2054-12-25"));
      expect(await whyLastStaysOnUndo()).toBe("It has changed since, so it stays.");
    });

    it("goes back when it came on that date before too, which stays moved", async () => {
      const { alexes } = household;
      await comesDaily();
      await make(alexes, moves(tuesdayAfter, "2054-12-30"));
      expect(await whyLastStaysOnUndo()).toBeNull();
      await alexes.sync();
      expect(alexes.items.get(bins)).toMatchObject(repeats);
    });

    it("goes back when someone moved that date before the action", async () => {
      const monthly = { ...repeats, repeat: "FREQ=MONTHLY;BYMONTHDAY=22" };
      await make(
        household.alexes,
        moves(tuesdayAfter, "2054-12-30"),
        change("itemSetRepeat", { itemId: bins, ...monthly }),
      );
      await comesDaily();
      expect(await whyLastStaysOnUndo()).toBeNull();
    });
  });

  it("stays when what it was in is gone", async () => {
    const { program, alexes, home } = household;
    const [box, scarf] = [newId(), newId()];
    await make(
      alexes,
      itemCreate(box, home, { title: "Box" }),
      itemCreate(scarf, box, { title: "Scarf" }),
    );
    await program.items.move({ ids: [scarf], in: home });
    await make(alexes, change("delete", { id: box }));
    expect(await whyLastStaysOnUndo()).toBe("What it was in is deleted. Bring that back first.");
  });
});
