import { reset } from "cloudflare:test";
import type { MessageInitShape } from "@bufbuild/protobuf";
import { newId } from "@foyer/shared";
import {
  BudgetDraftChangeKind,
  type BudgetDraftItemSchema,
  type BudgetDraftLineSchema,
  BudgetDraftTarget,
} from "@foyer/shared/gen/foyer/budget/v1/budget_pb";
import { BudgetKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { type ChangeResult, type Row, RowKind } from "@foyer/shared/gen/foyer/sync/v1/sync_pb";
import { afterEach, describe, expect, it } from "vitest";
import {
  budgetItemCreate,
  type ChangeInit,
  Device,
  draftChange,
  draftCreate,
  idOf,
  itemDelete,
  itemSetBudgetKind,
  listLineCreate,
  madeAt,
  signIn,
} from "./sync-device";

const alex = "member@example.com";
const sam = "housemate@example.com";

const devices: Device[] = [];

async function connect(email: string): Promise<{ device: Device; memberId: string }> {
  const { memberId, token } = await signIn(email);
  const device = await Device.connect(token);
  devices.push(device);
  await device.welcome();
  return { device, memberId };
}

afterEach(async () => {
  for (const device of devices.splice(0)) device.close();
  await reset();
});

function resultOf(result: ChangeResult | undefined) {
  if (result?.result.case === "refused") return { refused: result.result.value.reason };
  return { committed: result?.result.case === "seq" };
}

async function pushed(device: Device, change: ChangeInit) {
  const result = resultOf((await device.push(change)).results[0]);
  await device.settle();
  return result;
}

async function rowsOf(device: Device): Promise<Row[]> {
  return (await device.catchUp()).flatMap(({ rows }) => rows);
}

function of<Case extends NonNullable<Row["row"]["case"]>>(rows: Row[], kind: Case) {
  return rows.flatMap(({ row }) =>
    row.case === kind ? [row.value as Extract<Row["row"], { case: Case }>["value"]] : [],
  );
}

function deletedIn(rows: Row[], kind: RowKind): string[] {
  return of(rows, "deleted").flatMap((ref) => (ref.kind === kind ? [ref.id] : []));
}

async function budgetOf(device: Device): Promise<string> {
  const spaces = of(await rowsOf(device), "space");
  return spaces.find((space) => space.kind === SpaceKind.BUDGET)?.id ?? "";
}

async function newItem(
  device: Device,
  item: Parameters<typeof budgetItemCreate>[0],
): Promise<string> {
  const create = budgetItemCreate(item);
  expect(await pushed(device, create)).toEqual({ committed: true });
  return idOf(create);
}

async function newDraft(device: Device, name = "Trim subscriptions"): Promise<string> {
  const create = draftCreate(name);
  expect(await pushed(device, create)).toEqual({ committed: true });
  return idOf(create);
}

type ItemFields = Omit<MessageInitShape<typeof BudgetDraftItemSchema>, "$typeName">;

type LineFields = Omit<MessageInitShape<typeof BudgetDraftLineSchema>, "$typeName">;

function inDraft(
  draftId: string,
  targetId: string,
  change: BudgetDraftChangeKind,
  fields: { item: ItemFields } | { line: LineFields } | null,
  at?: number,
): ChangeInit {
  const value = {
    draftId,
    targetId,
    target: fields && "line" in fields ? BudgetDraftTarget.LINE : BudgetDraftTarget.ITEM,
    change,
    fields: !fields
      ? { case: undefined }
      : "item" in fields
        ? { case: "item" as const, value: fields.item }
        : { case: "line" as const, value: fields.line },
  };
  return draftChange({ case: "draftChange", value }, at === undefined ? {} : { at: madeAt(at) });
}

const edit = (draftId: string, itemId: string, item: ItemFields, at?: number) =>
  inDraft(draftId, itemId, BudgetDraftChangeKind.EDIT, { item }, at);

const add = (draftId: string, itemId: string, item: ItemFields) =>
  inDraft(draftId, itemId, BudgetDraftChangeKind.ADD, { item });

const addLine = (draftId: string, lineId: string, line: LineFields) =>
  inDraft(draftId, lineId, BudgetDraftChangeKind.ADD, { line });

const removal = (draftId: string, targetId: string, target = BudgetDraftTarget.ITEM) =>
  draftChange({
    case: "draftChange",
    value: { draftId, targetId, target, change: BudgetDraftChangeKind.REMOVE },
  });

const apply = (draftId: string, on?: string) =>
  draftChange({ case: "draftApply", value: { draftId, on } });

const car = {
  title: "Car loan",
  budgetKind: BudgetKind.DEBT,
  amount: 380_00n,
  repeat: "FREQ=MONTHLY",
  date: "2027-01-15",
};

describe("a budget draft", () => {
  it("is opened, renamed and sent to every member, and changes nothing in the plan", async () => {
    const { device: alexDevice, memberId: alexId } = await connect(alex);
    const { device: samDevice } = await connect(sam);
    const budget = await budgetOf(alexDevice);
    const rent = await newItem(alexDevice, { spaceId: budget, title: "Rent", amount: 1_200_00n });
    await samDevice.updates();

    const draftId = await newDraft(alexDevice);
    expect(of(await samDevice.updates(), "budgetDraft")).toEqual([
      expect.objectContaining({ id: draftId, name: "Trim subscriptions", madeBy: alexId }),
    ]);
    const rename = draftChange({ case: "draftRename", value: { draftId, name: " Lean month " } });
    expect(await pushed(samDevice, rename)).toEqual({ committed: true });
    expect(await pushed(alexDevice, edit(draftId, rent, { amount: 1_500_00n }))).toEqual({
      committed: true,
    });

    const rows = await rowsOf(samDevice);
    const [draft] = of(rows, "budgetDraft");
    expect(draft?.name).toBe("Lean month");
    expect(draft?.closedAt).toBeUndefined();
    expect(of(rows, "item").find(({ id }) => id === rent)?.amount).toBe(1_200_00n);
    const blank = draftChange({ case: "draftRename", value: { draftId, name: "  " } });
    expect(await pushed(samDevice, blank)).toEqual({ refused: "A draft's name can't be blank." });
  });

  it("needs a new id and a name of at most 100 characters", async () => {
    const { device } = await connect(alex);
    const draftId = await newDraft(device);
    const reopen = (id: string, name = "Again"): ChangeInit => ({
      changeId: newId(),
      at: madeAt(Date.now()),
      change: { case: "draftCreate", value: { draftId: id, name } },
    });

    expect(await pushed(device, reopen("not-an-id"))).toEqual({
      refused: "A draft's id must be a UUID version 7.",
    });
    expect(await pushed(device, reopen(draftId))).toEqual({
      refused: "A draft with this id already exists.",
    });
    expect(await pushed(device, draftChange({ case: "draftDiscard", value: { draftId } }))).toEqual(
      {
        committed: true,
      },
    );
    expect(await pushed(device, reopen(draftId))).toEqual({
      refused: "A draft with this id already exists.",
    });
    expect(await pushed(device, draftCreate("x".repeat(101)))).toEqual({
      refused: "A draft's name can't be longer than 100 characters.",
    });
  });

  it("takes the rename made last, and ignores one of a draft thrown away", async () => {
    const { device } = await connect(alex);
    const draftId = await newDraft(device, "Holiday");
    const gone = await newDraft(device, "Gone");
    const now = Date.now();
    const rename = (id: string, name: string, at = now) =>
      draftChange({ case: "draftRename", value: { draftId: id, name } }, { at: madeAt(at) });
    await pushed(device, draftChange({ case: "draftDiscard", value: { draftId: gone } }));

    expect(await pushed(device, rename(draftId, "Summer"))).toEqual({ committed: true });
    expect(await pushed(device, rename(draftId, "Winter", now - 60_000))).toEqual({
      committed: true,
    });
    expect(await pushed(device, rename(gone, "Back"))).toEqual({ committed: true });

    const drafts = of(await rowsOf(device), "budgetDraft");
    expect(drafts.map(({ id, name }) => [id, name])).toEqual([[draftId, "Summer"]]);
  });

  it("holds only its changes, merged field by field, apart from other drafts", async () => {
    const { device } = await connect(alex);
    const { device: samDevice } = await connect(sam);
    const budget = await budgetOf(device);
    const streaming = await newItem(device, {
      spaceId: budget,
      title: "Streaming",
      budgetKind: BudgetKind.SUBSCRIPTION,
      amount: 22_99n,
    });
    const trim = await newDraft(device);
    const other = await newDraft(device, "No streaming");
    const now = Date.now();

    expect(await pushed(device, edit(trim, streaming, { amount: 15_00n }, now))).toEqual({
      committed: true,
    });
    expect(await pushed(samDevice, edit(trim, streaming, { title: "Films" }, now))).toEqual({
      committed: true,
    });
    expect(await pushed(device, edit(trim, streaming, { amount: 9_00n }, now - 60_000))).toEqual({
      committed: true,
    });
    expect(await pushed(device, removal(other, streaming))).toEqual({ committed: true });

    const rows = await rowsOf(device);
    const changes = of(rows, "budgetDraftChange");
    expect(changes).toEqual([
      expect.objectContaining({
        draftId: trim,
        targetId: streaming,
        target: BudgetDraftTarget.ITEM,
        change: BudgetDraftChangeKind.EDIT,
        fields: {
          case: "item",
          value: expect.objectContaining({ amount: 15_00n, title: "Films" }),
        },
      }),
      expect.objectContaining({
        draftId: other,
        targetId: streaming,
        change: BudgetDraftChangeKind.REMOVE,
        fields: { case: undefined },
      }),
    ]);
    expect(of(rows, "item").find(({ id }) => id === streaming)).toMatchObject({
      title: "Streaming",
      amount: 22_99n,
    });
  });

  it("refuses what wouldn't make a budget item over the plan, and adds what a kind implies", async () => {
    const { device } = await connect(alex);
    const budget = await budgetOf(device);
    const pay = await newItem(device, {
      spaceId: budget,
      title: "Pay",
      budgetKind: BudgetKind.INCOME,
      amount: 3_000_00n,
    });
    const gym = await newItem(device, {
      spaceId: budget,
      title: "Gym",
      budgetKind: BudgetKind.SUBSCRIPTION,
      amount: 360_00n,
      repeat: "FREQ=YEARLY",
      paidByHand: true,
    });
    const draftId = await newDraft(device);

    expect(await pushed(device, edit(draftId, pay, { paidByHand: true }))).toEqual({
      refused: "Income and Budgets are never paid by hand.",
    });
    expect(
      await pushed(device, edit(draftId, gym, { statement: { on: "2026-12-01", balance: 1n } })),
    ).toEqual({ refused: "Only a Debt has a balance and a rate." });
    expect(await pushed(device, add(draftId, newId(), { ...car, title: " " }))).toEqual({
      refused: "A title can't be blank.",
    });
    expect(await pushed(device, edit(draftId, newId(), { amount: 1n }))).toEqual({
      refused: "There's no such item in the Budget space.",
    });

    expect(await pushed(device, edit(draftId, gym, { budgetKind: BudgetKind.BUDGET }))).toEqual({
      committed: true,
    });
    const [change] = of(await rowsOf(device), "budgetDraftChange");
    expect(change?.fields.value).toMatchObject({
      budgetKind: BudgetKind.BUDGET,
      date: "",
      repeat: "FREQ=MONTHLY",
      paidByHand: false,
    });
    expect(await pushed(device, edit(draftId, gym, { budgetKind: BudgetKind.EXPENSE }))).toEqual({
      refused: "A budget item always has a date it's next due.",
    });

    expect(await pushed(device, removal(draftId, pay))).toEqual({ committed: true });
    expect(await pushed(device, edit(draftId, pay, { amount: 1n }))).toEqual({
      refused: "This draft takes it out. Take that back to change it.",
    });
  });

  it("keeps a line in its place, and never under an item it takes out", async () => {
    const { device } = await connect(alex);
    const budget = await budgetOf(device);
    const rent = await newItem(device, { spaceId: budget, title: "Rent" });
    const gym = await newItem(device, { spaceId: budget, title: "Gym" });
    const bills = listLineCreate({
      spaceId: budget,
      markdown: "## Bills",
      budgetKind: BudgetKind.EXPENSE,
    });
    const old = listLineCreate({
      spaceId: budget,
      markdown: "## Old",
      budgetKind: BudgetKind.EXPENSE,
    });
    await pushed(device, bills);
    await pushed(device, old);
    const draftId = await newDraft(device);
    const heading = newId();
    const note = newId();
    const top = { markdown: "## Home", position: "a" };

    expect(await pushed(device, addLine(draftId, heading, top))).toEqual({
      refused: "A line at the top of the Budget space's list is in a kind's section.",
    });
    const atTop = { ...top, budgetKind: BudgetKind.EXPENSE };
    expect(await pushed(device, addLine(draftId, heading, atTop))).toEqual({ committed: true });
    const underRent = { parentId: rent, markdown: "Due on the 1st", position: "a" };
    expect(await pushed(device, addLine(draftId, note, underRent))).toEqual({ committed: true });
    expect(await pushed(device, addLine(draftId, note, { ...underRent, parentId: gym }))).toEqual({
      refused: "In the Budget space, a line stays in its kind's section or its document.",
    });
    await pushed(device, removal(draftId, gym));
    const underGym = { parentId: gym, markdown: "Cancel", position: "a" };
    expect(await pushed(device, addLine(draftId, newId(), underGym))).toEqual({
      refused: "A line can't go under an item the draft takes out.",
    });
    const missing = inDraft(draftId, newId(), BudgetDraftChangeKind.EDIT, {
      line: { markdown: "" },
    });
    expect(await pushed(device, missing)).toEqual({
      refused: "There's no such line in the Budget space.",
    });
    const move = inDraft(draftId, idOf(bills), BudgetDraftChangeKind.EDIT, {
      line: { position: "X" },
    });
    expect(await pushed(device, move)).toEqual({ committed: true });
    const removeOld = removal(draftId, idOf(old), BudgetDraftTarget.LINE);
    expect(await pushed(device, removeOld)).toEqual({ committed: true });

    expect(await pushed(device, apply(draftId))).toEqual({ committed: true });

    const lines = of(await rowsOf(device), "listLine");
    expect(lines.find(({ id }) => id === heading)).toMatchObject({
      markdown: "## Home",
      budgetKind: BudgetKind.EXPENSE,
      parentId: "",
    });
    expect(lines.find(({ id }) => id === note)).toMatchObject({ parentId: rent });
    expect(lines.find(({ id }) => id === idOf(bills))?.position).toBe("X");
    expect(lines.find(({ id }) => id === idOf(old))).toBeUndefined();
  });

  it("turns an edit removed into a removal, and takes back an add removed, with its lines", async () => {
    const { device } = await connect(alex);
    const budget = await budgetOf(device);
    const rent = await newItem(device, { spaceId: budget, title: "Rent" });
    const draftId = await newDraft(device);
    const carId = newId();
    await pushed(device, edit(draftId, rent, { amount: 1n }));
    await pushed(device, add(draftId, carId, car));
    const fixed = { parentId: carId, markdown: "Fixed", position: "a" };
    await pushed(device, addLine(draftId, newId(), fixed));

    expect(await pushed(device, removal(draftId, rent))).toEqual({ committed: true });
    expect(await pushed(device, removal(draftId, carId))).toEqual({ committed: true });

    const rows = await rowsOf(device);
    expect(of(rows, "budgetDraftChange")).toEqual([
      expect.objectContaining({
        targetId: rent,
        change: BudgetDraftChangeKind.REMOVE,
        fields: { case: undefined },
      }),
    ]);
    expect(deletedIn(rows, RowKind.BUDGET_DRAFT_CHANGE)).toHaveLength(2);
  });

  it("takes a change back, and an added item with the lines the draft adds under it", async () => {
    const { device } = await connect(alex);
    const budget = await budgetOf(device);
    const rent = await newItem(device, { spaceId: budget, title: "Rent" });
    const draftId = await newDraft(device);
    const carId = newId();
    await pushed(device, edit(draftId, rent, { amount: 1n }));
    await pushed(device, add(draftId, carId, car));
    await pushed(
      device,
      addLine(draftId, newId(), { parentId: carId, markdown: "Fixed", position: "a" }),
    );
    expect(of(await rowsOf(device), "budgetDraftChange")).toHaveLength(3);

    const undo = (targetId: string) =>
      draftChange({ case: "draftUndoChange", value: { draftId, targetId } });
    expect(await pushed(device, undo(carId))).toEqual({ committed: true });
    expect(await pushed(device, undo(carId))).toEqual({ committed: true });

    const rows = await rowsOf(device);
    expect(of(rows, "budgetDraftChange").map(({ targetId }) => targetId)).toEqual([rent]);
    expect(deletedIn(rows, RowKind.BUDGET_DRAFT_CHANGE)).toHaveLength(2);
  });

  it("takes back only the statement it sets for a Debt, keeping its other changes", async () => {
    const { device: alexDevice } = await connect(alex);
    const { device: samDevice } = await connect(sam);
    const budget = await budgetOf(alexDevice);
    const card = await newItem(alexDevice, { spaceId: budget, ...car, title: "Card" });
    const loan = await newItem(alexDevice, { spaceId: budget, ...car });
    const draftId = await newDraft(alexDevice);
    const addedId = newId();
    const statement = { on: "2026-12-01", balance: 2_000_00n, rate: 1990 };
    await pushed(alexDevice, edit(draftId, card, { amount: 50_00n, statement }));
    await pushed(alexDevice, edit(draftId, loan, { statement }));
    await pushed(alexDevice, add(draftId, addedId, { ...car, title: "Van", statement }));

    const undo = (itemId: string) =>
      draftChange({ case: "draftUndoStatement", value: { draftId, itemId } });
    for (const itemId of [card, loan, addedId]) {
      expect(await pushed(samDevice, undo(itemId))).toEqual({ committed: true });
    }
    expect(await pushed(samDevice, undo(card))).toEqual({ committed: true });
    expect(await pushed(samDevice, undo(newId()))).toEqual({ committed: true });

    const rows = await rowsOf(alexDevice);
    const changes = of(rows, "budgetDraftChange");
    expect(changes.map(({ targetId }) => targetId).sort()).toEqual([addedId, card].sort());
    for (const { fields } of changes) {
      expect(fields.case === "item" && fields.value.statement).toBeFalsy();
    }
    expect(changes.find(({ targetId }) => targetId === card)?.fields.value).toMatchObject({
      amount: 50_00n,
    });
    expect(changes.find(({ targetId }) => targetId === addedId)).toMatchObject({
      change: BudgetDraftChangeKind.ADD,
      fields: { value: { title: "Van", amount: car.amount } },
    });
    expect(deletedIn(rows, RowKind.BUDGET_DRAFT_CHANGE)).toHaveLength(1);

    expect(await pushed(alexDevice, apply(draftId))).toEqual({ committed: true });
    expect(of(await rowsOf(alexDevice), "debtStatement")).toEqual([]);
    expect(await pushed(alexDevice, undo(card))).toEqual({
      refused: "This draft is already the plan, and changes no more.",
    });
    const thrown = await newDraft(alexDevice, "Thrown away");
    await pushed(alexDevice, draftChange({ case: "draftDiscard", value: { draftId: thrown } }));
    const undoThrown = draftChange({
      case: "draftUndoStatement",
      value: { draftId: thrown, itemId: card },
    });
    expect(await pushed(alexDevice, undoThrown)).toEqual({ committed: true });
  });

  it("is thrown away with its changes, changing nothing, but not once it's the plan", async () => {
    const { device } = await connect(alex);
    const budget = await budgetOf(device);
    const rent = await newItem(device, { spaceId: budget, title: "Rent", amount: 1_200_00n });
    const draftId = await newDraft(device);
    await pushed(device, edit(draftId, rent, { amount: 1n }));
    const discard = (id: string) => draftChange({ case: "draftDiscard", value: { draftId: id } });

    expect(await pushed(device, discard(draftId))).toEqual({ committed: true });
    expect(await pushed(device, discard(draftId))).toEqual({ committed: true });
    expect(await pushed(device, edit(draftId, rent, { amount: 2n }))).toEqual({ committed: true });
    expect(await pushed(device, apply(draftId))).toEqual({ committed: true });

    const rows = await rowsOf(device);
    expect(of(rows, "budgetVersion")).toEqual([]);
    expect(of(rows, "budgetDraft")).toEqual([]);
    expect(of(rows, "budgetDraftChange")).toEqual([]);
    expect(deletedIn(rows, RowKind.BUDGET_DRAFT)).toEqual([draftId]);
    expect(of(rows, "item").find(({ id }) => id === rent)?.amount).toBe(1_200_00n);

    const applied = await newDraft(device);
    await pushed(device, apply(applied));
    expect(await pushed(device, discard(applied))).toEqual({
      refused: "This draft is already the plan, and changes no more.",
    });
  });
});

describe("making a draft the plan", () => {
  it("applies its changes together, keeps the plan before as an earlier plan, and closes it", async () => {
    const { device } = await connect(alex);
    const { device: samDevice, memberId: samId } = await connect(sam);
    const budget = await budgetOf(device);
    const rent = await newItem(device, { spaceId: budget, title: "Rent", amount: 1_200_00n });
    const gym = await newItem(device, {
      spaceId: budget,
      title: "Gym",
      budgetKind: BudgetKind.SUBSCRIPTION,
    });
    const heading = listLineCreate({
      spaceId: budget,
      markdown: "## Home",
      budgetKind: BudgetKind.EXPENSE,
    });
    await pushed(device, heading);
    const draftId = await newDraft(device, "New car");
    const carId = newId();
    const noteId = newId();
    for (const change of [
      edit(draftId, rent, { title: "Flat", amount: 1_500_00n }),
      removal(draftId, gym),
      add(draftId, carId, {
        ...car,
        position: "a",
        statement: { on: "2026-12-15", balance: 9_000_00n, rate: 690 },
      }),
      addLine(draftId, noteId, { parentId: carId, markdown: "Fixed rate", position: "a" }),
      inDraft(draftId, idOf(heading), BudgetDraftChangeKind.EDIT, {
        line: { markdown: "## Flat" },
      }),
    ]) {
      expect(await pushed(device, change)).toEqual({ committed: true });
    }
    await samDevice.settle();
    await samDevice.updates();

    expect(await pushed(samDevice, apply(draftId))).toEqual({ committed: true });

    const rows = await rowsOf(device);
    const items = of(rows, "item");
    expect(items.find(({ id }) => id === rent)).toMatchObject({ title: "Flat", amount: 1_500_00n });
    expect(items.find(({ id }) => id === gym)).toBeUndefined();
    expect(items.find(({ id }) => id === carId)).toMatchObject({
      title: "Car loan",
      budgetKind: BudgetKind.DEBT,
      spaceId: budget,
      date: "2027-01-15",
      position: "a",
    });
    expect(of(rows, "debtStatement")).toEqual([
      expect.objectContaining({ itemId: carId, on: "2026-12-15", balance: 9_000_00n, rate: 690 }),
    ]);
    const lines = of(rows, "listLine");
    expect(lines.find(({ id }) => id === noteId)).toMatchObject({ parentId: carId });
    expect(lines.find(({ id }) => id === idOf(heading))?.markdown).toBe("## Flat");

    const [draft] = of(rows, "budgetDraft");
    expect(draft?.closedAt).toBeDefined();
    const [version] = of(rows, "budgetVersion");
    expect(version).toMatchObject({ draftId, draftName: "New car", madeBy: samId });
    const before = version?.plan;
    expect(before?.items.map(({ title }) => title).sort()).toEqual(["Gym", "Rent"]);
    expect(before?.items.find(({ id }) => id === rent)?.amount).toBe(1_200_00n);
    expect(before?.lines.map(({ markdown }) => markdown)).toEqual(["## Home"]);
    expect(before?.statements).toEqual([]);

    expect(await pushed(device, edit(draftId, rent, { amount: 1n }))).toEqual({
      refused: "This draft is already the plan, and changes no more.",
    });
    expect(await pushed(device, apply(draftId))).toEqual({ committed: true });
    expect(of(await rowsOf(device), "budgetVersion")).toHaveLength(1);
  });

  it("drops a change to an item deleted since, and leaves other drafts open", async () => {
    const { device } = await connect(alex);
    const budget = await budgetOf(device);
    const rent = await newItem(device, { spaceId: budget, title: "Rent", amount: 1_200_00n });
    const gym = await newItem(device, { spaceId: budget, title: "Gym" });
    const draftId = await newDraft(device);
    const other = await newDraft(device, "Other");
    await pushed(device, edit(draftId, gym, { amount: 1_00n }));
    await pushed(device, edit(draftId, rent, { amount: 1_300_00n }));
    await pushed(device, edit(other, rent, { amount: 1_100_00n }));
    await pushed(device, itemDelete(gym));
    expect(await pushed(device, edit(draftId, gym, { amount: 2_00n }))).toEqual({
      committed: true,
    });

    expect(await pushed(device, apply(draftId))).toEqual({ committed: true });

    const rows = await rowsOf(device);
    const dropped = of(rows, "budgetDraftChange").find(({ targetId }) => targetId === gym);
    expect(dropped?.fields.value).toMatchObject({ amount: 1_00n });
    expect(of(rows, "item").find(({ id }) => id === rent)?.amount).toBe(1_300_00n);
    expect(of(rows, "item").find(({ id }) => id === gym)).toBeUndefined();
    const open = of(rows, "budgetDraft").find(({ id }) => id === other);
    expect(open?.closedAt).toBeUndefined();
    expect(of(rows, "budgetDraftChange").filter(({ draftId: id }) => id === other)).toHaveLength(1);
  });

  it("changes kinds, and a Debt's balance, as the plan's own changes would", async () => {
    const { device } = await connect(alex);
    const budget = await budgetOf(device);
    const gym = await newItem(device, {
      spaceId: budget,
      title: "Gym",
      budgetKind: BudgetKind.SUBSCRIPTION,
      repeat: "FREQ=YEARLY",
      paidByHand: true,
    });
    const food = await newItem(device, {
      spaceId: budget,
      title: "Food",
      budgetKind: BudgetKind.BUDGET,
      date: "",
    });
    const card = await newItem(device, {
      spaceId: budget,
      title: "Card",
      budgetKind: BudgetKind.DEBT,
    });
    const draftId = await newDraft(device);
    await pushed(device, edit(draftId, gym, { budgetKind: BudgetKind.BUDGET }));
    await pushed(
      device,
      edit(draftId, food, { budgetKind: BudgetKind.EXPENSE, date: "2027-01-05" }),
    );
    const statement = { on: "2026-12-01", balance: 2_000_00n, rate: 1990 };
    await pushed(device, edit(draftId, card, { statement }));

    expect(await pushed(device, apply(draftId))).toEqual({ committed: true });

    const rows = await rowsOf(device);
    const items = of(rows, "item");
    expect(items.find(({ id }) => id === gym)).toMatchObject({
      budgetKind: BudgetKind.BUDGET,
      date: "",
      repeat: "FREQ=MONTHLY",
      paidByHand: false,
    });
    expect(items.find(({ id }) => id === food)).toMatchObject({
      budgetKind: BudgetKind.EXPENSE,
      date: "2027-01-05",
    });
    expect(of(rows, "debtStatement")).toEqual([
      expect.objectContaining({ itemId: card, ...statement }),
    ]);
  });

  it("moves on a bill it makes paid by hand whose date has passed, from the device's today", async () => {
    const { device } = await connect(alex);
    const budget = await budgetOf(device);
    const weekly = { spaceId: budget, repeat: "FREQ=WEEKLY", date: "2026-12-01" };
    const water = await newItem(device, { ...weekly, title: "Water" });
    const power = await newItem(device, { ...weekly, title: "Power" });
    const phone = await newItem(device, { ...weekly, title: "Phone" });
    const rent = await newItem(device, { ...weekly, title: "Rent", paidByHand: true });
    const food = await newItem(device, {
      spaceId: budget,
      title: "Food",
      budgetKind: BudgetKind.BUDGET,
      date: "",
    });
    const draftId = await newDraft(device, "Pay by hand");
    const gas = newId();
    for (const change of [
      edit(draftId, water, { paidByHand: true, date: "2026-12-22" }),
      edit(draftId, power, { paidByHand: true }),
      edit(draftId, phone, { paidByHand: true, date: "2027-01-12" }),
      edit(draftId, rent, { date: "2026-12-22" }),
      edit(draftId, food, {
        budgetKind: BudgetKind.EXPENSE,
        repeat: "FREQ=WEEKLY",
        date: "2026-12-22",
        paidByHand: true,
      }),
      add(draftId, gas, {
        title: "Gas",
        budgetKind: BudgetKind.EXPENSE,
        amount: 30_00n,
        repeat: "FREQ=WEEKLY",
        date: "2026-12-22",
        paidByHand: true,
      }),
    ]) {
      expect(await pushed(device, change)).toEqual({ committed: true });
    }

    expect(await pushed(device, apply(draftId, "2027-01-10"))).toEqual({ committed: true });

    const dates = new Map(of(await rowsOf(device), "item").map(({ id, date }) => [id, date]));
    expect(dates.get(water)).toBe("2027-01-12");
    expect(dates.get(power)).toBe("2027-01-12");
    expect(dates.get(phone)).toBe("2027-01-12");
    expect(dates.get(rent)).toBe("2026-12-22");
    expect(dates.get(food)).toBe("2027-01-12");
    expect(dates.get(gas)).toBe("2026-12-22");
  });

  it("keeps a bill's date when it's made the plan before that date, or by a device without a today", async () => {
    const { device } = await connect(alex);
    const budget = await budgetOf(device);
    const weekly = { spaceId: budget, repeat: "FREQ=WEEKLY", date: "2026-12-01" };
    const water = await newItem(device, { ...weekly, title: "Water" });
    const power = await newItem(device, { ...weekly, title: "Power" });
    const early = await newDraft(device, "Early");
    const old = await newDraft(device, "From an older device");
    await pushed(device, edit(early, water, { paidByHand: true, date: "2026-12-22" }));
    await pushed(device, edit(old, power, { paidByHand: true, date: "2026-12-22" }));

    expect(await pushed(device, apply(early, "2026-12-22"))).toEqual({ committed: true });
    expect(await pushed(device, apply(old))).toEqual({ committed: true });

    const items = of(await rowsOf(device), "item");
    expect(items.find(({ id }) => id === water)).toMatchObject({
      date: "2026-12-22",
      paidByHand: true,
    });
    expect(items.find(({ id }) => id === power)).toMatchObject({
      date: "2026-12-22",
      paidByHand: true,
    });
  });

  it("refuses a today that isn't a day", async () => {
    const { device } = await connect(alex);
    const draftId = await newDraft(device);

    expect(await pushed(device, apply(draftId, "10 January"))).toEqual({
      refused: "Today must be a day, as in “2026-12-18”.",
    });
    expect(of(await rowsOf(device), "budgetDraft")[0]?.closedAt).toBeUndefined();
  });

  it("is refused as a whole when the plan no longer fits one of its changes", async () => {
    const { device } = await connect(alex);
    const budget = await budgetOf(device);
    const rent = await newItem(device, { spaceId: budget, title: "Rent", amount: 1_200_00n });
    const draftId = await newDraft(device);
    await pushed(device, edit(draftId, rent, { amount: 1_500_00n, paidByHand: true }));
    await pushed(device, itemSetBudgetKind(rent, BudgetKind.INCOME));

    expect(await pushed(device, apply(draftId))).toEqual({
      refused: "“Rent”: Income and Budgets are never paid by hand.",
    });

    const rows = await rowsOf(device);
    expect(of(rows, "item").find(({ id }) => id === rent)?.amount).toBe(1_200_00n);
    expect(of(rows, "budgetDraft")[0]?.closedAt).toBeUndefined();
    expect(of(rows, "budgetVersion")).toEqual([]);
  });
});

describe("putting back an earlier plan", () => {
  it("opens a draft of the differences, which puts the plan back once it's the plan", async () => {
    const { device } = await connect(alex);
    const budget = await budgetOf(device);
    const rent = await newItem(device, { spaceId: budget, title: "Rent", amount: 1_200_00n });
    const gym = await newItem(device, { spaceId: budget, title: "Gym", amount: 36_99n });
    const draftId = await newDraft(device, "New car");
    const carId = newId();
    await pushed(device, edit(draftId, rent, { amount: 1_500_00n }));
    await pushed(device, removal(draftId, gym));
    await pushed(device, add(draftId, carId, car));
    await pushed(device, apply(draftId));
    const [version] = of(await rowsOf(device), "budgetVersion");

    const back = newId();
    const fromVersion = draftChange({
      case: "draftFromVersion",
      value: { draftId: back, versionId: version?.id, name: "Before “New car”", on: "2026-12-18" },
    });
    expect(await pushed(device, fromVersion)).toEqual({ committed: true });

    const changes = of(await rowsOf(device), "budgetDraftChange").filter(
      ({ draftId: id }) => id === back,
    );
    const kinds = changes.map(({ targetId, change }) => [targetId, change]);
    expect(kinds).toHaveLength(3);
    expect(kinds).toEqual(
      expect.arrayContaining([
        [rent, BudgetDraftChangeKind.EDIT],
        [expect.not.stringMatching(gym), BudgetDraftChangeKind.ADD],
        [carId, BudgetDraftChangeKind.REMOVE],
      ]),
    );
    expect(await pushed(device, apply(back))).toEqual({ committed: true });

    const items = of(await rowsOf(device), "item");
    expect(items.map(({ title, amount }) => [title, amount]).sort()).toEqual([
      ["Gym", 36_99n],
      ["Rent", 1_200_00n],
    ]);
    expect(items.find(({ title }) => title === "Gym")).toMatchObject({ date: "2027-01-01" });
    expect(items.find(({ title }) => title === "Gym")?.id).not.toBe(gym);
  });

  it("refuses an earlier plan that doesn't exist, or a today that isn't a day", async () => {
    const { device } = await connect(alex);
    const fromVersion = draftChange({
      case: "draftFromVersion",
      value: { draftId: newId(), versionId: newId(), name: "Back", on: "2026-12-18" },
    });

    expect(await pushed(device, fromVersion)).toEqual({ refused: "There's no such earlier plan." });
    const notADay = draftChange({
      case: "draftFromVersion",
      value: { draftId: newId(), versionId: newId(), name: "Back", on: "18 December" },
    });
    expect(await pushed(device, notADay)).toEqual({
      refused: "Today must be a day, as in “2026-12-18”.",
    });
  });
});
