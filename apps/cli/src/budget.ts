import type {
  BudgetJson,
  BudgetRowJson,
  BudgetServiceGetRequestJson,
  BudgetServiceGetResponseJson,
  BudgetSumsJson,
  DraftChangeJson,
  DraftJson,
  DraftMarkJson,
  DueDateJson,
  EarlierPlanJson,
  GetDraftRequestJson,
  GetDraftResponseJson,
  GetPlanRequestJson,
  GetPlanResponseJson,
  ListDraftsResponseJson,
  ListDueRequestJson,
  ListDueResponseJson,
  ListPlansResponseJson,
  ListStatementsRequestJson,
  ListStatementsResponseJson,
} from "@foyer/shared/gen/foyer/api/v1/budget_pb";
import type { BudgetKindJson, RowJson } from "@foyer/shared/gen/foyer/api/v1/document_pb";
import { call } from "./api.ts";
import type { Command, Root } from "./command.ts";
import { dayWords, momentWords, whenWords } from "./describe-dates.ts";
import {
  besideId,
  debtWords,
  detailed,
  itemMark,
  lineWords,
  noAmount,
  noName,
  rowsWords,
  sections,
  stateOf,
  titled,
} from "./describe-items.ts";
import { notConnected, shareUsedUp } from "./refusals.ts";

const kinds = {
  income: "BUDGET_KIND_INCOME",
  expense: "BUDGET_KIND_EXPENSE",
  debt: "BUDGET_KIND_DEBT",
  subscription: "BUDGET_KIND_SUBSCRIPTION",
  budget: "BUDGET_KIND_BUDGET",
} as const;

const noDraft = {
  when: "No open draft has that id",
  whatToDo: "See the open ones with foyer budget draft list. One that became the plan is closed.",
};

const show: Command = {
  name: "show",
  does: "Shows the plan: what comes in and goes out each month, and what's left.",
  options: [
    {
      name: "kind",
      value: "kind",
      oneOf: Object.keys(kinds),
      does: "Shows only one kind: income, expense, debt, subscription or budget.",
    },
    {
      name: "draft",
      value: "id",
      does: "Lays an open draft over the plan, and marks what it changes.",
    },
  ],
  examples: [
    {
      run: "foyer budget show",
      answer: `The Budget on Wed 2026-12-02, for a month. Amounts are in EUR.

In 2400 · Out 1142.50 · Left 1257.50

Income: 2400 a month
01a221a3-e98b-7c9a-a15e-46d80f3b7e29  ▸ Pay · 2400 every month · next Thu 2026-12-31

Expenses: 980 a month
01a221a3-e98c-714e-8b72-f9a36c5d01e8  - [ ] Rent · 980 every month · holds more · next Sat 2026-12-05

Debts: 150 a month
01a221a3-e98d-77f1-9d06-2ce84b7fa539  ▸ Credit card · 150 every month · next Tue 2026-12-15 · still owes 900, at 19.9% a year, paid off in 2027-06 with 56.13 more in interest

Subscriptions: 12.50 a month
01a221a3-e98e-7a63-b8c9-e10f5d72364b  ▸ Films · 12.50 every month · next Sun 2026-12-20`,
    },
    {
      run: "foyer budget show --draft 01a221a3-e997-7b25-8c07-6e94d1a3f50b --kind subscription",
      answer: `With the draft “Pay the card off sooner” over the plan, which it hasn't changed.

The Budget on Wed 2026-12-02, for a month. Amounts are in EUR.

In 2400 · Out 1280 (1142.50 as planned) · Left 1120 (1257.50 as planned)

Subscriptions: 0 a month
01a221a3-e98e-7a63-b8c9-e10f5d72364b  ▸ Films · 12.50 every month · next Sun 2026-12-20 · the draft removes it`,
    },
  ],
  refusals: [noDraft, notConnected, shareUsedUp],
  related: ["budget draft list", "budget statement list", "item show"],
  async run({ kind, draft }, on) {
    const asked = {
      kind: kinds[kind as keyof typeof kinds] ?? "BUDGET_KIND_UNSPECIFIED",
      draftId: typeof draft === "string" ? draft : "",
    } satisfies BudgetServiceGetRequestJson;
    const json = await call<BudgetServiceGetResponseJson>(on, "BudgetService/Get", asked, {
      not_found: "foyer budget draft list",
    });
    const { budget = {}, draft: laid, planned } = json;
    const over = laid && `With the draft “${laid.name}” over the plan, which it hasn't changed.`;
    return { json, text: sections(over, budgetWords(budget, planned)) };
  },
};

const due: Command = {
  name: "due",
  does: "Lists what the plan has going out between two days, by date, and what it comes to.",
  options: [
    {
      name: "from",
      value: "day",
      does: "The first day, as in 2026-12-24. It's today if left out.",
    },
    {
      name: "to",
      value: "day",
      does: "The last day, at most a year after the first, and 14 days after it if left out.",
    },
    {
      name: "kind",
      value: "kind",
      oneOf: Object.keys(kinds).filter((kind) => kind !== "budget"),
      does: "Lists only one kind: expense, debt or subscription, or income, for what comes in.",
    },
  ],
  examples: [
    {
      run: "foyer budget due",
      answer: `Due from Wed 2026-12-02 to Wed 2026-12-16. Amounts are in EUR.

Sat 2026-12-05  Rent         980  by hand
Tue 2026-12-15  Credit card  150  automatic

Goes out: 1130`,
    },
    {
      run: "foyer budget due --from 2026-12-20 --to 2027-01-20",
      answer: `Due from Sun 2026-12-20 to Wed 2027-01-20. Amounts are in EUR.

Sun 2026-12-20  Films        12.50  automatic
Tue 2027-01-05  Rent         980    by hand
Fri 2027-01-15  Credit card  150    automatic
Wed 2027-01-20  Films        12.50  automatic

Goes out: 1155`,
    },
    {
      run: "foyer budget due --kind income --from 2026-12-20 --json",
      answer: `{
  "from": "2026-12-20",
  "to": "2027-01-03",
  "currency": "EUR",
  "dates": [
    {
      "item": {
        "id": "01a221a3-e98b-7c9a-a15e-46d80f3b7e29",
        "title": "Pay",
        "in": [
          {
            "id": "019ae0f4-6bfe-7946-8c31-e60a5f27b9d4",
            "title": "Budget"
          }
        ],
        "shared": true,
        "when": {
          "starts": "2026-12-31"
        },
        "repeat": {
          "rule": "FREQ=MONTHLY",
          "words": "every month"
        },
        "occurrence": "2026-12-31",
        "budget": {
          "kind": "BUDGET_KIND_INCOME",
          "amount": "2400",
          "monthly": "2400"
        }
      }
    }
  ],
  "sum": "2400"
}`,
    },
  ],
  refusals: [
    {
      when: "A day isn't one, the last is before the first, or they're more than a year apart",
      whatToDo: "Write each as in 2026-12-24. foyer calendar today says which day it is.",
    },
    notConnected,
    shareUsedUp,
  ],
  related: ["budget show", "calendar today", "item tick"],
  async run({ from, to, kind }, on) {
    const asked = {
      from: typeof from === "string" ? from : "",
      to: typeof to === "string" ? to : "",
      kind: kinds[kind as keyof typeof kinds] ?? "BUDGET_KIND_UNSPECIFIED",
    } satisfies ListDueRequestJson;
    const json = await call<ListDueResponseJson>(on, "BudgetService/ListDue", asked, {
      invalid_argument: "foyer budget due --help",
    });
    const { from: first = "", to: last = "", currency, dates = [], sum } = json;
    const isIncome = kind === "income";
    return {
      json,
      text: sections(
        `Due from ${dayWords(first)} to ${dayWords(last)}.${inCurrency(currency)}`,
        dates.length > 0 ? dueWords(dates) : `Nothing ${isIncome ? "comes in" : "goes out"} then.`,
        dates.length > 0 && `${isIncome ? "Comes in" : "Goes out"}: ${sum}`,
      ),
    };
  },
};

const statementList: Command = {
  name: "statement list",
  does: "Says what a debt still owes, and lists its statements, the latest first.",
  takes: { name: "id", does: "The debt's id, as foyer budget show --kind debt gives it." },
  options: [],
  examples: [
    {
      run: "foyer budget statement list 01a221a3-e98d-77f1-9d06-2ce84b7fa539",
      answer: `Credit card still owes 900, at 19.9% a year, paid off in 2027-06 with 56.13 more in interest. Amounts are in EUR.

Statements
01a221a3-e998-7f19-a5de-c8027b46e913  Fri 2026-11-20: 900 · 19.9% a year from then on · added by Sam`,
    },
    {
      run: "foyer budget statement list 01a221a3-e98d-77f1-9d06-2ce84b7fa539 --json",
      answer: `{
  "debt": {
    "id": "01a221a3-e98d-77f1-9d06-2ce84b7fa539",
    "title": "Credit card",
    "in": [
      {
        "id": "019ae0f4-6bfe-7946-8c31-e60a5f27b9d4",
        "title": "Budget"
      }
    ],
    "shared": true,
    "when": {
      "starts": "2026-12-15"
    },
    "repeat": {
      "rule": "FREQ=MONTHLY",
      "words": "every month"
    },
    "occurrence": "2026-12-15",
    "budget": {
      "kind": "BUDGET_KIND_DEBT",
      "amount": "150",
      "monthly": "150",
      "debt": {
        "owed": "900",
        "rate": "19.9",
        "statementOn": "2026-11-20",
        "paidOffIn": "2027-06",
        "interestLeft": "56.13"
      }
    }
  },
  "currency": "EUR",
  "statements": [
    {
      "id": "01a221a3-e998-7f19-a5de-c8027b46e913",
      "on": "2026-11-20",
      "balance": "900",
      "rate": "19.9",
      "setBy": "Sam"
    }
  ]
}`,
    },
  ],
  refusals: [
    {
      when: "Nothing has that id, or it isn't a debt",
      whatToDo: "See the debts with foyer budget show --kind debt.",
    },
    notConnected,
    shareUsedUp,
  ],
  related: ["budget show", "item show"],
  async run({ id }, on) {
    const asked = { itemId: String(id) } satisfies ListStatementsRequestJson;
    const json = await call<ListStatementsResponseJson>(on, "BudgetService/ListStatements", asked, {
      not_found: "foyer budget show --kind debt",
      failed_precondition: "foyer budget show --kind debt",
    });
    const { debt = {}, currency, statements = [] } = json;
    const owes = debt.budget?.debt;
    const listed = statements.map(({ id, on: day = "", balance, rate, setBy }) =>
      besideId(
        id,
        detailed(
          `${dayWords(day)}: ${balance}`,
          rate ? `${rate}% a year from then on` : "the same rate as before",
          `added by ${setBy}`,
        ),
      ),
    );
    return {
      json,
      text: sections(
        `${debt.title || noName} ${owes ? `still owes ${debtWords(owes)}` : "has no statement yet, so what it owes isn't known"}.${inCurrency(currency)}`,
        listed.length > 0 && titled("Statements", listed),
      ),
    };
  },
};

const draftList: Command = {
  name: "draft list",
  does: "Lists the open drafts, the oldest first.",
  options: [],
  examples: [
    {
      run: "foyer budget draft list",
      answer: `01a221a3-e997-7b25-8c07-6e94d1a3f50b  ▸ Pay the card off sooner · 2 changes · made by Alex on Sat 2026-11-28, 10:12 UTC
01a221a3-e999-7a47-b3e2-07d81f5c94a6  ▸ Pay the card every week · 1 change · made by Alex on Sat 2026-11-28, 10:12 UTC`,
    },
    {
      run: "foyer budget draft list --json",
      answer: `{
  "drafts": [
    {
      "id": "01a221a3-e997-7b25-8c07-6e94d1a3f50b",
      "name": "Pay the card off sooner",
      "madeBy": "Alex",
      "madeAt": "2026-11-28T10:12:00Z",
      "changes": 2
    },
    {
      "id": "01a221a3-e999-7a47-b3e2-07d81f5c94a6",
      "name": "Pay the card every week",
      "madeBy": "Alex",
      "madeAt": "2026-11-28T10:12:00Z",
      "changes": 1
    }
  ]
}`,
    },
  ],
  refusals: [notConnected, shareUsedUp],
  related: ["budget draft show", "budget show"],
  async run(_, on) {
    const json = await call<ListDraftsResponseJson>(on, "BudgetService/ListDrafts", {});
    return { json, text: (json.drafts ?? []).map(draftWords).join("\n") || "No draft is open." };
  },
};

const draftShow: Command = {
  name: "draft show",
  does: "Shows what an open draft adds, changes and removes, and what it comes to.",
  takes: { name: "id", does: "The draft's id, as foyer budget draft list gives it." },
  options: [],
  examples: [
    {
      run: "foyer budget draft show 01a221a3-e997-7b25-8c07-6e94d1a3f50b",
      answer: `01a221a3-e997-7b25-8c07-6e94d1a3f50b  ▸ Pay the card off sooner · 2 changes · made by Alex on Sat 2026-11-28, 10:12 UTC

What the Budget comes to in a month with it. Amounts are in EUR.
In 2400 · Out 1280 (1142.50 as planned) · Left 1120 (1257.50 as planned)

Changes
01a221a3-e98d-77f1-9d06-2ce84b7fa539  ▸ Credit card · 150 every month · next Tue 2026-12-15 · still owes 900, at 19.9% a year, paid off in 2027-06 with 56.13 more in interest
to
01a221a3-e98d-77f1-9d06-2ce84b7fa539  ▸ Credit card · 300 every month · next Tue 2026-12-15 · still owes 900, at 19.9% a year, paid off in 2027-03 with 31.03 more in interest

Removes
01a221a3-e98e-7a63-b8c9-e10f5d72364b  ▸ Films · 12.50 every month · next Sun 2026-12-20`,
    },
    {
      run: "foyer budget draft show 01a221a3-e999-7a47-b3e2-07d81f5c94a6",
      answer: `01a221a3-e999-7a47-b3e2-07d81f5c94a6  ▸ Pay the card every week · 1 change · made by Alex on Sat 2026-11-28, 10:12 UTC

What the Budget comes to in a month with it. Amounts are in EUR.
In 2400 · Out 1165.83 (1142.50 as planned) · Left 1234.17 (1257.50 as planned)

Changes
01a221a3-e98d-77f1-9d06-2ce84b7fa539  ▸ Credit card · 150 every month · next Tue 2026-12-15 · still owes 900, at 19.9% a year, paid off in 2027-06 with 56.13 more in interest
to
01a221a3-e98d-77f1-9d06-2ce84b7fa539  ▸ Credit card · 40 every week, 173.33 a month · next Tue 2026-12-15 · still owes 826.74, at 19.9% a year, paid off in 2027-05 with 36.19 more in interest`,
    },
  ],
  refusals: [noDraft, notConnected, shareUsedUp],
  related: ["budget draft list", "budget show"],
  async run({ id }, on) {
    const asked = { id: String(id) } satisfies GetDraftRequestJson;
    const json = await call<GetDraftResponseJson>(on, "BudgetService/GetDraft", asked, {
      not_found: "foyer budget draft list",
    });
    const { draft = {}, currency, sums = {}, planned = {}, changes = [] } = json;
    return {
      json,
      text: sections(
        draftWords(draft),
        titled(`What the Budget comes to in a month with it.${inCurrency(currency)}`, [
          sumsWords(sums, planned),
        ]),
        ...changes.map(changeWords),
        changes.length === 0 && "It changes nothing.",
      ),
    };
  },
};

const planList: Command = {
  name: "plan list",
  does: "Lists the earlier plans, the last first.",
  options: [],
  examples: [
    {
      run: "foyer budget plan list",
      answer: `01a221a3-ea04-70e9-8b56-d3f17c2a9e40  ▸ The plan until Sat 2026-11-28, 10:12 UTC, when Alex made “The new rent” the plan
01a1f7fa-6b20-7c38-a19d-5e2b80f64c71  ▸ The plan until Fri 2026-11-20, 08:05 UTC, when Sam made “Films with ads” the plan`,
    },
    {
      run: "foyer budget plan list --json",
      answer: `{
  "plans": [
    {
      "id": "01a221a3-ea04-70e9-8b56-d3f17c2a9e40",
      "untilDraft": "The new rent",
      "until": "2026-11-28T10:12:00Z",
      "changedBy": "Alex"
    },
    {
      "id": "01a1f7fa-6b20-7c38-a19d-5e2b80f64c71",
      "untilDraft": "Films with ads",
      "until": "2026-11-20T08:05:00Z",
      "changedBy": "Sam"
    }
  ]
}`,
    },
  ],
  refusals: [notConnected, shareUsedUp],
  related: ["budget plan show", "budget show"],
  async run(_, on) {
    const json = await call<ListPlansResponseJson>(on, "BudgetService/ListPlans", {});
    const plans = (json.plans ?? []).map(planWords);
    return { json, text: plans.join("\n") || "No draft has become the plan, so there's only one." };
  },
};

const planShow: Command = {
  name: "plan show",
  does: "Shows an earlier plan, as it was on its last day.",
  takes: { name: "id", does: "The plan's id, as foyer budget plan list gives it." },
  options: [],
  examples: [
    {
      run: "foyer budget plan show 01a221a3-ea04-70e9-8b56-d3f17c2a9e40",
      answer: `01a221a3-ea04-70e9-8b56-d3f17c2a9e40  ▸ The plan until Sat 2026-11-28, 10:12 UTC, when Alex made “The new rent” the plan

The Budget on Sat 2026-11-28, for a month. Amounts are in EUR.

In 2400 · Out 1112.50 · Left 1287.50

Income: 2400 a month
01a221a3-e98b-7c9a-a15e-46d80f3b7e29  ▸ Pay · 2400 every month · next Thu 2026-12-31

Expenses: 950 a month
01a221a3-e98c-714e-8b72-f9a36c5d01e8  - [ ] Rent · 950 every month · holds more · next Sat 2026-12-05

Debts: 150 a month
01a221a3-e98d-77f1-9d06-2ce84b7fa539  ▸ Credit card · 150 every month · next Tue 2026-12-15 · still owes 900, at 19.9% a year, paid off in 2027-06 with 56.13 more in interest

Subscriptions: 12.50 a month
01a221a3-e98e-7a63-b8c9-e10f5d72364b  ▸ Films · 12.50 every month · next Sun 2026-12-20`,
    },
    {
      run: "foyer budget plan show 01a1f7fa-6b20-7c38-a19d-5e2b80f64c71",
      answer: `01a1f7fa-6b20-7c38-a19d-5e2b80f64c71  ▸ The plan until Fri 2026-11-20, 08:05 UTC, when Sam made “Films with ads” the plan

The Budget on Fri 2026-11-20, for a month. Amounts are in EUR.

In 2400 · Out 1115.99 · Left 1284.01

Income: 2400 a month
01a221a3-e98b-7c9a-a15e-46d80f3b7e29  ▸ Pay · 2400 every month · next Thu 2026-12-31

Expenses: 950 a month
01a221a3-e98c-714e-8b72-f9a36c5d01e8  - [ ] Rent · 950 every month · holds more · next Sat 2026-12-05

Debts: 150 a month
01a221a3-e98d-77f1-9d06-2ce84b7fa539  ▸ Credit card · 150 every month · next Tue 2026-12-15 · still owes 900, at 19.9% a year, paid off in 2027-06 with 56.13 more in interest

Subscriptions: 15.99 a month
01a221a3-e98e-7a63-b8c9-e10f5d72364b  ▸ Films · 15.99 every month · next Sun 2026-12-20`,
    },
  ],
  refusals: [
    { when: "No earlier plan has that id", whatToDo: "See them with foyer budget plan list." },
    notConnected,
    shareUsedUp,
  ],
  related: ["budget plan list", "budget show"],
  async run({ id }, on) {
    const asked = { id: String(id) } satisfies GetPlanRequestJson;
    const json = await call<GetPlanResponseJson>(on, "BudgetService/GetPlan", asked, {
      not_found: "foyer budget plan list",
    });
    const { plan = {}, budget: then = {} } = json;
    return { json, text: sections(planWords(plan), budgetWords(then)) };
  },
};

/** What the household earns, spends and owes. */
export const budget: Root = {
  name: "budget",
  does: "Shows what the household earns, spends and owes each month.",
  about: `The Budget is one plan that everyone in the household sees. It has five kinds of thing:

- income: money coming in, such as pay.
- expense: a bill or another cost, such as rent.
- debt: a payment towards something owed, such as a credit card.
- subscription: something paid for every month or year, such as films.
- budget: a limit for spending on something each month, such as groceries, or for saving.

Each has an amount and how often it comes, and the sums are what it all comes to in a month. A bill with a box is paid by hand, and ticked once it is. The others are paid by themselves.

foyer budget due lists each time something goes out between two days, by date, and with --kind income, what comes in. It goes by the plan as it is now, for days gone by too. Budgets have no date, so they're never there. A bill paid by hand stays on the day it was due until it's ticked, so a late one shows only if you ask from that day or before. A debt that's paid off shows only if it's paid by hand, and isn't in the sum. With --json, each has its id, which foyer item tick takes.

A debt's statements say what it owed on a day. What it owes now is worked out from the last one and the payments since. When it will be paid off, and with how much more interest, is if the payments go on as they are and nothing new is owed.

A draft tries out changes without touching the plan, until someone makes it the plan. The plan before is then kept, as an earlier plan.

The usual order: see the plan with foyer budget show, then what's being tried out with foyer budget draft list and foyer budget draft show, and what it would come to with foyer budget show --draft <id>.

Everything in it is also an item, so foyer item show <id> opens what someone wrote about it.`,
  commands: [show, due, statementList, draftList, draftShow, planList, planShow],
};

const kindNames: Record<BudgetKindJson, string> = {
  BUDGET_KIND_UNSPECIFIED: "Other",
  BUDGET_KIND_INCOME: "Income",
  BUDGET_KIND_EXPENSE: "Expenses",
  BUDGET_KIND_DEBT: "Debts",
  BUDGET_KIND_SUBSCRIPTION: "Subscriptions",
  BUDGET_KIND_BUDGET: "Budgets",
};

const markNames: Record<DraftMarkJson, string> = {
  DRAFT_MARK_UNSPECIFIED: "",
  DRAFT_MARK_ADDED: "Adds",
  DRAFT_MARK_CHANGED: "Changes",
  DRAFT_MARK_REMOVED: "Removes",
};

function budgetWords(budget: BudgetJson, planned?: BudgetSumsJson): string {
  const { on = "", currency, sums = {}, sections: all = [] } = budget;
  const full = all.filter(({ rows = [] }) => rows.length > 0);
  return sections(
    `The Budget on ${dayWords(on)}, for a month.${inCurrency(currency)}`,
    sumsWords(sums, planned),
    ...full.map(({ kind = "BUDGET_KIND_UNSPECIFIED", monthly, rows = [] }) =>
      titled(`${kindNames[kind] ?? kind}: ${monthly} a month`, rows.map(rowWords)),
    ),
    full.length === 0 && "Nothing is in it.",
  );
}

function rowWords({ item, heading, monthly, mark }: BudgetRowJson): string {
  const change = mark && `the draft ${(markNames[mark] ?? mark).toLowerCase()} it`;
  if (heading) return detailed(lineWords(heading), `${monthly} a month`, change);
  const { id, when, budget } = item ?? {};
  return besideId(
    id,
    detailed(
      itemMark(item ?? {}),
      ...stateOf(item ?? {}),
      when && `next ${whenWords(when)}`,
      budget?.debt && `still owes ${debtWords(budget.debt)}`,
      change,
    ),
  );
}

function dueWords(dates: readonly DueDateJson[]): string {
  const rows = dates.map(({ item = {}, paidOff }) => {
    const { title, when, late, done, budget = {} } = item;
    const how = detailed(
      budget.kind !== "BUDGET_KIND_INCOME" && (budget.byHand ? "by hand" : "automatic"),
      late && "late",
      done && `done by ${done.by}`,
      paidOff && "paid off, so not in the sum",
    );
    return [dayWords(when?.starts ?? ""), title || noName, budget.amount || noAmount(budget), how];
  });
  const widthOf = (column: number) => Math.max(...rows.map((row) => row[column]?.length ?? 0));
  const [days, titles, amounts] = [widthOf(0), Math.min(widthOf(1), longestTitle), widthOf(2)];
  return rows
    .map(([day = "", title = "", amount = "", how = ""]) =>
      [day.padEnd(days), title.padEnd(titles), amount.padEnd(amounts), how].join("  ").trimEnd(),
    )
    .join("\n");
}

const longestTitle = 40;

function sumsWords(sums: BudgetSumsJson, planned?: BudgetSumsJson): string {
  const each = (name: string, sum = "", before = sum) =>
    `${name} ${sum}${before === sum ? "" : ` (${before} as planned)`}`;
  return detailed(
    each("In", sums.income, planned?.income),
    each("Out", sums.out, planned?.out),
    each("Left", sums.left, planned?.left),
  );
}

function inCurrency(currency: string | undefined): string {
  return currency ? ` Amounts are in ${currency}.` : " The household has no currency yet.";
}

function draftWords({ id, name, madeBy, madeAt, changes = 0, dropped = 0 }: DraftJson): string {
  return besideId(
    id,
    detailed(
      `▸ ${name}`,
      changes === 1 ? "1 change" : `${changes} changes`,
      dropped > 0 && `${dropped} to something that's gone from the plan`,
      `made by ${madeBy}${madeAt ? ` on ${momentWords(madeAt)}` : ""}`,
    ),
  );
}

function planWords({ id, untilDraft, until, changedBy }: EarlierPlanJson): string {
  return besideId(
    id,
    `▸ The plan until ${until ? momentWords(until) : "a draft"}, when ${changedBy} made “${untilDraft}” the plan`,
  );
}

function changeWords(change: DraftChangeJson): string {
  const { mark = "DRAFT_MARK_UNSPECIFIED", now = {}, planned, in: place, lines = [] } = change;
  const where = place ? ` in ${place.title || noName}` : "";
  return titled(`${markNames[mark] ?? mark}${where}`, [
    ...(planned ? [changedWords(planned), "to"] : []),
    changedWords(now),
    ...lines.map((line) => lineWords(line)),
  ]);
}

function changedWords({ item, line }: RowJson): string {
  if (!item) return rowsWords([line ? { line } : {}]);
  return rowWords({ item });
}
