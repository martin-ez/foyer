import { create, type MessageInitShape } from "@bufbuild/protobuf";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import {
  billsInOrder,
  budgetKindName,
  budgetStrip,
  nextDue,
  partsOf,
  placeInBudget,
  readBudget,
  showsOnDays,
  workOutDebt,
} from "@foyer/shared/documents";
import {
  BudgetKind,
  type DebtStatement,
  DebtStatementSchema,
} from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import { type Item, ItemSchema, RepeatFrom } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { type Line, LineKind, LineSchema } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { describe, expect, it } from "vitest";
import { type BudgetKindName, budgetSums } from "../../src/budget";
import { paidOffBefore, workOutDebt as workOutToday } from "../../src/debt";

const { INCOME, EXPENSE, DEBT, SUBSCRIPTION, BUDGET } = BudgetKind;
const today = "2026-12-22";

type Values = Omit<MessageInitShape<typeof ItemSchema>, "$typeName" | "budget">;

const item = (id: string, kind: BudgetKind, amount: number, values: Values = {}): Item =>
  create(ItemSchema, {
    id,
    title: id,
    parentId: "budget",
    position: id,
    repeat: "FREQ=MONTHLY",
    repeatFrom: RepeatFrom.SCHEDULE,
    ...(kind === BUDGET ? {} : { when: { starts: "2027-01-01" } }),
    ...values,
    budget: { kind, amount: BigInt(amount) },
  });

const heading = (id: string, budgetKind: BudgetKind, kind = LineKind.HEADING): Line =>
  create(LineSchema, { id, text: id, parentId: "budget", position: id, kind, budgetKind });

const statement = (itemId: string, on: string, balance: number, rate?: number): DebtStatement =>
  create(DebtStatementSchema, {
    ...{ id: `${itemId} ${on}`, itemId, on, balance: BigInt(balance), setAt: timestampFromMs(0) },
    ...(rate === undefined ? {} : { rate }),
  });

const board = [
  item("a Salary", INCOME, 3_400_00),
  item("b Ana’s salary", INCOME, 3_150_00),
  item("a Phone", EXPENSE, 85_00),
  item("c Rent", EXPENSE, 2_100_00, { task: true }),
  item("d Electricity", EXPENSE, 120_00),
  item("e Water", EXPENSE, 30_00),
  item("g Childcare", EXPENSE, 900_00),
  item("i Car insurance", EXPENSE, 90_00),
  item("a Credit card", DEBT, 250_00, { when: { starts: "2026-12-29" } }),
  item("b Car loan", DEBT, 380_00, { task: true }),
  item("a Streaming", SUBSCRIPTION, 22_99),
  item("b Music", SUBSCRIPTION, 11_99),
  item("c Cloud storage", SUBSCRIPTION, 2_99),
  item("d Gym", SUBSCRIPTION, 36_99),
  item("a Groceries", BUDGET, 1_730_00),
];
const headings = [
  heading("b Housing", EXPENSE),
  heading("f Kids", EXPENSE),
  heading("h Car", EXPENSE),
];
const read = (items: Item[], lines: Line[] = [], statements: DebtStatement[] = []) =>
  readBudget("budget", { items, lines, statements }, today);
const sectionOf = (reading: ReturnType<typeof read>, kind: BudgetKind) => {
  const section = reading.sections.find((each) => each.kind === kind);
  if (!section) throw new Error("There's no such section.");
  return section;
};

describe("the Budget", () => {
  it("has every kind in its order, with its sum and what goes out", () => {
    const reading = read(board, headings);
    expect(reading.sections.map(({ kind, sum }) => [kind, sum])).toEqual([
      [INCOME, 6_550_00],
      [EXPENSE, 3_325_00],
      [DEBT, 630_00],
      [SUBSCRIPTION, 74_96],
      [BUDGET, 1_730_00],
    ]);
    expect(reading.income - reading.out).toBe(790_04);
    expect(sectionOf(reading, EXPENSE).rows.map(({ id }) => id.slice(2))).toEqual([
      ...["Phone", "Housing", "Rent", "Electricity", "Water"],
      ...["Kids", "Childcare", "Car", "Car insurance"],
    ]);
  });

  it("has nothing in each kind before anything is in it", () => {
    const reading = read([]);
    expect(reading.sections.map(({ rows, sum }) => [rows.length, sum])).toEqual(
      Array.from({ length: 5 }, () => [0, 0]),
    );
    expect(budgetStrip(reading)).toEqual({ parts: [], incomeEnds: null });
  });

  it("leaves out what isn't at its top", () => {
    const elsewhere = item("Tidy up", EXPENSE, 5_00, { parentId: "home" });
    const note = create(LineSchema, { id: "note", parentId: "a Phone", kind: LineKind.TEXT });
    const reading = read([elsewhere], [note]);
    expect(reading.sections.every(({ rows }) => rows.length === 0)).toBe(true);
    expect(reading.out).toBe(0);
  });

  it("comes to the same as today's Budget, to the cent", () => {
    const rules = [
      ...["FREQ=WEEKLY", "FREQ=WEEKLY;INTERVAL=2", "FREQ=WEEKLY;INTERVAL=7"],
      ...["FREQ=MONTHLY", "FREQ=MONTHLY;BYMONTHDAY=1,15", "FREQ=MONTHLY;INTERVAL=3"],
      ...["FREQ=MONTHLY;BYDAY=-1FR", "FREQ=YEARLY", "FREQ=YEARLY;BYMONTH=3;BYMONTHDAY=1"],
    ];
    const amounts = [0, 1, 6, 99, 14_50, 36_99, 1_234_567, 10_000_000_000_000];
    const kinds = [INCOME, EXPENSE, DEBT, SUBSCRIPTION];
    const items = kinds.flatMap((kind) =>
      rules.flatMap((repeat) =>
        amounts.map((amount) => item(`${kind} ${repeat} ${amount}`, kind, amount, { repeat })),
      ),
    );
    items.push(...amounts.map((amount) => item(`Budget ${amount}`, BUDGET, amount)));
    const loans = items.filter(({ budget }) => budget?.kind === DEBT);
    const statements = loans.flatMap(({ id }, index) => {
      return index % 3 === 0 ? [] : [statement(id, "2026-10-05", index * 1_000, index * 10)];
    });

    const reading = read(items, [], statements);
    const ofToday = budgetSums(
      items.map(({ id, budget, repeat, when }) => {
        const debt = { amount: budget?.amount ?? 0n, repeat, date: when?.starts ?? "" };
        const own = statements.filter(({ itemId }) => itemId === id);
        const as = own.map(({ on, balance, rate }) => ({ id, on, balance, rate, setAt: 0 }));
        return {
          budgetKind: budgetKindName(budget?.kind ?? INCOME) as BudgetKindName,
          ...{ amount: debt.amount, repeat, paidOff: paidOffBefore(debt, as, today) },
        };
      }),
    );
    for (const { kind, sum } of reading.sections) {
      expect(sum).toBe(ofToday[budgetKindName(kind) as BudgetKindName]);
    }
    expect([reading.income, reading.out]).toEqual([ofToday.income, ofToday.out]);
    expect(reading.paidOff.size).toBeGreaterThan(0);
  });

  it("counts a rule with a shorter month's last day as any other month's", () => {
    const repeat = "FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1";
    const quarterly = "FREQ=MONTHLY;INTERVAL=3;BYMONTHDAY=28,29,30;BYSETPOS=-1";
    const reading = read([
      item("a", EXPENSE, 90_00, { repeat }),
      item("b", EXPENSE, 90_00, { repeat: quarterly }),
    ]);
    expect(reading.out).toBe(120_00);
  });
});

describe("the strip", () => {
  it("cuts what comes in by where it goes, and leaves the rest bare", () => {
    const { parts, incomeEnds } = budgetStrip(read(board));
    expect(parts.map(({ kind }) => kind)).toEqual([EXPENSE, DEBT, SUBSCRIPTION, BUDGET]);
    expect(parts.reduce((sum, { share }) => sum + share, 0)).toBeCloseTo(575_996 / 655_000);
    expect(incomeEnds).toBe(null);
  });

  it("is full when more goes out, and says where what comes in ends", () => {
    const { parts, incomeEnds } = budgetStrip(
      read([item("a", INCOME, 600_00), item("b", EXPENSE, 800_00)]),
    );
    expect(parts).toEqual([{ kind: EXPENSE, share: 1 }]);
    expect(incomeEnds).toBe(0.75);
  });
});

describe("the parts of a kind", () => {
  const { sections, monthly } = read(board, headings);
  const expenses = sections.find(({ kind }) => kind === EXPENSE)?.rows ?? [];

  it("are its headings with what's under them, and the lines outside, each where the last ended", () => {
    const parts = partsOf(expenses, monthly);
    expect(parts.map(({ row, sum }) => [row.id.slice(2), sum])).toEqual([
      ["Phone", 85_00],
      ["Housing", 2_250_00],
      ["Kids", 900_00],
      ["Car", 90_00],
    ]);
    let end = 0;
    for (const { start, share } of parts) {
      expect(start).toBeCloseTo(end);
      end = start + share;
    }
    expect(end).toBeCloseTo(1);
  });

  it("are a heading's own lines and smaller headings, inside it", () => {
    const lines = [heading("a Home", EXPENSE), heading("c Power", EXPENSE, LineKind.SMALL_HEADING)];
    const reading = read([item("b Rent", EXPENSE, 30_00), item("d Gas", EXPENSE, 10_00)], lines);
    const [home] = partsOf(sectionOf(reading, EXPENSE).rows, reading.monthly);
    expect(home?.sum).toBe(40_00);
    const inside = partsOf(home?.inside ?? [], reading.monthly);
    expect(inside.map(({ row, share }) => [row.id, share])).toEqual([
      ["b Rent", 0.75],
      ["c Power", 0.25],
    ]);
  });

  it("have no share when nothing has an amount", () => {
    const reading = read([item("a", EXPENSE, 0)]);
    const parts = partsOf(sectionOf(reading, EXPENSE).rows, reading.monthly);
    expect(parts).toMatchObject([{ sum: 0, share: 0, start: 0 }]);
  });
});

describe("where something is in the Budget", () => {
  const lines = [...headings, heading("c Bills", EXPENSE, LineKind.SMALL_HEADING)];
  const reading = read(board, lines);

  it("is its kind, and the headings it's under", () => {
    expect(placeInBudget(reading, "a Phone")).toMatchObject({
      section: { kind: EXPENSE },
      headings: [],
    });
    const above = placeInBudget(reading, "e Water")?.headings.map(({ id }) => id);
    expect(above).toEqual(["b Housing", "c Bills"]);
  });

  it("has the rows under a heading, up to the next as large", () => {
    const rowsOf = (id: string) => placeInBudget(reading, id)?.rows.map((row) => row.id);
    expect(rowsOf("b Housing")).toEqual(["c Bills", "c Rent", "d Electricity", "e Water"]);
    expect(rowsOf("h Car")).toEqual(["i Car insurance"]);
    expect(rowsOf("a Phone")).toEqual([]);
  });

  it("is nowhere for something else", () => {
    expect(placeInBudget(reading, "home")).toBe(null);
  });
});

describe("a due date", () => {
  const phone = {
    when: { starts: "2026-10-31" },
    repeat: "FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1",
  };

  it("is a bill's own until it's ticked, and otherwise the first that hasn't passed", () => {
    const bill = item("a", EXPENSE, 1, { ...phone, task: true });
    expect(nextDue(bill, "2027-02-10")).toBe("2026-10-31");
    expect(nextDue(item("a", EXPENSE, 1, phone), "2027-02-10")).toBe("2027-02-28");
    expect(nextDue(item("a", BUDGET, 1), today)).toBe("");
  });
});

describe("bills", () => {
  it("are what's paid by hand, by kind and then in their order", () => {
    expect(billsInOrder([...board].reverse()).map(({ id }) => id)).toEqual([
      "c Rent",
      "b Car loan",
    ]);
  });

  it("are all of the Budget that shows on Today and the calendar", () => {
    const [salary] = board;
    expect(board.filter(showsOnDays).map(({ id }) => id)).toEqual(["c Rent", "b Car loan"]);
    expect(salary && showsOnDays({ ...salary, budget: undefined })).toBe(true);
  });
});

describe("a Debt", () => {
  const card = item("card", DEBT, 250_00, { when: { starts: "2026-12-29" } });

  it("is worked out from its latest statement, as today's Budget does", () => {
    const statements = [statement("card", "2026-11-29", 4_120_00, 19_90)];
    const worked = workOutDebt(card, statements, today);
    expect(worked).toMatchObject({
      balance: 4_120_00,
      payoff: { kind: "paid-off", month: "2028-08", interest: 732_81 },
    });
    expect(worked).toEqual(
      workOutToday(
        { amount: 250_00, repeat: "FREQ=MONTHLY", date: "2026-12-29" },
        [{ id: "a", on: "2026-11-29", balance: 4_120_00, rate: 19_90, setAt: 0 }],
        today,
      ),
    );
  });

  it("is paid on a shorter month's last day", () => {
    const repeat = "FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1";
    const loan = item("card", DEBT, 100_00, { repeat, when: { starts: "2027-01-31" } });
    const statements = [statement("card", "2027-01-31", 200_00, 0)];
    expect(workOutDebt(loan, statements, "2027-02-28")?.balance).toBe(100_00);
    expect(workOutDebt(loan, statements, "2027-02-27")?.balance).toBe(200_00);
  });

  it("follows a statement that's corrected, and one that's added", () => {
    const wrong = statement("card", "2026-11-29", 4_120_00, 19_90);
    const corrected = statement("card", "2026-11-29", 3_000_00, 19_90);
    const added = statement("card", "2026-12-15", 2_500_00);
    expect(workOutDebt(card, [wrong], today)?.balance).toBe(4_120_00);
    expect(workOutDebt(card, [corrected], today)?.balance).toBe(3_000_00);
    expect(workOutDebt(card, [corrected, added], today)?.balance).toBe(2_500_00);
  });

  it("isn't worked out until it has a balance and a rate", () => {
    expect(workOutDebt(card, [], today)).toBe(null);
    expect(workOutDebt(card, [statement("card", "2026-12-01", 5_00)], today)).toBe(null);
    expect(workOutDebt(card, [statement("loan", "2026-12-01", 5_00, 1)], today)).toBe(null);
  });
});
