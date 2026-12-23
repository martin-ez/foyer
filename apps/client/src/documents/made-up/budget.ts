import {
  addMonths,
  type BudgetOften,
  budgetRepeat,
  type ChangeValue,
  change,
  newId,
  positionAtEnd,
} from "@foyer/shared/documents";
import { BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import { RepeatFrom } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";

const { INCOME, EXPENSE, DEBT, SUBSCRIPTION, BUDGET } = BudgetKind;

/** A made-up budget item: its name, what it comes to each time, in cents, the day of the month it's
 *  due, and how often it comes when that isn't monthly. A day is one every month has. */
type Item = {
  name: string;
  amount: number;
  day?: number;
  often?: BudgetOften;
  byHand?: boolean;
  owes?: { balance: number; rate: number };
};

/** A heading, by its words, or an item. */
type Row = string | Item;

const plan: readonly [BudgetKind, readonly Row[]][] = [
  [
    INCOME,
    [
      { name: "Salary", amount: 3400_00, day: 28 },
      { name: "Marta’s salary", amount: 3150_00, day: 27 },
    ],
  ],
  [
    EXPENSE,
    [
      { name: "Phone", amount: 85_00, day: 5 },
      "Housing",
      { name: "Rent", amount: 2100_00, day: 1, byHand: true },
      { name: "Electric company", amount: 120_00, day: 12 },
      { name: "Water", amount: 90_00, day: 20, often: "quarterly" },
      "Kids",
      { name: "Childcare", amount: 900_00, day: 3 },
      "Car",
      { name: "Car insurance", amount: 1080_00, day: 14, often: "yearly" },
    ],
  ],
  [
    DEBT,
    [
      { name: "Credit card", amount: 250_00, day: 28, owes: { balance: 4120_00, rate: 19_90 } },
      { name: "Car loan", amount: 380_00, day: 15, owes: { balance: 9600_00, rate: 5_40 } },
    ],
  ],
  [
    SUBSCRIPTION,
    [
      { name: "Streaming", amount: 22_99, day: 8 },
      { name: "Music", amount: 11_99, day: 17 },
      { name: "Cloud storage", amount: 2_99, day: 22 },
      { name: "Gym", amount: 36_99, day: 1 },
    ],
  ],
  [
    BUDGET,
    [
      { name: "Groceries", amount: 650_00 },
      { name: "Eating out", amount: 200_00 },
      { name: "Fuel", amount: 180_00 },
      "Savings",
      { name: "Holiday fund", amount: 300_00 },
      { name: "Emergency fund", amount: 400_00 },
    ],
  ],
];

/** The changes that add a made-up plan to the Budget `budgetId`. */
export function madeUpBudget(budgetId: string, today: string): ChangeValue[] {
  let position: string | null = null;
  return plan.flatMap(([kind, rows]) =>
    rows.flatMap((row) => {
      position = positionAtEnd(position ? [position] : []);
      const place = { parentId: budgetId, position };
      return typeof row === "string"
        ? [headingOf(row, kind, place)]
        : itemOf(row, kind, place, today);
    }),
  );
}

type Place = { parentId: string; position: string };

function headingOf(text: string, budgetKind: BudgetKind, place: Place): ChangeValue {
  const value = { ...place, lineId: newId(), kind: LineKind.HEADING, text, budgetKind };
  return change({ case: "lineCreate", value });
}

function itemOf(
  { name: title, amount, day, often = "monthly", byHand: task = false, owes }: Item,
  kind: BudgetKind,
  place: Place,
  today: string,
): ChangeValue[] {
  const itemId = newId();
  const thisMonth = `${today.slice(0, 7)}-${String(day ?? 1).padStart(2, "0")}`;
  const due = thisMonth < today ? addMonths(thisMonth, 1) : thisMonth;
  const repeat = budgetRepeat(often, due);
  const value = {
    ...{ ...place, itemId, title, task, repeat, repeatFrom: RepeatFrom.SCHEDULE },
    ...(day === undefined ? {} : { when: { starts: due } }),
    budget: { kind, amount: BigInt(amount) },
  };
  const statement = owes && {
    ...{ statementId: newId(), itemId, on: today },
    ...{ balance: BigInt(owes.balance), rate: owes.rate },
  };
  return [
    change({ case: "itemCreate", value }),
    ...(statement ? [change({ case: "debtSetStatement", value: statement })] : []),
  ];
}
