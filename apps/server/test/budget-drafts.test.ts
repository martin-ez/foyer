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

const apply = (draftId: string) => draftChange({ case: "draftApply", value: { draftId } });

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

  it("is thrown away with its changes, but not once it's the plan", async () => {
    const { device } = await connect(alex);
    const budget = await budgetOf(device);
    const rent = await newItem(device, { spaceId: budget, title: "Rent", amount: 1_200_00n });
    const draftId = await newDraft(device);
    await pushed(device, edit(draftId, rent, { amount: 1n }));
    const discard = (id: string) => draftChange({ case: "draftDiscard", value: { draftId: id } });

    expect(await pushed(device, discard(draftId))).toEqual({ committed: true });
    expect(await pushed(device, discard(draftId))).toEqual({ committed: true });
    expect(await pushed(device, edit(draftId, rent, { amount: 2n }))).toEqual({ committed: true });

    const rows = await rowsOf(device);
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

    expect(await pushed(device, apply(draftId))).toEqual({ committed: true });

    const rows = await rowsOf(device);
    expect(of(rows, "item").find(({ id }) => id === rent)?.amount).toBe(1_300_00n);
    expect(of(rows, "item").find(({ id }) => id === gym)).toBeUndefined();
    const open = of(rows, "budgetDraft").find(({ id }) => id === other);
    expect(open?.closedAt).toBeUndefined();
    expect(of(rows, "budgetDraftChange").filter(({ draftId: id }) => id === other)).toHaveLength(1);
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
    expect(
      changes.map(({ targetId, change }) => [targetId === gym ? "new" : targetId, change]),
    ).toEqual([
      [rent, BudgetDraftChangeKind.EDIT],
      [expect.any(String), BudgetDraftChangeKind.ADD],
      [carId, BudgetDraftChangeKind.REMOVE],
    ]);
    expect(await pushed(device, apply(back))).toEqual({ committed: true });

    const items = of(await rowsOf(device), "item");
    expect(items.map(({ title, amount }) => [title, amount]).sort()).toEqual([
      ["Gym", 36_99n],
      ["Rent", 1_200_00n],
    ]);
    expect(items.find(({ title }) => title === "Gym")).toMatchObject({ date: "2027-01-01" });
    expect(items.find(({ title }) => title === "Gym")?.id).not.toBe(gym);
  });

  it("refuses an earlier plan that doesn't exist", async () => {
    const { device } = await connect(alex);
    const fromVersion = draftChange({
      case: "draftFromVersion",
      value: { draftId: newId(), versionId: newId(), name: "Back", on: "2026-12-18" },
    });

    expect(await pushed(device, fromVersion)).toEqual({ refused: "There's no such earlier plan." });
  });
});
