import { reset } from "cloudflare:test";
import { timestampMs } from "@bufbuild/protobuf/wkt";
import { newId } from "@foyer/shared";
import { BudgetKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { type ChangeResult, type Row, RowKind } from "@foyer/shared/gen/foyer/sync/v1/sync_pb";
import { afterEach, describe, expect, it } from "vitest";
import {
  budgetItemCreate,
  type ChangeInit,
  Device,
  debtDeleteStatement,
  debtSetStatement,
  idOf,
  itemCreate,
  itemDelete,
  itemSetBudgetKind,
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

async function rowsCaughtUpBy(device: Device): Promise<Row[]> {
  return (await device.catchUp()).flatMap(({ rows }) => rows);
}

function statementsIn(rows: Row[]) {
  return rows.flatMap(({ row }) => (row.case === "debtStatement" ? [row.value] : []));
}

function deletedIn(rows: Row[], kind: RowKind) {
  return rows.flatMap(({ row }) =>
    row.case === "deleted" && row.value.kind === kind ? [row.value.id] : [],
  );
}

function resultOf(result: ChangeResult | undefined) {
  if (result?.result.case === "refused") return { refused: result.result.value.reason };
  return { committed: result?.result.case === "seq" };
}

async function pushEach(device: Device, ...changes: ChangeInit[]) {
  const results = [];
  for (const change of changes) results.push(resultOf((await device.push(change)).results[0]));
  return results;
}

async function spaceOf(device: Device, kind: SpaceKind): Promise<string> {
  const rows = await rowsCaughtUpBy(device);
  const found = rows.flatMap(({ row }) => (row.case === "space" ? [row.value] : []));
  return found.find((space) => space.kind === kind)?.id ?? "";
}

async function newDebt(device: Device, budgetKind = BudgetKind.DEBT): Promise<string> {
  const spaceId = await spaceOf(device, SpaceKind.BUDGET);
  const create = budgetItemCreate({ spaceId, title: "Credit card", budgetKind, amount: 25000n });
  expect(resultOf((await device.push(create)).results[0])).toEqual({ committed: true });
  await device.updates();
  return idOf(create);
}

describe("a Debt's statements", () => {
  it("are added by any member and sent to every member, with who set them and when", async () => {
    const { device: alexDevice } = await connect(alex);
    const { device: samDevice, memberId: samId } = await connect(sam);
    const itemId = await newDebt(alexDevice);
    await samDevice.updates();
    const setAt = Date.now() - 5_000;
    const set = debtSetStatement(
      { itemId, on: "2026-12-01", balance: 840000n, rate: 1990 },
      { at: madeAt(setAt) },
    );

    const committed = await samDevice.push(set);

    expect(resultOf(committed.results[0])).toEqual({ committed: true });
    const expected = {
      id: idOf(set),
      itemId,
      on: "2026-12-01",
      balance: 840000n,
      rate: 1990,
      setBy: samId,
    };
    const [sent] = statementsIn(await alexDevice.updates());
    expect(sent).toMatchObject(expected);
    expect(sent?.setAt && timestampMs(sent.setAt)).toBe(setAt);
    expect(statementsIn(await rowsCaughtUpBy(alexDevice))).toEqual([
      expect.objectContaining(expected),
    ]);
  });

  it("are all kept, on any day, each with a rate or keeping the one before", async () => {
    const { device } = await connect(alex);
    const itemId = await newDebt(device);
    const first = debtSetStatement({ itemId, on: "2026-11-01", balance: 900000n, rate: 1990 });
    const sameDay = debtSetStatement({ itemId, on: "2026-11-01", balance: 880000n, rate: 1990 });
    const unrated = debtSetStatement({ itemId, on: "2026-12-01", balance: 840000n });
    const paidOff = debtSetStatement({ itemId, on: "2027-01-01", balance: 0n, rate: 0 });

    const results = await pushEach(device, first, sameDay, unrated, paidOff);

    expect(results.every(({ committed }) => committed)).toBe(true);
    const kept = statementsIn(await rowsCaughtUpBy(device));
    expect(kept.map(({ id, balance }) => [id, balance])).toEqual([
      [idOf(first), 900000n],
      [idOf(sameDay), 880000n],
      [idOf(unrated), 840000n],
      [idOf(paidOff), 0n],
    ]);
    expect(kept.find(({ id }) => id === idOf(unrated))?.rate).toBeUndefined();
    expect(kept.find(({ id }) => id === idOf(paidOff))?.rate).toBe(0);
  });

  it("refuse a balance below nothing or too large, a rate out of range, and a day that isn't one", async () => {
    const { device } = await connect(alex);
    const itemId = await newDebt(device);
    const on = "2026-12-01";

    const results = await pushEach(
      device,
      debtSetStatement({ itemId, on, balance: -1n, rate: 1990 }),
      debtSetStatement({ itemId, on, balance: 10_000_000_000_001n, rate: 1990 }),
      debtSetStatement({ itemId, on, balance: 100n, rate: -1 }),
      debtSetStatement({ itemId, on, balance: 100n, rate: 100_001 }),
      debtSetStatement({ itemId, on: "2026-02-30", balance: 100n, rate: 1990 }),
      debtSetStatement({ itemId, on, balance: 100n, statementId: "not an id" }),
    );

    expect(results).toEqual([
      { refused: "A balance can't be less than nothing." },
      { refused: "A balance can't be that large." },
      { refused: "A rate can't be less than nothing." },
      { refused: "A rate can't be more than 1,000% a year." },
      { refused: "A statement's day must be a day, as in “2026-12-01”." },
      { refused: "A statement's id must be a UUID version 7." },
    ]);
    expect(statementsIn(await rowsCaughtUpBy(device))).toEqual([]);
  });

  it("are refused for anything but a Debt, and for an id a statement had", async () => {
    const { device } = await connect(alex);
    const debt = await newDebt(device);
    const expense = await newDebt(device, BudgetKind.EXPENSE);
    const task = itemCreate({ spaceId: await spaceOf(device, SpaceKind.INBOX) });
    await device.push(task);
    const set = debtSetStatement({ itemId: debt, on: "2026-12-01", balance: 100n, rate: 0 });
    await device.push(set);
    await device.push(debtDeleteStatement(idOf(set)));
    const on = "2026-12-01";

    const results = await pushEach(
      device,
      debtSetStatement({ itemId: expense, on, balance: 100n, rate: 0 }),
      debtSetStatement({ itemId: idOf(task), on, balance: 100n, rate: 0 }),
      debtSetStatement({ itemId: newId(), on, balance: 100n, rate: 0 }),
      debtSetStatement({ itemId: debt, on, balance: 100n, statementId: idOf(set) }),
    );

    expect(results).toEqual([
      { refused: "Only a Debt has a balance and a rate." },
      { refused: "Only a Debt has a balance and a rate." },
      { refused: "There's no such item." },
      { refused: "A statement with this id already exists." },
    ]);
  });

  it("stay with a Debt that turns into another kind, which can't take new ones", async () => {
    const { device } = await connect(alex);
    const itemId = await newDebt(device);
    const set = debtSetStatement({ itemId, on: "2026-12-01", balance: 840000n, rate: 1990 });
    await device.push(set);

    await device.push(itemSetBudgetKind(itemId, BudgetKind.EXPENSE));
    const refused = await device.push(
      debtSetStatement({ itemId, on: "2026-12-02", balance: 1n, rate: 0 }),
    );

    expect(resultOf(refused.results[0])).toEqual({
      refused: "Only a Debt has a balance and a rate.",
    });
    expect(statementsIn(await rowsCaughtUpBy(device)).map(({ id }) => id)).toEqual([idOf(set)]);
  });

  it("are deleted by any member, the last one too, for every member", async () => {
    const { device: alexDevice } = await connect(alex);
    const { device: samDevice } = await connect(sam);
    const itemId = await newDebt(alexDevice);
    const set = debtSetStatement({ itemId, on: "2026-12-01", balance: 840000n, rate: 1990 });
    await alexDevice.push(set);
    await alexDevice.updates();
    await samDevice.updates();

    const deleted = await samDevice.push(debtDeleteStatement(idOf(set)));

    expect(resultOf(deleted.results[0])).toEqual({ committed: true });
    expect(deletedIn(await alexDevice.updates(), RowKind.DEBT_STATEMENT)).toEqual([idOf(set)]);
    const caughtUp = await rowsCaughtUpBy(alexDevice);
    expect(statementsIn(caughtUp)).toEqual([]);
    expect(deletedIn(caughtUp, RowKind.DEBT_STATEMENT)).toEqual([idOf(set)]);
  });

  it("have no effect when deleted again, and refuse a statement there never was", async () => {
    const { device } = await connect(alex);
    const itemId = await newDebt(device);
    const set = debtSetStatement({ itemId, on: "2026-12-01", balance: 840000n, rate: 1990 });
    await device.push(set, debtDeleteStatement(idOf(set)));
    await device.updates();

    const results = await pushEach(
      device,
      debtDeleteStatement(idOf(set)),
      debtDeleteStatement(newId()),
    );

    expect(results).toEqual([{ committed: true }, { refused: "There's no such statement." }]);
    const rows = await device.updates();
    expect(deletedIn(rows, RowKind.DEBT_STATEMENT)).toEqual([idOf(set)]);
  });

  it("go with their Debt when it's deleted, and setting one then has no effect", async () => {
    const { device: alexDevice } = await connect(alex);
    const { device: samDevice } = await connect(sam);
    const itemId = await newDebt(alexDevice);
    const set = debtSetStatement({ itemId, on: "2026-12-01", balance: 840000n, rate: 1990 });
    await alexDevice.push(set);
    await samDevice.updates();

    await alexDevice.push(itemDelete(itemId));
    const late = await alexDevice.push(
      debtSetStatement({ itemId, on: "2026-12-02", balance: 1n, rate: 0 }),
    );

    expect(resultOf(late.results[0])).toEqual({ committed: true });
    expect(deletedIn(await samDevice.updates(), RowKind.DEBT_STATEMENT)).toEqual([idOf(set)]);
    const caughtUp = await rowsCaughtUpBy(samDevice);
    expect(statementsIn(caughtUp)).toEqual([]);
    expect(deletedIn(caughtUp, RowKind.DEBT_STATEMENT)).toEqual([idOf(set)]);
  });
});
