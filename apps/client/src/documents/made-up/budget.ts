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

type Item = {
  name: string;
  cents: number;
  dayOfMonth?: number;
  often?: BudgetOften;
  byHand?: boolean;
  owes?: { cents: number; rate: number };
};

type HeadingWords = string;
type Row = HeadingWords | Item;

const plan: readonly [BudgetKind, readonly Row[]][] = [
  [
    INCOME,
    [
      { name: "Salary", cents: 3400_00, dayOfMonth: 28 },
      { name: "Marta’s salary", cents: 3150_00, dayOfMonth: 27 },
    ],
  ],
  [
    EXPENSE,
    [
      { name: "Phone", cents: 85_00, dayOfMonth: 5 },
      "Housing",
      { name: "Rent", cents: 2100_00, dayOfMonth: 1, byHand: true },
      { name: "Electric company", cents: 120_00, dayOfMonth: 12 },
      { name: "Water", cents: 90_00, dayOfMonth: 20, often: "quarterly" },
      "Kids",
      { name: "Childcare", cents: 900_00, dayOfMonth: 3 },
      "Car",
      { name: "Car insurance", cents: 1080_00, dayOfMonth: 14, often: "yearly" },
    ],
  ],
  [
    DEBT,
    [
      { name: "Credit card", cents: 250_00, dayOfMonth: 28, owes: { cents: 4120_00, rate: 19_90 } },
      { name: "Car loan", cents: 380_00, dayOfMonth: 15, owes: { cents: 9600_00, rate: 5_40 } },
    ],
  ],
  [
    SUBSCRIPTION,
    [
      { name: "Streaming", cents: 22_99, dayOfMonth: 8 },
      { name: "Music", cents: 11_99, dayOfMonth: 17 },
      { name: "Cloud storage", cents: 2_99, dayOfMonth: 22 },
      { name: "Gym", cents: 36_99, dayOfMonth: 1 },
    ],
  ],
  [
    BUDGET,
    [
      { name: "Groceries", cents: 650_00 },
      { name: "Eating out", cents: 200_00 },
      { name: "Fuel", cents: 180_00 },
      "Savings",
      { name: "Holiday fund", cents: 300_00 },
      { name: "Emergency fund", cents: 400_00 },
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
  { name: title, cents, dayOfMonth, often = "monthly", byHand: task = false, owes }: Item,
  kind: BudgetKind,
  place: Place,
  today: string,
): ChangeValue[] {
  const itemId = newId();
  const thisMonth = `${today.slice(0, 7)}-${String(dayOfMonth ?? 1).padStart(2, "0")}`;
  const due = thisMonth < today ? addMonths(thisMonth, 1) : thisMonth;
  const repeat = budgetRepeat(often, due);
  const value = {
    ...{ ...place, itemId, title, task, repeat, repeatFrom: RepeatFrom.SCHEDULE },
    ...(dayOfMonth === undefined ? {} : { when: { starts: due } }),
    budget: { kind, amount: BigInt(cents) },
  };
  const statement = owes && {
    ...{ statementId: newId(), itemId, on: today },
    ...{ balance: BigInt(owes.cents), rate: owes.rate },
  };
  return [
    change({ case: "itemCreate", value }),
    ...(statement ? [change({ case: "debtSetStatement", value: statement })] : []),
  ];
}
