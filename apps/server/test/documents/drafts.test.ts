import { reset } from "cloudflare:test";
import type { MessageInitShape } from "@bufbuild/protobuf";
import { newId } from "@foyer/shared/documents";
import { BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import {
  BudgetDraftChangeKind,
  type BudgetDraftItemSchema,
  type BudgetDraftLineSchema,
} from "@foyer/shared/gen/foyer/documents/v1/draft_pb";
import { type Item, RepeatFrom } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  type ChangeInit,
  change,
  checkDevices,
  type Device,
  itemCreate,
  join,
  lineCreate,
} from "./device";

const { ADD, EDIT, REMOVE } = BudgetDraftChangeKind;

const closed = "This draft is already the plan, and changes no more.";
const today = "2026-12-22";
const minute = 60 * 1000;

let alex: Device;
let sam: Device;
let budget: string;

beforeEach(async () => {
  alex = await join("Alex");
  sam = await join("Sam");
  budget = alex.space(SpaceKind.BUDGET);
});

afterEach(async () => {
  await checkDevices();
  await reset();
});

const syncBoth = () => Promise.all([alex.sync(), sam.sync()]);

type Values = {
  kind?: BudgetKind;
  amount?: bigint;
  task?: boolean;
  repeat?: string;
  due?: string;
};

async function inPlan(title: string, values: Values = {}): Promise<string> {
  const {
    kind = BudgetKind.EXPENSE,
    amount = 100_00n,
    due = "2027-01-15",
    repeat = "FREQ=MONTHLY",
    task = false,
  } = values;
  const id = newId();
  const made = itemCreate(id, budget, {
    title,
    task,
    repeat,
    repeatFrom: RepeatFrom.SCHEDULE,
    ...(due === "" ? {} : { when: { starts: due } }),
    budget: { kind, amount },
  });
  expect(await alex.make(made)).toEqual([null]);
  return id;
}

async function headingInPlan(text: string): Promise<string> {
  const id = newId();
  const values = { kind: LineKind.HEADING, budgetKind: BudgetKind.EXPENSE };
  expect(await alex.make(lineCreate(id, budget, text, values))).toEqual([null]);
  return id;
}

async function newDraft(name = "Trim subscriptions"): Promise<string> {
  const draftId = newId();
  expect(await alex.make(change("draftCreate", { draftId, name }))).toEqual([null]);
  return draftId;
}

type ItemFields = Omit<MessageInitShape<typeof BudgetDraftItemSchema>, "$typeName">;

type LineFields = Omit<MessageInitShape<typeof BudgetDraftLineSchema>, "$typeName">;

const itemChange = (
  draftId: string,
  targetId: string,
  value: ItemFields,
  kind: BudgetDraftChangeKind = EDIT,
): ChangeInit =>
  change("draftChange", { draftId, targetId, change: kind, target: { case: "item", value } });

const lineChange = (
  draftId: string,
  targetId: string,
  value: LineFields,
  kind: BudgetDraftChangeKind = EDIT,
): ChangeInit =>
  change("draftChange", { draftId, targetId, change: kind, target: { case: "line", value } });

const apply = (draftId: string, on = today) => change("draftApply", { draftId, today: on });

const car = {
  title: "Car loan",
  kind: BudgetKind.DEBT,
  amount: 380_00n,
  repeat: "FREQ=MONTHLY",
  due: "2027-01-15",
};

const changesIn = (device: Device, draftId: string) =>
  [...device.draftChanges.values()].filter((each) => each.draftId === draftId);

const titled = (device: Device, title: string): Item | undefined =>
  [...device.items.values()].find((item) => item.title === title);

describe("a budget draft", () => {
  it("shows to everyone, by its name, and changes nothing in the plan", async () => {
    const rent = await inPlan("Rent", { amount: 1_200_00n });
    const draftId = await newDraft();
    await sam.sync();
    expect(sam.drafts.get(draftId)).toMatchObject({
      name: "Trim subscriptions",
      madeBy: alex.memberId,
    });

    expect(
      await sam.make(
        change("draftRename", { draftId, name: " Lean month " }),
        itemChange(draftId, rent, { amount: 1_500_00n }),
      ),
    ).toEqual([null, null]);
    await sam.makeAt(Date.now() - minute, change("draftRename", { draftId, name: "Earlier" }));

    await alex.sync();
    expect(alex.drafts.get(draftId)?.name).toBe("Lean month");
    expect(alex.drafts.get(draftId)?.closedAt).toBe(undefined);
    expect(alex.items.get(rent)?.budget?.amount).toBe(1_200_00n);
    expect(changesIn(alex, draftId)).toMatchObject([{ targetId: rent, change: EDIT }]);
  });

  it("needs a new id and a name, and changes only while it's there", async () => {
    const draftId = await newDraft();
    const gone = await newDraft();
    await alex.make(change("draftDiscard", { draftId: gone }));

    expect(
      await alex.make(
        change("draftCreate", { draftId: "draft", name: "Again" }),
        change("draftCreate", { draftId, name: "Again" }),
        change("draftCreate", { draftId: gone, name: "Again" }),
        change("draftCreate", { draftId: newId(), name: "x".repeat(101) }),
        change("draftRename", { draftId, name: " " }),
        change("draftRename", { draftId: newId(), name: "Again" }),
        change("draftRename", { draftId: gone, name: "Again" }),
      ),
    ).toEqual([
      "A draft's id must be a UUID version 7.",
      "A draft with this id already exists.",
      "A draft with this id already exists.",
      "A draft's name can't be longer than 100 characters.",
      "A draft's name can't be blank.",
      "There's no such draft.",
      null,
    ]);
  });

  it("holds only its changes, each value the one set last, apart from other drafts", async () => {
    const films = await inPlan("Streaming", { kind: BudgetKind.SUBSCRIPTION, amount: 22_99n });
    const [trim, other] = [await newDraft(), await newDraft("No streaming")];
    const now = Date.now();

    await alex.makeAt(now, itemChange(trim, films, { amount: 15_00n }));
    await sam.makeAt(now, itemChange(trim, films, { title: " Films " }));
    await alex.makeAt(now - minute, itemChange(trim, films, { amount: 9_00n }));
    await alex.make(itemChange(other, films, {}, REMOVE));

    await syncBoth();
    expect(changesIn(sam, trim)).toMatchObject([
      { change: EDIT, target: { value: { title: "Films", amount: 15_00n } } },
    ]);
    expect(changesIn(sam, other)).toMatchObject([{ targetId: films, change: REMOVE }]);
    expect(sam.items.get(films)).toMatchObject({ title: "Streaming" });
  });

  it("refuses what the Budget couldn't hold, and adds what a kind means", async () => {
    const pay = await inPlan("Pay", { kind: BudgetKind.INCOME });
    const gym = await inPlan("Gym", {
      kind: BudgetKind.SUBSCRIPTION,
      repeat: "FREQ=YEARLY",
      task: true,
    });
    const line = newId();
    await alex.make(lineCreate(line, alex.space(SpaceKind.INBOX), "Milk"));
    const draftId = await newDraft();

    expect(
      await alex.make(
        itemChange(draftId, pay, { task: true }),
        itemChange(draftId, gym, { statement: { on: today, balance: 1n } }),
        itemChange(draftId, gym, { due: "January" }),
        itemChange(draftId, gym, { position: "V0" }),
        itemChange(draftId, newId(), { ...car, due: "" }, ADD),
        itemChange(draftId, newId(), { amount: 1n }),
        itemChange(draftId, budget, { title: "Mine" }),
        itemChange(draftId, gym, car, ADD),
        lineChange(draftId, line, { text: "Eggs" }),
        change("draftChange", { draftId, targetId: gym, change: EDIT }),
        itemChange(draftId, gym, {}, BudgetDraftChangeKind.UNSPECIFIED),
      ),
    ).toEqual([
      "Only an Expense, a Debt or a Subscription is paid by hand.",
      "Only a Debt has statements.",
      "A due date is a day, as in “2026-12-22”.",
      "That isn't a position.",
      "A budget item needs the date it's next due.",
      "That isn't a budget item.",
      "That isn't a budget item.",
      "An item or a line with this id already exists.",
      "That isn't a budget item.",
      "A draft changes an item or a line.",
      "A draft adds, changes or removes something.",
    ]);

    expect(await alex.make(itemChange(draftId, gym, { kind: BudgetKind.BUDGET }))).toEqual([null]);
    await alex.sync();
    expect(changesIn(alex, draftId)).toMatchObject([
      { target: { value: { due: "", repeat: "FREQ=MONTHLY", task: false } } },
    ]);
  });

  it("changes nothing it takes out, and takes back what it added when that's removed", async () => {
    const rent = await inPlan("Rent");
    const draftId = await newDraft();
    const [carId, note] = [newId(), newId()];
    const inCar = { parentId: carId, kind: LineKind.TEXT, text: "Fixed", position: "V" };
    await alex.make(
      itemChange(draftId, rent, { amount: 1n }),
      itemChange(draftId, carId, car, ADD),
      lineChange(draftId, note, inCar, ADD),
    );
    await sam.sync();
    expect(changesIn(sam, draftId)).toHaveLength(3);

    expect(
      await alex.make(
        itemChange(draftId, rent, {}, REMOVE),
        itemChange(draftId, carId, {}, REMOVE),
        itemChange(draftId, rent, { amount: 2n }),
        lineChange(draftId, newId(), { ...inCar, parentId: rent }, ADD),
      ),
    ).toEqual([
      null,
      null,
      "This draft takes it out. Take that back to change it.",
      "This draft takes it out. Take that back to change it.",
    ]);

    await sam.sync();
    expect(changesIn(sam, draftId)).toMatchObject([{ targetId: rent, change: REMOVE }]);
  });

  it("keeps a line in its section or its document", async () => {
    const [rent, gym] = [await inPlan("Rent"), await inPlan("Gym")];
    const draftId = await newDraft();
    const [heading, note] = [newId(), newId()];
    const top = { kind: LineKind.HEADING, text: "Home", position: "V" };
    const under = (parentId: string) => ({
      parentId,
      kind: LineKind.TEXT,
      text: "Due on the 1st",
      position: "V",
    });

    expect(
      await alex.make(
        lineChange(draftId, heading, top, ADD),
        lineChange(draftId, heading, { ...top, budgetKind: BudgetKind.EXPENSE }, ADD),
        lineChange(draftId, note, under(rent), ADD),
        lineChange(draftId, note, under(gym), ADD),
        lineChange(draftId, heading, { kind: LineKind.TEXT }, ADD),
        lineChange(draftId, note, { text: "One\nTwo" }, ADD),
        lineChange(draftId, note, { text: "Due on the 2nd" }, ADD),
      ),
    ).toEqual([
      "Only a line at the top of the Budget is in the section of a kind.",
      null,
      null,
      "In the Budget, a line stays in its kind's section or its document.",
      "Only budget items, and lines in their documents, go in the Budget.",
      "A line can't hold line breaks.",
      null,
    ]);
  });

  it("takes a change back, with the lines it adds under an item it added", async () => {
    const rent = await inPlan("Rent");
    const draftId = await newDraft();
    const [carId, note] = [newId(), newId()];
    const inCar = { parentId: carId, kind: LineKind.TEXT, text: "Fixed", position: "V" };
    await alex.make(
      itemChange(draftId, rent, { amount: 1n }),
      itemChange(draftId, carId, car, ADD),
      lineChange(draftId, note, inCar, ADD),
    );
    const undo = change("draftUndoChange", { draftId, targetId: carId });

    expect(await sam.make(undo, undo)).toEqual([null, null]);

    await syncBoth();
    expect(changesIn(alex, draftId)).toMatchObject([{ targetId: rent }]);
  });

  it("does the rest again right after a change is taken back, with the lines it had added", async () => {
    const rent = await inPlan("Rent");
    const draftId = await newDraft();
    const note = newId();
    const inRent = { parentId: rent, kind: LineKind.TEXT, text: "Till June", position: "V" };
    await alex.make(itemChange(draftId, rent, { amount: 1n }));
    await sam.make(
      itemChange(draftId, rent, { title: "Flat" }),
      lineChange(draftId, note, inRent, ADD),
    );

    expect(
      await alex.make(
        change("draftUndoChange", { draftId, targetId: rent }),
        itemChange(draftId, rent, { title: "Flat" }),
        lineChange(draftId, note, inRent, ADD),
      ),
    ).toEqual([null, null, null]);

    await syncBoth();
    const left = changesIn(sam, draftId);
    expect(left).toHaveLength(2);
    const ofRent = left.find(({ targetId }) => targetId === rent)?.target;
    expect(ofRent).toMatchObject({ case: "item", value: { title: "Flat" } });
    expect(ofRent?.case === "item" && ofRent.value.amount).toBe(undefined);
    expect(left.find(({ targetId }) => targetId === note)).toMatchObject({
      change: ADD,
      target: { case: "line", value: inRent },
    });
  });

  it("takes back only the statement it sets for a Debt, keeping its other changes", async () => {
    const debt = { kind: BudgetKind.DEBT };
    const [card, loan] = [await inPlan("Card", debt), await inPlan("Loan", debt)];
    const draftId = await newDraft();
    const van = newId();
    const statement = { on: "2026-12-01", balance: 2_000_00n, rate: 1990 };
    await alex.make(
      itemChange(draftId, card, { amount: 50_00n, statement }),
      itemChange(draftId, loan, { statement }),
      itemChange(draftId, van, { ...car, title: "Van", statement }, ADD),
    );
    const undo = (itemId: string) => change("draftUndoStatement", { draftId, itemId });

    expect(await sam.make(undo(card), undo(loan), undo(van), undo(card), undo(newId()))).toEqual(
      Array(5).fill(null),
    );

    await syncBoth();
    const left = changesIn(alex, draftId);
    expect(left.map(({ targetId }) => targetId).sort()).toEqual([card, van].sort());
    for (const { target } of left) {
      expect(target.case === "item" && target.value.statement).toBe(undefined);
    }
  });

  it("is thrown away with its changes, but not once it's the plan", async () => {
    const rent = await inPlan("Rent");
    const [draftId, applied] = [await newDraft(), await newDraft("Applied")];
    await alex.make(itemChange(draftId, rent, { amount: 1n }), apply(applied));
    await sam.sync();
    const discard = (id: string) => change("draftDiscard", { draftId: id });

    expect(
      await sam.make(
        discard(draftId),
        discard(draftId),
        itemChange(draftId, rent, { amount: 2n }),
        apply(draftId),
        discard(applied),
      ),
    ).toEqual([null, null, null, null, closed]);

    await syncBoth();
    expect([...alex.drafts.keys()]).toEqual([applied]);
    expect(alex.draftChanges.size).toBe(0);
    expect(alex.items.get(rent)?.budget?.amount).toBe(100_00n);
  });
});

describe("making a draft the plan", () => {
  it("applies its changes together, keeps the plan before, and closes it", async () => {
    const [rent, gym] = [await inPlan("Rent", { amount: 1_200_00n }), await inPlan("Gym")];
    const [heading, old] = [await headingInPlan("Home"), await headingInPlan("Old")];
    const draftId = await newDraft("New car");
    const [carId, note] = [newId(), newId()];
    const statement = { on: "2026-12-15", balance: 9_000_00n, rate: 690 };
    const inCar = { parentId: carId, kind: LineKind.TEXT, text: "Fixed rate", position: "V" };
    await alex.make(
      itemChange(draftId, rent, { title: "Flat", amount: 1_500_00n, position: "zz" }),
      itemChange(draftId, gym, {}, REMOVE),
      itemChange(draftId, carId, { ...car, position: "A", statement }, ADD),
      lineChange(draftId, note, inCar, ADD),
      lineChange(draftId, heading, {
        text: "Flat",
        kind: LineKind.SMALL_HEADING,
        position: "zzz",
      }),
      lineChange(draftId, old, {}, REMOVE),
    );

    expect(await sam.make(apply(draftId))).toEqual([null]);

    await syncBoth();
    expect(alex.rowsOf(budget)).toEqual([carId, rent, heading]);
    expect(alex.items.get(rent)).toMatchObject({ title: "Flat", budget: { amount: 1_500_00n } });
    expect(alex.items.get(carId)).toMatchObject({
      title: "Car loan",
      when: { starts: "2027-01-15" },
      budget: { kind: BudgetKind.DEBT, amount: 380_00n },
    });
    expect([...alex.statements.values()]).toMatchObject([{ itemId: carId, ...statement }]);
    expect(alex.rowsOf(carId)).toEqual([note]);
    expect(alex.lines.get(heading)).toMatchObject({ text: "Flat", kind: LineKind.SMALL_HEADING });

    expect(alex.drafts.get(draftId)?.closedAt).toBeDefined();
    const [version] = [...alex.versions.values()];
    expect(version).toMatchObject({ draftId, draftName: "New car", madeBy: sam.memberId });
    expect(version?.plan?.items.map(({ title }) => title).sort()).toEqual(["Gym", "Rent"]);
    expect(version?.plan?.lines.map(({ text }) => text).sort()).toEqual(["Home", "Old"]);

    expect(await alex.make(itemChange(draftId, rent, { amount: 1n }), apply(draftId))).toEqual([
      closed,
      null,
    ]);
    await alex.sync();
    expect(alex.versions.size).toBe(1);
  });

  it("wins over changes to the plan made before it, whenever they arrive", async () => {
    const rent = await inPlan("Rent");
    const draftId = await newDraft();
    const before = Date.now() - minute;
    const wanted = { title: "Flat", amount: 2n, due: "2027-02-01", position: "zz" };
    await alex.make(itemChange(draftId, rent, wanted), apply(draftId));

    await sam.makeAt(before, change("itemSetTitle", { itemId: rent, title: "Old" }));
    await sam.makeAt(before, change("budgetSetAmount", { itemId: rent, amount: 1n }));
    await sam.makeAt(before, change("itemSetWhen", { itemId: rent, when: { starts: today } }));
    await sam.makeAt(before, change("move", { id: rent, parentId: budget, position: "A" }));

    await alex.sync();
    expect(alex.items.get(rent)).toMatchObject({
      title: "Flat",
      when: { starts: "2027-02-01" },
      position: "zz",
      budget: { amount: 2n },
    });
  });

  it("leaves out changes to what was deleted since, and other drafts open", async () => {
    const [rent, gym] = [await inPlan("Rent"), await inPlan("Gym")];
    const [draftId, other] = [await newDraft(), await newDraft("Other")];
    await alex.make(
      itemChange(draftId, gym, { amount: 1n }),
      itemChange(draftId, rent, { amount: 2n }),
      itemChange(other, rent, { amount: 3n }),
      change("delete", { id: gym }),
    );
    expect(await alex.make(itemChange(draftId, gym, { amount: 4n }), apply(draftId))).toEqual([
      null,
      null,
    ]);

    await sam.sync();
    expect(sam.items.has(gym)).toBe(false);
    expect(sam.items.get(rent)?.budget?.amount).toBe(2n);
    expect(sam.drafts.get(other)?.closedAt).toBe(undefined);
    expect(changesIn(sam, other)).toHaveLength(1);
  });

  it("changes kinds as the plan's own changes would", async () => {
    const gym = await inPlan("Gym", { repeat: "FREQ=YEARLY", task: true });
    const food = await inPlan("Food", { kind: BudgetKind.BUDGET, due: "" });
    const draftId = await newDraft();
    await alex.make(
      itemChange(draftId, gym, { kind: BudgetKind.BUDGET }),
      itemChange(draftId, food, { kind: BudgetKind.EXPENSE, due: "2027-01-05" }),
      apply(draftId),
    );

    await sam.sync();
    expect(sam.items.get(gym)).toMatchObject({
      task: false,
      repeat: "FREQ=MONTHLY",
      budget: { kind: BudgetKind.BUDGET },
    });
    expect(sam.items.get(gym)?.when).toBe(undefined);
    expect(sam.items.get(food)).toMatchObject({
      when: { starts: "2027-01-05" },
      budget: { kind: BudgetKind.EXPENSE },
    });
  });

  it("leaves what a kind means alone when a later change of the kind won", async () => {
    const rent = await inPlan("Rent", { task: true });
    const [draftId, applied] = [await newDraft(), await newDraft()];
    await alex.make(
      itemChange(draftId, rent, { kind: BudgetKind.DEBT }),
      itemChange(applied, rent, { kind: BudgetKind.INCOME }),
    );
    for (const kind of [BudgetKind.INCOME, BudgetKind.BUDGET]) {
      expect(await sam.makeAt(Date.now() - minute, itemChange(draftId, rent, { kind }))).toBe(null);
    }
    await alex.make(change("budgetSetKind", { itemId: rent, kind: BudgetKind.SUBSCRIPTION }));
    expect(await sam.makeAt(Date.now() - minute, apply(applied))).toBe(null);

    await alex.sync();
    expect(changesIn(alex, draftId)[0]?.target.value).toMatchObject({ kind: BudgetKind.DEBT });
    expect(changesIn(alex, draftId)[0]?.target.value).not.toHaveProperty("task", false);
    expect(changesIn(alex, draftId)[0]?.target.value).not.toHaveProperty("due", "");
    expect(alex.items.get(rent)).toMatchObject({
      task: true,
      budget: { kind: BudgetKind.SUBSCRIPTION },
    });
  });

  it("moves on a bill it makes paid by hand whose date has passed", async () => {
    const weekly = { repeat: "FREQ=WEEKLY", due: "2026-12-01" };
    const [water, phone] = [await inPlan("Water", weekly), await inPlan("Phone", weekly)];
    const rent = await inPlan("Rent", { ...weekly, task: true });
    const draftId = await newDraft();
    await alex.make(
      itemChange(draftId, water, { task: true }),
      itemChange(draftId, phone, { task: true, due: "2027-01-19" }),
      itemChange(draftId, rent, { due: "2026-12-22" }),
      apply(draftId, "2027-01-10"),
    );

    await sam.sync();
    expect(sam.items.get(water)?.when?.starts).toBe("2027-01-12");
    expect(sam.items.get(phone)?.when?.starts).toBe("2027-01-19");
    expect(sam.items.get(rent)?.when?.starts).toBe("2026-12-22");
  });

  it("is refused as a whole when the plan no longer fits a change, or without a today", async () => {
    const [rent, gym] = [await inPlan("Rent"), await inPlan("Gym")];
    const draftId = await newDraft();
    await alex.make(
      itemChange(draftId, gym, { amount: 1n }),
      itemChange(draftId, rent, { task: true }),
      change("budgetSetKind", { itemId: rent, kind: BudgetKind.INCOME }),
    );

    expect(await alex.make(apply(draftId), apply(draftId, "tomorrow"))).toEqual([
      "“Rent”: Only an Expense, a Debt or a Subscription is paid by hand.",
      "Today is a day, as in “2026-12-22”.",
    ]);

    await sam.sync();
    expect(sam.items.get(gym)?.budget?.amount).toBe(100_00n);
    expect(sam.drafts.get(draftId)?.closedAt).toBe(undefined);
    expect(sam.versions.size).toBe(0);
  });
});

describe("putting back an earlier plan", () => {
  it("opens a draft of the differences, which puts it back once it's the plan", async () => {
    const [rent, gym] = [await inPlan("Rent"), await inPlan("Gym", { due: "2026-12-10" })];
    const heading = await headingInPlan("Home");
    const draftId = await newDraft();
    const carId = newId();
    await alex.make(
      itemChange(draftId, rent, { amount: 2n }),
      itemChange(draftId, gym, {}, REMOVE),
      itemChange(draftId, carId, car, ADD),
      lineChange(draftId, heading, { text: "Flat" }),
      apply(draftId),
    );
    await alex.sync();
    const versionId = [...alex.versions.keys()][0] ?? "";
    const back = newId();

    expect(
      await sam.make(
        change("draftFromVersion", { draftId: back, versionId, name: "Before", today }),
      ),
    ).toEqual([null]);

    await syncBoth();
    expect(alex.drafts.get(back)).toMatchObject({ name: "Before", madeBy: sam.memberId });
    expect(changesIn(alex, back)).toHaveLength(4);
    expect(alex.items.get(rent)?.budget?.amount).toBe(2n);

    await alex.make(apply(back));
    await sam.sync();
    expect(sam.items.get(rent)?.budget?.amount).toBe(100_00n);
    expect(titled(sam, "Gym")?.when?.starts).toBe("2027-01-10");
    expect(titled(sam, "Gym")?.id).not.toBe(gym);
    expect(sam.items.has(carId)).toBe(false);
    expect(sam.lines.get(heading)?.text).toBe("Home");
  });

  it("needs an earlier plan, a name, a new id and a today", async () => {
    const applied = await newDraft();
    await alex.make(apply(applied));
    await alex.sync();
    const versionId = [...alex.versions.keys()][0] ?? "";
    const wanted = { draftId: newId(), versionId, name: "Before", today };
    const from = (values: Partial<typeof wanted>) =>
      change("draftFromVersion", { ...wanted, ...values });

    expect(
      await alex.make(
        from({ versionId: newId() }),
        from({ name: "" }),
        from({ draftId: applied }),
        from({ today: "" }),
      ),
    ).toEqual([
      "There's no such earlier plan.",
      "A draft's name can't be blank.",
      "A draft with this id already exists.",
      "Today is a day, as in “2026-12-22”.",
    ]);
  });
});
