import { reset } from "cloudflare:test";
import { Code } from "@connectrpc/connect";
import { newId } from "@foyer/shared";
import { ItemService } from "@foyer/shared/gen/foyer/api/v1/item_pb";
import { BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import { RepeatFrom } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { change, itemCreate, lineCreate } from "../device";
import { closeApps, OpenApp } from "../open-app";
import { programWithoutKey, refusalOf } from "../programs";
import { type Household, idsOf, make, startHousehold, wordsIn } from "./program-writing";

const weekly = { repeat: "FREQ=WEEKLY;BYDAY=TU", repeatFrom: RepeatFrom.SCHEDULE };

let household: Household;

beforeEach(async () => {
  household = await startHousehold();
});

afterEach(async () => {
  await closeApps();
  vi.useRealTimers();
  await reset();
});

async function makeBins(values = {}): Promise<string> {
  const bins = newId();
  const when = { starts: "2054-12-22" };
  const usual = { title: "Bins", task: true, position: "D", when, ...weekly };
  await make(household.sams, itemCreate(bins, household.home, { ...usual, ...values }));
  return bins;
}

describe("adding an item", () => {
  it("adds a task to the Inbox unless it says where", async () => {
    const { program, sam, sams, alexes, home } = household;

    const milk = await program.items.add({ title: " Buy milk tomorrow " });
    const bread = await program.items.add({ title: "Bread", in: "home" });

    expect(milk).toMatchObject({
      item: { title: "Buy milk tomorrow", task: true, shared: false, in: [{ title: "Inbox" }] },
      action: { what: "Added “Buy milk tomorrow” to Inbox", undone: false },
    });
    expect(milk.item?.when).toBeUndefined();
    expect(bread.item).toMatchObject({ shared: true, in: [{ id: home, title: "Home" }] });
    expect(await wordsIn(alexes, home)).toEqual(["Bread"]);
    expect(await wordsIn(sams, sams.space(SpaceKind.INBOX))).toEqual(["Buy milk tomorrow"]);
    expect(sams.items.get(milk.item?.id ?? "")?.createdBy).toBe(sam.memberId);
  });

  it("puts it beside a row, or inside an item", async () => {
    const { program, sams, home } = household;
    const [party, cake] = [newId(), newId()];
    await make(
      sams,
      itemCreate(party, home, { title: "Party" }),
      itemCreate(cake, party, { title: "Cake", task: true }),
    );

    await program.items.add({ title: "Candles", beside: { case: "after", value: cake } });
    await program.items.add({
      title: "Guests",
      page: true,
      beside: { case: "before", value: cake },
    });
    await program.items.add({ title: "Clean up", in: party });

    expect(await wordsIn(sams, party)).toEqual(["Guests", "Cake", "Candles", "Clean up"]);
  });

  it("adds an event or a dated task as a row, and says which comes up next", async () => {
    const { program, sams, home } = household;
    const dating = { date: "2054-12-26", time: "19:00", endTime: "01:00" };

    const { item: dinner } = await program.items.add({
      title: "Dinner",
      in: home,
      page: true,
      dating,
    });
    const { item: goose } = await program.items.add({ title: "Goose", in: home, dating });
    const document = (await program.spaces.get({ space: home })).document;

    expect(dinner).toMatchObject({
      task: false,
      when: { starts: "2054-12-26T19:00", ends: "2054-12-27T01:00", timeZone: "" },
    });
    expect(idsOf(document?.rows ?? [])).toEqual([dinner?.id, goose?.id]);
    expect(document?.comingUp.map(({ title }) => title)).toEqual(["Dinner"]);
    expect(await wordsIn(sams, home)).toEqual(["Dinner", "Goose"]);
  });

  it("goes beside an event as beside any other row", async () => {
    const { program, sams, home } = household;
    const [dentist, bins] = [newId(), newId()];
    await make(
      sams,
      itemCreate(dentist, home, { title: "Dentist", when: { starts: "2054-12-23" } }),
      itemCreate(bins, home, { title: "Bins" }),
    );

    await program.items.add({ title: "Card", beside: { case: "after", value: dentist } });

    expect(await wordsIn(sams, home)).toEqual(["Dentist", "Card", "Bins"]);
  });

  it("starts repeating today, or on its rule's first date from the one given", async () => {
    const { items } = household.program;
    const daily = await items.add({ title: "Water", dating: { repeat: "FREQ=DAILY" } });
    const bins = await items.add({
      title: "Bins",
      dating: { date: "2054-12-24", repeat: "FREQ=WEEKLY;BYDAY=TU" },
    });
    const filter = await items.add({
      title: "Filter",
      dating: { date: "2054-12-24", repeat: "FREQ=MONTHLY;INTERVAL=3", afterTick: true },
    });

    expect(daily.item).toMatchObject({
      when: { starts: "2054-12-22" },
      repeat: { words: "every day" },
    });
    expect(bins.item).toMatchObject({ when: { starts: "2054-12-29" } });
    expect(filter.item).toMatchObject({
      when: { starts: "2054-12-24" },
      repeat: { afterTick: true },
    });
  });

  it.each([
    [{ title: " " }, "It needs a title."],
    [{ title: "One\nTwo" }, "A title is one line. Write the rest in lines inside it."],
    [{ title: "Milk", icon: "Big Milk" }, "An icon's name is made of"],
    [{ title: "Milk", dating: { date: "tomorrow" } }, "“tomorrow” isn't a day."],
    [{ title: "Milk", dating: { date: "2054-12-24", time: "9" } }, "“9” isn't a time."],
    [{ title: "Milk", dating: { repeat: "weekly" } }, "“weekly” isn't a way Foyer can repeat"],
    [{ title: "Milk", dating: { afterTick: true } }, "Counting from the day it's ticked"],
    [
      { title: "Milk", dating: { date: "2054-12-24", lastDay: "2054-12-20" } },
      "Its last day, 2054-12-20",
    ],
    [{ title: "Milk", actionId: "mine" }, "An action's id must be a UUID version 7."],
  ])("refuses %j", async (asked, why) => {
    const refusal = await refusalOf(household.program.items.add(asked));
    expect(refusal?.code).toBe(Code.InvalidArgument);
    expect(refusal?.message).toContain(why);
  });

  it("refuses a time without a day, and places it can't go", async () => {
    const { program, alexes, sams, home } = household;
    const [secret, line] = [newId(), newId()];
    await make(alexes, itemCreate(secret, alexes.space(SpaceKind.INBOX), { title: "Surprise" }));
    await make(sams, lineCreate(line, home, "Food"));
    const refused = (asked: Parameters<typeof program.items.add>[0]) =>
      refusalOf(program.items.add({ title: "Milk", ...asked }));

    expect(await refused({ dating: { time: "19:00" } })).toEqual({
      code: Code.FailedPrecondition,
      message: "It has no date, so say which day it's on too.",
    });
    expect((await refused({ in: secret }))?.code).toBe(Code.NotFound);
    expect((await refused({ in: line }))?.message).toContain("“Food” is a line");
    expect((await refused({ in: "Budget" }))?.message).toContain("The Budget is a plan");
    expect((await refused({ beside: { case: "after", value: secret } }))?.code).toBe(Code.NotFound);
    expect(
      (await refused({ in: "Presents", beside: { case: "after", value: line } }))?.message,
    ).toBe("“Food” is in “Home”, not in “Presents”.");
  });

  it("needs a key", async () => {
    const refusal = await refusalOf(programWithoutKey(ItemService).add({ title: "Milk" }));
    expect(refusal?.code).toBe(Code.Unauthenticated);
  });
});

describe("changing an item", () => {
  it("changes its title when that's still what was read", async () => {
    const { program, sams, home } = household;
    const milk = newId();
    await make(sams, itemCreate(milk, home, { title: "Milk", task: true }));

    const changed = await program.items.set({ ids: [milk], title: "Oat milk", was: "Milk" });
    const late = await refusalOf(program.items.set({ ids: [milk], title: "Soy", was: "Milk" }));

    expect(changed).toMatchObject({
      action: { what: "Renamed “Milk” to “Oat milk”" },
      rows: [{ row: { case: "item", value: { id: milk, title: "Oat milk" } } }],
    });
    expect(late).toEqual({
      code: Code.FailedPrecondition,
      message: "Its title has changed since you read it. Now it's “Oat milk”.",
    });
    expect(await wordsIn(sams, home)).toEqual(["Oat milk"]);
  });

  it("refuses a title someone is writing, and says who, while it can still be ticked and moved", async () => {
    const { program, alex, sam, sams, home, presents } = household;
    const [milk, bread] = [newId(), newId()];
    await make(
      sams,
      itemCreate(milk, home, { title: "Milk", task: true }),
      itemCreate(bread, home, { title: "Bread", task: true }),
    );
    const [alexs, samsOwn] = [await OpenApp.open(alex), await OpenApp.open(sam)];
    alexs.write(milk).type("Milk and", 8);
    samsOwn.write(bread).type("Bread and", 9);
    const isHeld = async (id: string, was: string) => {
      const refusal = await refusalOf(program.items.set({ ids: [id], title: "Rye", was }));
      expect(refusal?.message).toContain("is writing in");
    };
    await vi.waitFor(() => Promise.all([isHeld(milk, "?"), isHeld(bread, "?")]));

    const refused = await refusalOf(program.items.set({ ids: [milk], title: "Oats", was: "Milk" }));
    const own = await refusalOf(program.items.set({ ids: [bread], title: "Rye", was: "Bread" }));
    expect(refused).toMatchObject({ code: Code.FailedPrecondition });
    expect(refused?.message).toBe(
      "member is writing in “Milk” now, so it can't change. Try again in a minute.",
    );
    expect(own?.message).toContain("housemate is writing in “Bread” now");
    expect((await refusalOf(program.items.delete({ ids: [milk] })))?.message).toContain("member");

    expect((await program.items.tick({ ids: [milk] })).items[0]?.done?.by).toBe("housemate");
    await program.items.move({ ids: [milk], in: presents });
    expect(await wordsIn(sams, presents)).toEqual(["Milk"]);
  });

  it("gives and takes dates of several at once, all or none", async () => {
    const { program, sams, home } = household;
    const [milk, bread] = [newId(), newId()];
    await make(
      sams,
      itemCreate(milk, home, { title: "Milk", task: true }),
      itemCreate(bread, home, { title: "Bread", task: true }),
    );
    const ids = [milk, bread];
    const starts = async () => {
      await sams.sync();
      return ids.map((id) => sams.items.get(id)?.when?.starts ?? null);
    };

    const dated = await program.items.set({ ids, dating: { date: "2054-12-23" } });
    expect(dated.action?.what).toBe("Dated 2 tasks tomorrow");
    expect(await starts()).toEqual(["2054-12-23", "2054-12-23"]);

    const moved = await program.items.set({ ids: [milk], dating: { date: "2054-12-24" } });
    expect(moved.action?.what).toBe("Moved “Milk” to Thursday");

    const refusal = await refusalOf(
      program.items.set({ ids: [...ids, newId()], dating: { noDate: true } }),
    );
    expect(refusal?.code).toBe(Code.NotFound);
    expect(await starts()).toEqual(["2054-12-24", "2054-12-23"]);

    const taken = await program.items.set({ ids: [milk], dating: { noDate: true } });
    expect(taken.action?.what).toBe("Took the date off “Milk”");
    expect(await starts()).toEqual([null, "2054-12-23"]);
  });

  it("changes a time, an end and a last day, and keeps the rest", async () => {
    const { program, sams, home } = household;
    const party = newId();
    const when = { starts: "2054-12-26T19:00", ends: "2054-12-26T22:00" };
    await make(sams, itemCreate(party, home, { title: "Party", when }));
    const set = async (dating: NonNullable<Parameters<typeof program.items.set>[0]["dating"]>) => {
      const { rows } = await program.items.set({ ids: [party], dating });
      const [row] = rows;
      const now = row?.row.case === "item" ? row.row.value.when : undefined;
      return [now?.starts, now?.ends];
    };

    expect(await set({ time: "20:00" })).toEqual(["2054-12-26T20:00", "2054-12-26T23:00"]);
    expect(await set({ date: "2054-12-27" })).toEqual(["2054-12-27T20:00", "2054-12-27T23:00"]);
    expect(await set({ endTime: "02:00" })).toEqual(["2054-12-27T20:00", "2054-12-28T02:00"]);
    expect(await set({ lastDay: "2054-12-29", endTime: "12:00" })).toEqual([
      "2054-12-27T20:00",
      "2054-12-29T12:00",
    ]);
    expect(await set({ noTime: true })).toEqual(["2054-12-27", "2054-12-29"]);
    expect(await set({ lastDay: "2054-12-27" })).toEqual(["2054-12-27", ""]);
  });

  it("keeps the time zone a time is fixed in, as it's changed at the member's own", async () => {
    const { program, sams, home } = household;
    const call = newId();
    const timeZone = "America/New_York";
    const when = { starts: "2054-12-23T11:00", ends: "2054-12-23T12:00", timeZone };
    await make(sams, itemCreate(call, home, { title: "Call", when }));
    const stored = async () => {
      await sams.sync();
      return sams.items.get(call)?.when;
    };

    await program.items.set({ ids: [call], dating: { time: "19:00" } });
    expect(await stored()).toMatchObject({
      starts: "2054-12-23T13:00",
      ends: "2054-12-23T14:00",
      timeZone,
    });
    await program.items.set({ ids: [call], dating: { date: "2054-12-25", time: "03:00" } });
    expect(await stored()).toMatchObject({ starts: "2054-12-24T21:00", timeZone });
    await program.items.set({ ids: [call], dating: { noTime: true } });
    expect(await stored()).toMatchObject({ starts: "2054-12-25", timeZone: "" });
  });

  it("changes how it repeats, and stops it", async () => {
    const { items } = household.program;
    const bins = await makeBins();

    const monthly = await items.set({ ids: [bins], dating: { repeat: "FREQ=MONTHLY" } });
    expect(monthly.rows[0]?.row.value).toMatchObject({
      repeat: { words: "every month on the 22nd" },
    });
    const stopped = await items.set({ ids: [bins], dating: { noRepeat: true } });
    expect(stopped.rows[0]?.row.value).toMatchObject({ when: { starts: "2054-12-22" } });
    expect(stopped.rows[0]?.row.value).not.toHaveProperty("repeat.rule");
  });

  it("makes something a task, and one that's nothing more a line", async () => {
    const { program, sams, home } = household;
    const [milk, dinner, party] = [newId(), newId(), newId()];
    await make(
      sams,
      itemCreate(milk, home, { title: "Milk", task: true }),
      itemCreate(party, home, { title: "Party", icon: "cake" }),
      itemCreate(dinner, home, { title: "Dinner", when: { starts: "2054-12-23" } }),
    );

    const plain = await program.items.set({ ids: [milk, party], task: false });
    expect(plain.rows.map(({ row }) => row.case)).toEqual(["line", "item"]);
    expect(plain.rows[0]?.row.value).toMatchObject({ id: milk, text: "Milk" });

    const task = await program.items.set({ ids: [dinner], task: true });
    expect(task.action?.what).toBe("Made “Dinner” a task");
    expect(await wordsIn(sams, home)).toEqual(["Milk", "Party", "Dinner"]);
  });

  it("changes nothing when everything is so already", async () => {
    const { program, sams, home } = household;
    const milk = newId();
    await make(sams, itemCreate(milk, home, { title: "Milk", task: true, icon: "milk" }));
    const same = await program.items.set({ ids: [milk], title: "Milk", was: "Milk", icon: "milk" });
    expect(same.action).toBeUndefined();
    expect(same.rows).toHaveLength(1);
    expect((await program.history.list({})).actions).toEqual([]);
  });

  it("refuses what makes no sense, and spaces and the Budget's plan", async () => {
    const { program, sams, home } = household;
    const [milk, bread, rent] = [newId(), newId(), newId()];
    const budget = { kind: BudgetKind.EXPENSE, amount: 950_00n };
    const monthly = { repeat: "FREQ=MONTHLY", repeatFrom: RepeatFrom.SCHEDULE };
    await make(
      sams,
      itemCreate(milk, home, { title: "Milk" }),
      itemCreate(bread, home, { title: "Bread" }),
      itemCreate(rent, sams.space(SpaceKind.BUDGET), {
        ...{ title: "Rent", task: true, budget },
        ...{ when: { starts: "2055-01-05" }, ...monthly },
      }),
    );
    const refused = async (asked: Parameters<typeof program.items.set>[0]) =>
      (await refusalOf(program.items.set(asked)))?.message;
    const ids = [milk];

    expect(await refused({ task: true })).toBe("Say which items.");
    expect(await refused({ ids })).toBe("Say what to change.");
    expect(await refused({ ids, title: "Oats" })).toBe(
      "Say the title it had when you read it too.",
    );
    expect(await refused({ ids: [milk, bread], title: "Oats", was: "Milk" })).toBe(
      "Only one item at a time can get a title.",
    );
    expect(await refused({ ids, dating: { date: "2054-12-24", noDate: true } })).toContain(
      "at once",
    );
    expect(await refused({ ids, dating: { repeat: "FREQ=DAILY", afterTick: true } })).toBe(
      "Only a task can be counted from the day it's ticked.",
    );
    expect(await refused({ ids: [home], icon: "house" })).toContain("“Home” is a space");
    expect(await refused({ ids: [rent], icon: "house" })).toContain("“Rent” is part of the Budget");
    expect((await program.items.tick({ ids: [rent] })).items[0]).toMatchObject({
      when: { starts: "2055-02-05" },
    });
  });
});

describe("changing something that repeats", () => {
  const datesOf = async (id: string) => {
    const { program } = household;
    const { item } = (await program.items.get({ id })).document ?? {};
    return { starts: item?.when?.starts, rule: item?.repeat?.rule };
  };

  it("moves all its dates, unless it says which", async () => {
    const bins = await makeBins();
    await household.program.items.set({
      ids: [bins],
      dating: { date: "2054-12-24", time: "08:00" },
    });
    expect(await datesOf(bins)).toEqual({
      starts: "2054-12-24T08:00",
      rule: "FREQ=WEEKLY;BYDAY=TH",
    });
  });

  it("changes only one date, by its day or the one it was moved to", async () => {
    const { program, sams } = household;
    const bins = await makeBins();
    const moved = async (only: string, date: string) => {
      const dates = { case: "only", value: only } as const;
      return program.items.set({ ids: [bins], dates, dating: { date } });
    };

    expect((await moved("2054-12-29", "2054-12-30")).action?.what).toBe(
      "Moved “Bins” on Tue 29 Dec to Wed 30 Dec",
    );
    await moved("2054-12-30", "2054-12-31");
    await sams.sync();

    expect([...sams.occurrences.values()]).toMatchObject([
      { occurrence: "2054-12-29", when: { starts: "2054-12-31" } },
    ]);
    expect(await datesOf(bins)).toEqual({ starts: "2054-12-22", rule: weekly.repeat });
  });

  it("makes one date an item of its own when more than its dates change", async () => {
    const { program, sams } = household;
    const bins = await makeBins();
    const { rows } = await program.items.set({
      ...{ ids: [bins], title: "Bins and glass", was: "Bins" },
      ...{ dates: { case: "only", value: "2054-12-29" }, dating: { time: "09:00" } },
    });
    const [own] = rows;
    expect(own?.row.value).toMatchObject({
      title: "Bins and glass",
      when: { starts: "2054-12-29T09:00" },
    });
    expect(own?.row.value?.id).not.toBe(bins);
    await sams.sync();
    expect(sams.items.get(bins)?.title).toBe("Bins");
    expect(sams.occurrences.get(`${bins} 2054-12-29`)?.skipped).toBe(true);
  });

  it("changes one date and all later ones, in another item", async () => {
    const { program } = household;
    const bins = await makeBins();
    const dates = { case: "from", value: "2054-12-29" } as const;
    const { rows, action } = await program.items.set({
      ids: [bins],
      dates,
      dating: { date: "2054-12-30" },
    });
    const later = rows[0]?.row.value?.id ?? "";

    expect(action?.what).toBe("Moved “Bins” from Tue 29 Dec on to Wed 30 Dec");
    expect(await datesOf(later)).toEqual({ starts: "2054-12-30", rule: "FREQ=WEEKLY;BYDAY=WE" });
    expect((await datesOf(bins)).rule).toContain("UNTIL=20541228");
  });

  it("skips a date, and refuses a day it isn't on", async () => {
    const { program } = household;
    const bins = await makeBins();

    const { action, items } = await program.items.skip({ ids: [bins], only: "2054-12-22" });
    expect(action?.what).toBe("Skipped “Bins” today");
    expect(items[0]).toMatchObject({ when: { starts: "2054-12-29" }, late: false });

    const refused = (only: string) => refusalOf(program.items.skip({ ids: [bins], only }));
    expect((await refused("2054-12-22"))?.message).toBe("“Bins” isn't on today.");
    expect((await refused("2054-12-30"))?.message).toBe("“Bins” isn't on Wed 30 Dec.");
    expect((await refused("soon"))?.code).toBe(Code.InvalidArgument);
  });

  it("refuses single dates of what doesn't repeat, and what one date can't do", async () => {
    const { items } = household.program;
    const bins = await makeBins();
    const { item: milk } = await items.add({ title: "Milk" });
    const dates = { case: "only", value: "2054-12-22" } as const;
    const refused = async (asked: Parameters<typeof items.set>[0]) =>
      (await refusalOf(items.set({ ids: [bins], dates, ...asked })))?.message;

    expect(await refused({ ids: [milk?.id ?? ""], dating: { time: "09:00" } })).toBe(
      "“Milk” doesn't repeat, so it has no single dates.",
    );
    expect(await refused({ dating: { time: "09:00" } })).toBe(
      "“Bins” has no time on its other dates, so give them all the same one.",
    );
    expect(await refused({ dating: { noDate: true } })).toContain("Skip it instead.");
    expect(await refused({ dating: { repeat: "FREQ=DAILY" } })).toContain("not for only one");
  });
});

describe("ticking", () => {
  it("ticks tasks once, and takes it back", async () => {
    const { program, alexes, home } = household;
    const ids = [newId(), newId()];
    await make(alexes, ...ids.map((id) => itemCreate(id, home, { title: "Milk", task: true })));

    const ticked = await program.items.tick({ ids });
    expect(ticked.action?.what).toBe("Ticked 2 tasks");
    expect(ticked.items.map(({ done }) => done?.by)).toEqual(["housemate", "housemate"]);
    expect((await program.items.tick({ ids })).action).toBeUndefined();

    const back = await program.items.untick({ ids });
    expect(back.items.map(({ done }) => done)).toEqual([undefined, undefined]);
    expect((await program.items.untick({ ids })).action).toBeUndefined();
  });

  it("goes on to the next date of one that repeats, and back", async () => {
    const { items } = household.program;
    const bins = await makeBins();
    const starts = (answer: { items: { when?: { starts: string } }[] }) =>
      answer.items[0]?.when?.starts;

    expect(starts(await items.tick({ ids: [bins] }))).toBe("2054-12-29");
    expect(starts(await items.untick({ ids: [bins] }))).toBe("2054-12-22");
    await items.tick({ ids: [bins], only: "2054-12-29" });
    expect(starts(await items.tick({ ids: [bins] }))).toBe("2055-01-05");
    expect(starts(await items.untick({ ids: [bins], only: "2054-12-29" }))).toBe("2055-01-05");
  });

  it("refuses what isn't a task", async () => {
    const { program, sams, home } = household;
    const party = newId();
    await make(sams, itemCreate(party, home, { title: "Party" }));
    expect(await refusalOf(program.items.tick({ ids: [party] }))).toEqual({
      code: Code.FailedPrecondition,
      message: "“Party” isn't a task, so it can't be ticked.",
    });
  });
});

describe("moving and deleting items", () => {
  it("moves several into a space, one after another, or beside a row", async () => {
    const { program, sams, alexes, home, presents } = household;
    const [scarf, book, card, food] = [newId(), newId(), newId(), newId()];
    await make(
      sams,
      itemCreate(food, home, { title: "Food" }),
      ...[scarf, book, card].map((id, index) =>
        itemCreate(id, presents, { title: ["Scarf", "Book", "Card"][index], task: true }),
      ),
    );

    const moved = await program.items.move({ ids: [card, scarf], in: "Home" });
    expect(moved.action?.what).toBe("Moved 2 tasks to Home");
    expect(moved.items.every(({ shared }) => shared)).toBe(true);
    expect(await wordsIn(alexes, home)).toEqual(["Food", "Card", "Scarf"]);

    await program.items.move({ ids: [scarf], beside: { case: "before", value: food } });
    expect(await wordsIn(sams, home)).toEqual(["Scarf", "Food", "Card"]);
    await program.items.move({ ids: [card, scarf], in: food });
    expect(await wordsIn(sams, food)).toEqual(["Card", "Scarf"]);
    expect((await program.items.move({ ids: [card, scarf], in: food })).action).toBeUndefined();

    const inside = await refusalOf(program.items.move({ ids: [food], in: card }));
    expect(inside?.message).toBe("Something can't go inside itself.");
    expect((await refusalOf(program.items.move({ ids: [food] })))?.message).toContain("where");
  });

  it("moves an event to the end of the space it goes to", async () => {
    const { program, sams, home, presents } = household;
    const [scarf, dentist] = [newId(), newId()];
    await make(
      sams,
      itemCreate(dentist, home, { title: "Dentist", when: { starts: "2054-12-23" } }),
      itemCreate(scarf, presents, { title: "Scarf" }),
    );
    await program.items.move({ ids: [dentist], in: presents });
    await sams.sync();
    expect(sams.rowsOf(presents)).toEqual([scarf, dentist]);
  });

  it("deletes with everything inside, and nothing from an archived space", async () => {
    const { program, sams, home, presents } = household;
    const [party, cake, scarf] = [newId(), newId(), newId()];
    await make(
      sams,
      itemCreate(party, home, { title: "Party" }),
      itemCreate(cake, party, { title: "Cake" }),
      itemCreate(scarf, presents, { title: "Scarf" }),
      change("spaceSetArchived", { spaceId: presents, archived: true }),
    );

    expect((await program.items.delete({ ids: [cake, party] })).action?.what).toBe(
      "Deleted 2 items",
    );
    expect(await wordsIn(sams, home)).toEqual([]);
    expect(await refusalOf(program.items.delete({ ids: [scarf] }))).toEqual({
      code: Code.FailedPrecondition,
      message: "This space is archived. Restore it to change it.",
    });
  });
});
