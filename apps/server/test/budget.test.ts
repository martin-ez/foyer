import { reset, runInDurableObject } from "cloudflare:test";
import { newId } from "@foyer/shared";
import { BudgetKind, ItemKind, RepeatFrom } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { type ChangeResult, type Row, RowKind } from "@foyer/shared/gen/foyer/sync/v1/sync_pb";
import { afterEach, describe, expect, it } from "vitest";
import { theHousehold } from "../src/household";
import { householdMigrations, migrate } from "../src/migrations";
import { localBackendUrl, member, requestBackend, signInWithGoogle } from "./backend";
import {
  budgetItemCreate,
  type ChangeInit,
  Device,
  idOf,
  itemCreate,
  itemDelete,
  itemMove,
  itemSetAmount,
  itemSetBudgetKind,
  itemSetDate,
  itemSetDescription,
  itemSetKind,
  itemSetPaidByHand,
  itemSetParent,
  itemSetRepeat,
  itemSetTime,
  listLineChange,
  listLineCreate,
  madeAt,
  openConnection,
  signIn,
  spaceCreate,
  spaceRename,
  spaceSetArchived,
  spaceSetColour,
  spaceSetShowDone,
  taskTick,
  taskUntick,
} from "./sync-device";

const alex = "member@example.com";
const sam = "housemate@example.com";

const devices: Device[] = [];

async function connect(email: string): Promise<Device> {
  const device = await Device.connect((await signIn(email)).token);
  devices.push(device);
  await device.welcome();
  return device;
}

afterEach(async () => {
  for (const device of devices.splice(0)) device.close();
  await reset();
});

async function rowsCaughtUpBy(device: Device): Promise<Row[]> {
  return (await device.catchUp()).flatMap(({ rows }) => rows);
}

function spacesIn(rows: Row[]) {
  return rows.flatMap(({ row }) => (row.case === "space" ? [row.value] : []));
}

function itemsIn(rows: Row[]) {
  return rows.flatMap(({ row }) => (row.case === "item" ? [row.value] : []));
}

function linesIn(rows: Row[]) {
  return rows.flatMap(({ row }) => (row.case === "listLine" ? [row.value] : []));
}

function completionsIn(rows: Row[]) {
  return rows.flatMap(({ row }) =>
    row.case === "completion"
      ? [{ itemId: row.value.itemId, occurrence: row.value.occurrence }]
      : [],
  );
}

function resultOf(result: ChangeResult | undefined) {
  if (result?.result.case === "refused") return { refused: result.result.value.reason };
  return { committed: result?.result.case === "seq" };
}

async function spaceOf(device: Device, kind: SpaceKind): Promise<string> {
  const found = spacesIn(await rowsCaughtUpBy(device)).find((space) => space.kind === kind);
  return found?.id ?? "";
}

async function budgetOf(device: Device) {
  return spacesIn(await rowsCaughtUpBy(device)).find(({ kind }) => kind === SpaceKind.BUDGET);
}

async function itemOn(device: Device, itemId: string) {
  return itemsIn(await rowsCaughtUpBy(device)).find(({ id }) => id === itemId);
}

async function pushEach(device: Device, ...changes: ChangeInit[]) {
  const results = [];
  for (const change of changes) results.push(resultOf((await device.push(change)).results[0]));
  return results;
}

async function newBudgetItem(
  device: Device,
  item: Omit<Parameters<typeof budgetItemCreate>[0], "spaceId"> = {},
): Promise<string> {
  const create = budgetItemCreate({ spaceId: await spaceOf(device, SpaceKind.BUDGET), ...item });
  const committed = await device.push(create);
  expect(resultOf(committed.results[0])).toEqual({ committed: true });
  await device.updates();
  return idOf(create);
}

describe("the Budget space", () => {
  it("is one space for the household, which every member sees, named Budget and ochre", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);

    const alexSees = spacesIn(await rowsCaughtUpBy(alexDevice));
    const samSees = spacesIn(await rowsCaughtUpBy(samDevice));

    const budgets = [...alexSees, ...samSees].filter(({ kind }) => kind === SpaceKind.BUDGET);
    expect(budgets).toHaveLength(2);
    expect(budgets[0]).toMatchObject({ name: "Budget", colour: "ochre", ownerId: "" });
    expect(budgets[1]?.id).toBe(budgets[0]?.id);
  });

  it("is made for a household whose storage came before it", async () => {
    const alexId = newId();
    await runInDurableObject(theHousehold(), async (_, { storage }) => {
      await storage.deleteAll();
      const budget = householdMigrations.findIndex((migration) =>
        String(migration).includes("ADD COLUMN currency"),
      );
      migrate(storage, householdMigrations.slice(0, budget));
      storage.sql.exec(
        "INSERT INTO members (id, email, google_subject, name, joined_at) VALUES (?, ?, 'dev', 'Alex', ?)",
        alexId,
        alex,
        Date.now(),
      );
      migrate(storage, householdMigrations);
    });
    const device = await Device.connect(await theHousehold().startSession(alexId));
    devices.push(device);
    await device.welcome();

    const spaces = spacesIn(await rowsCaughtUpBy(device));

    expect(spaces.filter(({ kind }) => kind === SpaceKind.BUDGET)).toEqual([
      expect.objectContaining({ name: "Budget", colour: "ochre", archived: false }),
    ]);
  });

  it("can't be renamed, archived or have its done bills hidden", async () => {
    const device = await connect(alex);
    const budget = await spaceOf(device, SpaceKind.BUDGET);

    const results = await pushEach(
      device,
      spaceRename(budget, "Money"),
      spaceSetArchived(budget, true),
      spaceSetShowDone(budget, false),
    );

    expect(results).toEqual([
      { refused: "The Budget space's name can't be changed." },
      { refused: "The Budget space can't be archived." },
      { refused: "The Budget has no done bills to hide." },
    ]);
    expect(await budgetOf(device)).toMatchObject({
      name: "Budget",
      archived: false,
      showDone: true,
    });
  });

  it("lets any member change its colour, for everyone", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const budget = await spaceOf(alexDevice, SpaceKind.BUDGET);

    await alexDevice.push(spaceSetColour(budget, "teal"));

    expect(await budgetOf(samDevice)).toMatchObject({ colour: "teal" });
  });

  it("counts as a name other spaces can't take", async () => {
    const device = await connect(alex);
    const create = spaceCreate({ name: "budget" });

    await device.push(create);

    const spaces = spacesIn(await rowsCaughtUpBy(device));
    expect(spaces.find(({ id }) => id === idOf(create))?.name).toBe("budget 2");
  });
});

describe("the household's currency", () => {
  it("comes from the first member who signs in, and reaches devices with the Budget space", async () => {
    const languages = "fr-CA,fr;q=0.9,en;q=0.8";
    await requestBackend(`${localBackendUrl}/auth/dev?email=${alex}`, {
      headers: { "Accept-Language": languages },
    });
    await requestBackend(`${localBackendUrl}/auth/dev?email=${sam}`, {
      headers: { "Accept-Language": "en-GB" },
    });
    const device = await connect(sam);

    expect((await budgetOf(device))?.currency).toBe("CAD");
  });

  it("comes from a device that connects, for members who signed in before", async () => {
    const watching = await connect(alex);
    const { token } = await signIn(sam);

    const device = Device.from(
      await openConnection({ Authorization: `Bearer ${token}`, "Accept-Language": "it-IT" }),
    );
    devices.push(device);
    await device.welcome();

    expect((await budgetOf(device))?.currency).toBe("EUR");
    expect(spacesIn(await watching.updates())).toEqual([
      expect.objectContaining({ kind: SpaceKind.BUDGET, currency: "EUR" }),
    ]);
  });

  it("comes from signing in with Google too", async () => {
    await signInWithGoogle(member, { acceptLanguage: "es-MX" });
    const device = await connect(member.email);

    expect((await budgetOf(device))?.currency).toBe("MXN");
  });

  it("waits for a sign-in whose languages name a region, and sends the space again then", async () => {
    const device = await connect(alex);
    expect((await budgetOf(device))?.currency).toBe("");

    await theHousehold().joinWithoutGoogle(sam, "de-CH");

    expect(spacesIn(await device.updates())).toEqual([
      expect.objectContaining({ kind: SpaceKind.BUDGET, currency: "CHF" }),
    ]);
  });

  it.each([
    ["the region of the language most wanted", "en-US;q=0.5, de-CH", "CHF"],
    ["the region a language is most used in", "ja", "JPY"],
    ["the next language, past one with no known region", "xx-QQ, pt-BR", "BRL"],
    ["no region, for no languages", "", ""],
    ["no region, for any language", "*", ""],
  ])("is taken from %s", async (_, languages, currency) => {
    await requestBackend(`${localBackendUrl}/auth/dev?email=${alex}`, {
      headers: { "Accept-Language": languages },
    });
    const device = await connect(alex);

    expect((await budgetOf(device))?.currency).toBe(currency);
  });
});

describe("budget items", () => {
  it("are made in the Budget space and sent to every member", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const budget = await spaceOf(alexDevice, SpaceKind.BUDGET);
    await samDevice.updates();
    const create = budgetItemCreate({
      spaceId: budget,
      title: "Rent",
      budgetKind: BudgetKind.EXPENSE,
      amount: 95000n,
      repeat: "FREQ=MONTHLY",
      date: "2026-12-01",
      paidByHand: true,
    });

    const committed = await alexDevice.push(create);

    expect(resultOf(committed.results[0])).toEqual({ committed: true });
    expect(itemsIn(await samDevice.updates())).toEqual([
      expect.objectContaining({
        id: idOf(create),
        spaceId: budget,
        kind: ItemKind.BUDGET,
        title: "Rent",
        budgetKind: BudgetKind.EXPENSE,
        amount: 95000n,
        paidByHand: true,
        repeat: "FREQ=MONTHLY",
        repeatFrom: RepeatFrom.SCHEDULE,
        date: "2026-12-01",
      }),
    ]);
  });

  it("keep a twice-a-month rule as Foyer writes it", async () => {
    const device = await connect(alex);

    const itemId = await newBudgetItem(device, {
      budgetKind: BudgetKind.INCOME,
      repeat: "FREQ=MONTHLY;BYMONTHDAY=-1,15",
      date: "2026-12-15",
    });

    expect((await itemOn(device, itemId))?.repeat).toBe("FREQ=MONTHLY;BYMONTHDAY=15,-1");
  });

  it("make a Budget a monthly limit with no due date", async () => {
    const device = await connect(alex);

    const itemId = await newBudgetItem(device, {
      title: "Groceries",
      budgetKind: BudgetKind.BUDGET,
      repeat: "FREQ=MONTHLY",
      date: "",
    });

    expect(await itemOn(device, itemId)).toMatchObject({
      budgetKind: BudgetKind.BUDGET,
      date: "",
      repeat: "FREQ=MONTHLY",
      paidByHand: false,
    });
  });

  it.each([
    [
      "an item of no budget kind",
      { budgetKind: BudgetKind.UNSPECIFIED },
      "A budget item must be Income, an Expense, a Debt, a Subscription or a Budget.",
    ],
    ["no amount", { amount: 0n }, "An amount must be more than nothing."],
    ["a negative amount", { amount: -100n }, "An amount must be more than nothing."],
    ["an amount too large", { amount: 10_000_000_000_001n }, "An amount can't be that large."],
    ["no rule", { repeat: "" }, "Foyer can't count a budget item by this rule."],
    [
      "a daily rule",
      { repeat: "FREQ=DAILY" },
      "Nothing in the budget comes more often than once a week.",
    ],
    [
      "a rule rarer than yearly",
      { repeat: "FREQ=YEARLY;INTERVAL=2" },
      "Nothing in the budget comes less often than once a year.",
    ],
    [
      "every 13 months",
      { repeat: "FREQ=MONTHLY;INTERVAL=13" },
      "Nothing in the budget comes less often than once a year.",
    ],
    [
      "a weekly rule on chosen days",
      { repeat: "FREQ=WEEKLY;BYDAY=MO,TH" },
      "A weekly budget item comes on its due date's weekday.",
    ],
    [
      "twice a month every other month",
      { repeat: "FREQ=MONTHLY;INTERVAL=2;BYMONTHDAY=1,15" },
      "A budget item that comes twice a month comes every month.",
    ],
    [
      "a Budget that isn't monthly",
      { budgetKind: BudgetKind.BUDGET, date: "", repeat: "FREQ=WEEKLY" },
      "A Budget always comes monthly.",
    ],
    ["a Budget with a due date", { budgetKind: BudgetKind.BUDGET }, "A Budget has no due date."],
    ["an Expense with no due date", { date: "" }, "A budget item always has a date it's next due."],
    [
      "a due date that isn't a day",
      { date: "1/12/2026" },
      "A budget item's due date must be a day, as in “2026-11-17”.",
    ],
    [
      "Income paid by hand",
      { budgetKind: BudgetKind.INCOME, paidByHand: true },
      "Income and Budgets are never paid by hand.",
    ],
    [
      "a description",
      { description: "Fixed rate" },
      "A budget item has no description: its words are lines of its document.",
    ],
  ])("refuse %s", async (_, item, reason) => {
    const device = await connect(alex);
    const spaceId = await spaceOf(device, SpaceKind.BUDGET);

    const committed = await device.push(budgetItemCreate({ spaceId, ...item }));

    expect(resultOf(committed.results[0])).toEqual({ refused: reason });
    expect(itemsIn(await device.updates())).toEqual([]);
  });

  it("live only in the Budget space, which holds nothing else", async () => {
    const device = await connect(alex);
    const inbox = await spaceOf(device, SpaceKind.INBOX);
    const budget = await spaceOf(device, SpaceKind.BUDGET);

    const results = await pushEach(
      device,
      budgetItemCreate({ spaceId: inbox }),
      itemCreate({ spaceId: budget }),
      itemCreate({ spaceId: budget, kind: ItemKind.NOTE }),
      itemCreate({ spaceId: inbox, amount: 100n }),
    );

    expect(results).toEqual([
      { refused: "A budget item lives in the Budget space." },
      { refused: "The Budget space holds only budget items." },
      { refused: "The Budget space holds only budget items." },
      { refused: "Only a budget item has an amount, how often it comes, and how it's paid." },
    ]);
  });

  it("never move into or out of the Budget space, nor turn into or from another kind", async () => {
    const device = await connect(alex);
    const inbox = await spaceOf(device, SpaceKind.INBOX);
    const personal = await spaceOf(device, SpaceKind.PERSONAL);
    const budget = await spaceOf(device, SpaceKind.BUDGET);
    const billId = await newBudgetItem(device);
    const task = itemCreate({ spaceId: inbox });
    await device.push(task);

    const results = await pushEach(
      device,
      itemMove(billId, personal),
      itemMove(idOf(task), budget),
      itemSetKind(billId, ItemKind.NOTE),
      itemSetKind(idOf(task), ItemKind.BUDGET),
    );

    expect(results).toEqual([
      { refused: "Nothing moves into or out of the Budget space." },
      { refused: "Nothing moves into or out of the Budget space." },
      { refused: "Only a task can be turned into another kind." },
      { refused: "A task can only be turned into a note or an event." },
    ]);
    expect(await itemOn(device, billId)).toMatchObject({ spaceId: budget, kind: ItemKind.BUDGET });
  });

  it("stay at the top of the Budget space's list, with only lines under them", async () => {
    const device = await connect(alex);
    const rent = await newBudgetItem(device, { title: "Rent" });
    const water = await newBudgetItem(device, { title: "Water" });

    const results = await pushEach(device, itemSetParent(water, rent));

    expect(results).toEqual([
      { refused: "A budget item stays at the top of the Budget space's list." },
    ]);
  });

  it("refuse a time of day, a description, and a Budget's due date", async () => {
    const device = await connect(alex);
    const bill = await newBudgetItem(device);
    const limit = await newBudgetItem(device, {
      budgetKind: BudgetKind.BUDGET,
      date: "",
      repeat: "FREQ=MONTHLY",
    });

    const results = await pushEach(
      device,
      itemSetTime(bill, "09:00"),
      itemSetDescription(bill, "Fixed rate"),
      itemSetDate(limit, "2026-12-01"),
      itemSetDate(bill, ""),
    );

    expect(results).toEqual([
      { refused: "Only tasks have a time of day." },
      { refused: "A budget item has no description: its words are lines of its document." },
      { refused: "A Budget has no due date." },
      { refused: "A budget item always has a date it's next due." },
    ]);
  });
});

describe("changing a budget item", () => {
  it("changes its amount on every device, keeping the one changed last", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const spaceId = await spaceOf(alexDevice, SpaceKind.BUDGET);
    const create = budgetItemCreate({ spaceId }, { at: madeAt(Date.now() - 30_000) });
    await alexDevice.push(create);
    await samDevice.updates();
    const itemId = idOf(create);

    await alexDevice.push(itemSetAmount(itemId, 5200n, { at: madeAt(Date.now() - 10_000) }));
    const late = await samDevice.push(
      itemSetAmount(itemId, 4800n, { at: madeAt(Date.now() - 20_000) }),
    );

    expect(resultOf(late.results[0])).toEqual({ committed: true });
    expect((await itemOn(samDevice, itemId))?.amount).toBe(5200n);
  });

  it("refuses an amount of nothing, or one for an item that isn't a budget item", async () => {
    const device = await connect(alex);
    const itemId = await newBudgetItem(device);
    const task = itemCreate({ spaceId: await spaceOf(device, SpaceKind.INBOX) });
    await device.push(task);

    const results = await pushEach(
      device,
      itemSetAmount(itemId, 0n),
      itemSetAmount(idOf(task), 100n),
      itemSetPaidByHand(idOf(task), true),
      itemSetBudgetKind(idOf(task), BudgetKind.DEBT),
    );

    expect(results).toEqual([
      { refused: "An amount must be more than nothing." },
      { refused: "Only a budget item has an amount, a kind of budget item, and how it's paid." },
      { refused: "Only a budget item has an amount, a kind of budget item, and how it's paid." },
      { refused: "Only a budget item has an amount, a kind of budget item, and how it's paid." },
    ]);
  });

  it("makes an Expense, a Debt or a Subscription paid by hand, but never Income", async () => {
    const device = await connect(alex);
    const bill = await newBudgetItem(device, { budgetKind: BudgetKind.SUBSCRIPTION });
    const salary = await newBudgetItem(device, { budgetKind: BudgetKind.INCOME });

    const results = await pushEach(
      device,
      itemSetPaidByHand(bill, true),
      itemSetPaidByHand(salary, true),
    );

    expect(results).toEqual([
      { committed: true },
      { refused: "Income and Budgets are never paid by hand." },
    ]);
    expect((await itemOn(device, bill))?.paidByHand).toBe(true);
  });

  it("makes a bill paid by hand automatic when it becomes Income", async () => {
    const device = await connect(alex);
    const itemId = await newBudgetItem(device, { paidByHand: true });

    const committed = await device.push(itemSetBudgetKind(itemId, BudgetKind.INCOME));
    expect(resultOf(committed.results[0])).toEqual({ committed: true });

    expect(await itemOn(device, itemId)).toMatchObject({
      budgetKind: BudgetKind.INCOME,
      paidByHand: false,
      date: "2026-12-01",
    });
  });

  it("clears the date and makes it monthly when it becomes a Budget", async () => {
    const device = await connect(alex);
    const itemId = await newBudgetItem(device, { repeat: "FREQ=WEEKLY", paidByHand: true });

    await device.push(itemSetBudgetKind(itemId, BudgetKind.BUDGET));

    expect(await itemOn(device, itemId)).toMatchObject({
      budgetKind: BudgetKind.BUDGET,
      paidByHand: false,
      date: "",
      repeat: "FREQ=MONTHLY",
    });
  });

  it("takes a due date when a Budget becomes another kind, and refuses one without", async () => {
    const device = await connect(alex);
    const itemId = await newBudgetItem(device, {
      budgetKind: BudgetKind.BUDGET,
      date: "",
      repeat: "FREQ=MONTHLY",
    });

    const results = await pushEach(
      device,
      itemSetBudgetKind(itemId, BudgetKind.DEBT),
      itemSetBudgetKind(itemId, BudgetKind.DEBT, "2027-01-05"),
    );

    expect(results).toEqual([
      { refused: "A budget item always has a date it's next due." },
      { committed: true },
    ]);
    expect(await itemOn(device, itemId)).toMatchObject({
      budgetKind: BudgetKind.DEBT,
      date: "2027-01-05",
    });
  });

  it("refuses a kind it can't take, and a due date it can't take with it", async () => {
    const device = await connect(alex);
    const bill = await newBudgetItem(device);
    const limit = await newBudgetItem(device, {
      budgetKind: BudgetKind.BUDGET,
      date: "",
      repeat: "FREQ=MONTHLY",
    });

    const results = await pushEach(
      device,
      itemSetBudgetKind(bill, BudgetKind.UNSPECIFIED),
      itemSetBudgetKind(bill, BudgetKind.DEBT, "2027-01-05"),
      itemSetBudgetKind(bill, BudgetKind.BUDGET, "2027-01-05"),
      itemSetBudgetKind(limit, BudgetKind.DEBT, "5 January"),
    );

    expect(results).toEqual([
      { refused: "A budget item must be Income, an Expense, a Debt, a Subscription or a Budget." },
      { refused: "Only a Budget becoming another kind takes a due date." },
      { refused: "A Budget has no due date." },
      { refused: "A budget item's due date must be a day, as in “2026-11-17”." },
    ]);
    expect(await itemOn(device, bill)).toMatchObject({
      budgetKind: BudgetKind.EXPENSE,
      date: "2026-12-01",
    });
  });

  it("keeps the kind changed last, and what it keeps with it", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const spaceId = await spaceOf(alexDevice, SpaceKind.BUDGET);
    const create = budgetItemCreate(
      { spaceId, paidByHand: true },
      { at: madeAt(Date.now() - 30_000) },
    );
    await alexDevice.push(create);
    const itemId = idOf(create);

    await alexDevice.push(
      itemSetBudgetKind(itemId, BudgetKind.DEBT, "", { at: madeAt(Date.now() - 10_000) }),
    );
    const late = await samDevice.push(
      itemSetBudgetKind(itemId, BudgetKind.INCOME, "", { at: madeAt(Date.now() - 20_000) }),
    );

    expect(resultOf(late.results[0])).toEqual({ committed: true });
    expect(await itemOn(samDevice, itemId)).toMatchObject({
      budgetKind: BudgetKind.DEBT,
      paidByHand: true,
    });
  });

  it("has no effect once the item is deleted", async () => {
    const device = await connect(alex);
    const itemId = await newBudgetItem(device);
    await device.push(itemDelete(itemId));
    await device.updates();

    const results = await pushEach(
      device,
      itemSetAmount(itemId, 100n),
      itemSetBudgetKind(itemId, BudgetKind.DEBT),
      itemSetPaidByHand(itemId, true),
    );

    expect(results).toEqual([{ committed: true }, { committed: true }, { committed: true }]);
    const rows = await device.updates();
    expect(itemsIn(rows)).toEqual([]);
    expect(rows.every(({ row }) => row.case === "deleted" && row.value.kind === RowKind.ITEM)).toBe(
      true,
    );
  });

  it("changes how often it comes, within what a budget item can come by", async () => {
    const device = await connect(alex);
    const itemId = await newBudgetItem(device);
    const limit = await newBudgetItem(device, {
      budgetKind: BudgetKind.BUDGET,
      date: "",
      repeat: "FREQ=MONTHLY",
    });

    const results = await pushEach(
      device,
      itemSetRepeat(itemId, "FREQ=WEEKLY;INTERVAL=2"),
      itemSetRepeat(itemId, ""),
      itemSetRepeat(itemId, "FREQ=DAILY"),
      itemSetRepeat(itemId, "FREQ=MONTHLY", RepeatFrom.COMPLETION),
      itemSetRepeat(limit, "FREQ=WEEKLY"),
    );

    expect(results).toEqual([
      { committed: true },
      { refused: "A budget item always says how often it comes." },
      { refused: "Nothing in the budget comes more often than once a week." },
      { refused: "A budget item's dates always follow its rule." },
      { refused: "A Budget always comes monthly." },
    ]);
    expect((await itemOn(device, itemId))?.repeat).toBe("FREQ=WEEKLY;INTERVAL=2");
  });
});

describe("ticking a bill paid by hand", () => {
  it("records the occurrence paid and moves the bill to when it's next due, on every device", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const itemId = await newBudgetItem(alexDevice, { paidByHand: true });
    await samDevice.updates();

    const tick = taskTick({ itemId, occurrence: "2026-12-01", nextDate: "2027-01-01" });
    const committed = await samDevice.push(tick);

    expect(resultOf(committed.results[0])).toEqual({ committed: true });
    for (const device of [alexDevice, samDevice]) {
      const rows = await device.updates();
      expect(completionsIn(rows)).toEqual([{ itemId, occurrence: "2026-12-01" }]);
      expect(itemsIn(rows)).toEqual([expect.objectContaining({ date: "2027-01-01" })]);
    }
  });

  it("puts the bill back on the occurrence when it's unticked", async () => {
    const device = await connect(alex);
    const itemId = await newBudgetItem(device, { paidByHand: true });
    await device.push(taskTick({ itemId, occurrence: "2026-12-01", nextDate: "2027-01-01" }));

    const committed = await device.push(taskUntick({ itemId, occurrence: "2026-12-01" }));

    expect(resultOf(committed.results[0])).toEqual({ committed: true });
    expect((await itemOn(device, itemId))?.date).toBe("2026-12-01");
  });

  it("refuses ticking a bill paid automatically, or a Budget", async () => {
    const device = await connect(alex);
    const bill = await newBudgetItem(device);
    const limit = await newBudgetItem(device, {
      budgetKind: BudgetKind.BUDGET,
      date: "",
      repeat: "FREQ=MONTHLY",
    });

    const results = await pushEach(
      device,
      taskTick({ itemId: bill, occurrence: "2026-12-01", nextDate: "2027-01-01" }),
      taskTick({ itemId: limit, occurrence: "2026-12-01", nextDate: "2027-01-01" }),
    );

    expect(results).toEqual([
      { refused: "Only a bill paid by hand is ticked when it's paid." },
      { refused: "Only a bill paid by hand is ticked when it's paid." },
    ]);
  });
});

describe("the Budget space's lines", () => {
  it("head a kind's section at the top of the list, and are a budget item's document under it", async () => {
    const alexDevice = await connect(alex);
    const samDevice = await connect(sam);
    const spaceId = await spaceOf(alexDevice, SpaceKind.BUDGET);
    const itemId = await newBudgetItem(alexDevice);
    await samDevice.updates();
    const heading = listLineCreate({
      spaceId,
      markdown: "Streaming",
      budgetKind: BudgetKind.SUBSCRIPTION,
    });
    const description = listLineCreate({ spaceId, parentId: itemId, markdown: "Fixed rate" });

    const results = await pushEach(alexDevice, heading, description);

    expect(results).toEqual([{ committed: true }, { committed: true }]);
    expect(linesIn(await samDevice.updates())).toEqual([
      expect.objectContaining({ id: idOf(heading), budgetKind: BudgetKind.SUBSCRIPTION }),
      expect.objectContaining({
        id: idOf(description),
        parentId: itemId,
        budgetKind: BudgetKind.UNSPECIFIED,
      }),
    ]);
  });

  it("refuse a line at the top with no kind, and a kind on any other line", async () => {
    const device = await connect(alex);
    const budget = await spaceOf(device, SpaceKind.BUDGET);
    const inbox = await spaceOf(device, SpaceKind.INBOX);
    const itemId = await newBudgetItem(device);

    const results = await pushEach(
      device,
      listLineCreate({ spaceId: budget }),
      listLineCreate({ spaceId: budget, parentId: itemId, budgetKind: BudgetKind.EXPENSE }),
      listLineCreate({ spaceId: inbox, budgetKind: BudgetKind.EXPENSE }),
    );

    expect(results).toEqual([
      { refused: "A line at the top of the Budget space's list is in a kind's section." },
      { refused: "Only a line at the top of the Budget space's list is in a kind's section." },
      { refused: "Only a line at the top of the Budget space's list is in a kind's section." },
    ]);
  });

  it("keep their place, and never turn into tasks", async () => {
    const device = await connect(alex);
    const spaceId = await spaceOf(device, SpaceKind.BUDGET);
    const itemId = await newBudgetItem(device);
    const heading = listLineCreate({ spaceId, budgetKind: BudgetKind.EXPENSE });
    await device.push(heading);
    const lineId = idOf(heading);

    const results = await pushEach(
      device,
      listLineChange({ case: "listLineMove", value: { lineId, parentId: itemId, position: "W" } }),
      listLineChange({ case: "listLineMove", value: { lineId, parentId: "", position: "W" } }),
      listLineChange({ case: "listLineToTask", value: { lineId, title: "Pay" } }),
    );

    expect(results).toEqual([
      { refused: "In the Budget space, a line stays in its kind's section or its document." },
      { committed: true },
      { refused: "The Budget space holds no tasks." },
    ]);
  });
});
