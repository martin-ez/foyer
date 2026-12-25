import type {
  AddStatementRequestJson,
  AddStatementResponseJson,
  BudgetOftenJson,
  BudgetServiceAddRequestJson,
  BudgetServiceAddResponseJson,
  BudgetServiceDeleteRequestJson,
  BudgetServiceDeleteResponseJson,
  BudgetServiceMoveRequestJson,
  BudgetServiceMoveResponseJson,
  BudgetServiceSetRequestJson,
  BudgetServiceSetResponseJson,
  DeleteStatementRequestJson,
  DeleteStatementResponseJson,
} from "@foyer/shared/gen/foyer/api/v1/budget_pb";
import type { BudgetKindJson } from "@foyer/shared/gen/foyer/api/v1/document_pb";
import type { Next } from "./api.ts";
import { act, changeWords } from "./changing.ts";
import type { Command, Given, Option, Refusal } from "./command.ts";
import { nowWords, rowWords, statementWords } from "./describe-budget.ts";
import { sections } from "./describe-items.ts";
import { eitherOf, idsIn, mistyped, refuseBoth, said, textIn } from "./options.ts";
import { changedSinceRead, noDraft, notConnected, shareUsedUp } from "./refusals.ts";

const kindsByName: Record<string, BudgetKindJson> = {
  income: "BUDGET_KIND_INCOME",
  expense: "BUDGET_KIND_EXPENSE",
  debt: "BUDGET_KIND_DEBT",
  subscription: "BUDGET_KIND_SUBSCRIPTION",
  budget: "BUDGET_KIND_BUDGET",
};

const oftenByName: Record<string, BudgetOftenJson> = {
  week: "BUDGET_OFTEN_WEEKLY",
  "2-weeks": "BUDGET_OFTEN_FORTNIGHTLY",
  "half-month": "BUDGET_OFTEN_TWICE_MONTHLY",
  month: "BUDGET_OFTEN_MONTHLY",
  "3-months": "BUDGET_OFTEN_QUARTERLY",
  year: "BUDGET_OFTEN_YEARLY",
};

/** The kinds of thing in the Budget, as options name them. */
export const kinds: readonly string[] = Object.keys(kindsByName);

/** The kind that an option names, or nothing without one. */
export function kindNamed(name: string | true | undefined): BudgetKindJson | undefined {
  return typeof name === "string" ? kindsByName[name] : undefined;
}

const inDraft: Option = {
  name: "draft",
  value: "id",
  does: "Does it in this open draft, and leaves the plan as it is.",
};

const kindOption: Option = {
  name: "kind",
  value: "kind",
  oneOf: kinds,
  does: "What it is: income, expense, debt, subscription or budget.",
};

const valueOptions: readonly Option[] = [
  {
    name: "amount",
    value: "amount",
    does: "How much it is each time, as in 1250 or 12.50. It isn't what it comes to in a month.",
  },
  {
    name: "every",
    value: "time",
    oneOf: Object.keys(oftenByName),
    does: "How often it comes: every week, 2-weeks, half-month, month, 3-months or year.",
  },
  {
    name: "due",
    value: "day",
    does: "The day it's next due, as in 2026-12-24. The dates after it are counted from there.",
  },
  { name: "by-hand", does: "Someone pays it by hand, so it's a task to tick each time." },
  { name: "automatic", does: "It's paid by itself, so there's nothing to tick." },
];

const besideOptions: readonly Option[] = [
  { name: "before", value: "id", does: "The item or heading it goes above." },
  { name: "after", value: "id", does: "The item or heading it goes below." },
];

const notInBudget: Refusal = {
  when: "Nothing in the Budget has that id, or it's something the draft takes out",
  whatToDo: "See the ids with foyer budget show, and --draft for a draft's.",
};

const cannotHave: Refusal = {
  when: "It can't have that, such as a budget with a due date or an income paid by hand",
  whatToDo: "Leave that option out. foyer budget says what each kind is.",
};

const add: Command = {
  name: "add",
  kind: "change",
  does: "Adds something that comes in or goes out, or a heading, to the plan or a draft.",
  takes: { name: "name", does: "What it's called, in one line.", many: true },
  options: [
    { ...kindOption, does: `${kindOption.does} Left out with --before or --after.` },
    { name: "heading", does: "Adds a heading, which adds up what's under it." },
    ...valueOptions.map((option) => ({ ...option, does: `${option.does}${whenLeftOut(option)}` })),
    ...besideOptions,
    inDraft,
  ],
  examples: [
    {
      run: "foyer budget add Internet --kind expense --amount 39.90 --due 2026-12-10",
      answer: `01a221a3-fd21-7b94-9d0e-58c3f6a17e42  ▸ Internet · 39.90 every month · next Thu 2026-12-10

What a month comes to. Amounts are in EUR.
In 2400 · Out 1182.40 · Left 1217.60

Added “Internet” to the Budget.
Take it back with foyer history undo 01a221a3-fd24-7e15-8b72-c49a0d6f3518`,
    },
    {
      run: 'foyer budget add "Music lessons" --kind expense --amount 25 --every week --by-hand --draft 01a221a3-e997-7b25-8c07-6e94d1a3f50b',
      answer: `01a221a3-fd21-7b94-9d0e-58c3f6a17e42  - [ ] Music lessons · 25 every week, 108.33 a month · next Fri 2027-01-01 · the draft adds it

What a month comes to with the draft “Pay the card off sooner”, which now makes 3 changes. Amounts are in EUR.
In 2400 · Out 1388.33 (1142.50 as planned) · Left 1011.67 (1257.50 as planned)

Added “Music lessons” to the draft “Pay the card off sooner”.
Take it back with foyer history undo 01a221a3-fd24-7e15-8b72-c49a0d6f3518`,
    },
    {
      run: "foyer budget add Fun --heading --before 01a221a3-e98e-7a63-b8c9-e10f5d72364b",
      answer: `01a221a3-fd21-7b94-9d0e-58c3f6a17e42  ## Fun · 12.50 a month

What a month comes to. Amounts are in EUR.
In 2400 · Out 1142.50 · Left 1257.50

Added “Fun” to the Budget.
Take it back with foyer history undo 01a221a3-fd24-7e15-8b72-c49a0d6f3518`,
    },
    {
      run: "foyer budget add Magazine --after 01a221a3-e98e-7a63-b8c9-e10f5d72364b --amount 60 --every year --automatic --json",
      answer: `{
  "action": {
    "id": "01a221a3-fd21-7b94-9d0e-58c3f6a17e42",
    "at": "2026-12-02T09:30:00Z",
    "what": "Added “Magazine” to the Budget"
  },
  "row": {
    "item": {
      "id": "01a221a3-fd24-7e15-8b72-c49a0d6f3518",
      "title": "Magazine",
      "in": [
        {
          "id": "019ae0f4-6bfe-7946-8c31-e60a5f27b9d4",
          "title": "Budget"
        }
      ],
      "shared": true,
      "when": {
        "starts": "2027-01-01"
      },
      "repeat": {
        "rule": "FREQ=YEARLY",
        "words": "every year"
      },
      "occurrence": "2027-01-01",
      "budget": {
        "kind": "BUDGET_KIND_SUBSCRIPTION",
        "amount": "60",
        "monthly": "5"
      }
    },
    "monthly": "5"
  },
  "budget": {
    "currency": "EUR",
    "sums": {
      "income": "2400",
      "out": "1147.50",
      "left": "1252.50"
    }
  }
}`,
    },
  ],
  refusals: [
    {
      when: "It has no kind, or an amount or a day isn't written as one",
      whatToDo: "Do what the refusal says. Nothing was added.",
    },
    cannotHave,
    noDraft,
    notConnected,
    shareUsedUp,
  ],
  related: ["budget set", "budget draft create", "budget statement add"],
  async run(given, on) {
    const asked = {
      name: String(given.name),
      ...said({
        heading: given.heading === true ? true : undefined,
        ...valuesIn(given, "budget add"),
        ...besideIn(given, "budget add"),
        draftId: textIn(given, "draft"),
      }),
    } satisfies BudgetServiceAddRequestJson;
    const next = nextFor("budget add", given);
    const json = await act<BudgetServiceAddResponseJson>(on, "BudgetService/Add", asked, next);
    const now = sections(rowWords(json.row ?? {}), nowWords(json.budget));
    return { json, text: changeWords(now, json.action) };
  },
};

const set: Command = {
  name: "set",
  kind: "change",
  does: "Changes something in the plan or a draft, such as its amount or how often it comes.",
  takes: { name: "id", does: "The id of the item or the heading, as foyer budget show gives it." },
  options: [
    { name: "name", value: "name", does: "What to call it. It needs --was." },
    { name: "was", value: "name", does: "Its name when you read it, with --name." },
    kindOption,
    ...valueOptions.map((option) =>
      option.name === "every"
        ? { ...option, does: `${option.does} The amount stays unless you give a new one.` }
        : option,
    ),
    inDraft,
  ],
  examples: [
    {
      run: "foyer budget set 01a221a3-e98c-714e-8b72-f9a36c5d01e8 --amount 920 --draft 01a221a3-e997-7b25-8c07-6e94d1a3f50b",
      answer: `01a221a3-e98c-714e-8b72-f9a36c5d01e8  - [ ] Rent · 920 every month · holds more · next Sat 2026-12-05 · the draft changes it

What a month comes to with the draft “Pay the card off sooner”, which now makes 3 changes. Amounts are in EUR.
In 2400 · Out 1220 (1142.50 as planned) · Left 1180 (1257.50 as planned)

Changed “Rent” in the draft “Pay the card off sooner”.
Take it back with foyer history undo 01a221a3-fd21-7b94-9d0e-58c3f6a17e42`,
    },
    {
      run: "foyer budget set 01a221a3-e98e-7a63-b8c9-e10f5d72364b --every year --amount 120 --due 2027-01-15 --by-hand",
      answer: `01a221a3-e98e-7a63-b8c9-e10f5d72364b  - [ ] Films · 120 every year, 10 a month · next Fri 2027-01-15

What a month comes to. Amounts are in EUR.
In 2400 · Out 1140 · Left 1260

Changed “Films” in the Budget.
Take it back with foyer history undo 01a221a3-fd21-7b94-9d0e-58c3f6a17e42`,
    },
    {
      run: 'foyer budget set 01a221a3-e98e-7a63-b8c9-e10f5d72364b --name "Going out" --was Films --kind budget',
      answer: `01a221a3-e98e-7a63-b8c9-e10f5d72364b  ▸ Going out · 12.50 every month

What a month comes to. Amounts are in EUR.
In 2400 · Out 1142.50 · Left 1257.50

Changed “Films” in the Budget.
Take it back with foyer history undo 01a221a3-fd21-7b94-9d0e-58c3f6a17e42`,
    },
    {
      run: "foyer budget set 01a221a3-e98c-714e-8b72-f9a36c5d01e8 --automatic --json",
      answer: `{
  "action": {
    "id": "01a221a3-fd21-7b94-9d0e-58c3f6a17e42",
    "at": "2026-12-02T09:30:00Z",
    "what": "Changed “Rent” in the Budget"
  },
  "row": {
    "item": {
      "id": "01a221a3-e98c-714e-8b72-f9a36c5d01e8",
      "title": "Rent",
      "in": [
        {
          "id": "019ae0f4-6bfe-7946-8c31-e60a5f27b9d4",
          "title": "Budget"
        }
      ],
      "shared": true,
      "when": {
        "starts": "2026-12-05"
      },
      "repeat": {
        "rule": "FREQ=MONTHLY",
        "words": "every month"
      },
      "occurrence": "2026-12-05",
      "holdsMore": true,
      "budget": {
        "kind": "BUDGET_KIND_EXPENSE",
        "amount": "980",
        "monthly": "980"
      }
    },
    "monthly": "980"
  },
  "budget": {
    "currency": "EUR",
    "sums": {
      "income": "2400",
      "out": "1142.50",
      "left": "1257.50"
    }
  }
}`,
    },
  ],
  refusals: [
    notInBudget,
    { ...changedSinceRead, when: "It isn't called what --was says" },
    cannotHave,
    { when: "It's a heading, which only has a name", whatToDo: "Change what's under it." },
    noDraft,
    notConnected,
    shareUsedUp,
  ],
  related: ["budget move", "budget draft create", "budget statement add", "history undo"],
  async run(given, on) {
    const [name, was] = [textIn(given, "name"), textIn(given, "was")];
    if (name !== undefined && was === undefined) {
      throw mistyped("--name needs --was, with the name as you read it.", "budget set");
    }
    const asked = {
      id: String(given.id),
      ...said({ name, was, ...valuesIn(given, "budget set"), draftId: textIn(given, "draft") }),
    } satisfies BudgetServiceSetRequestJson;
    const next = nextFor("budget set", given);
    const json = await act<BudgetServiceSetResponseJson>(on, "BudgetService/Set", asked, next);
    const now = sections(rowWords(json.row ?? {}), nowWords(json.budget));
    return { json, text: changeWords(now, json.action) };
  },
};

const move: Command = {
  name: "move",
  kind: "change",
  does: "Moves something up or down in the Budget, or to another kind, and a heading with what's under it.",
  takes: {
    name: "id",
    does: "The id of the item or the heading, or several with spaces between them. They go one after another, in this order.",
    many: true,
  },
  options: [
    { ...kindOption, does: `The kind it goes to. ${kindOption.does}` },
    ...besideOptions,
    inDraft,
  ],
  examples: [
    {
      run: "foyer budget move 01a221a3-e98e-7a63-b8c9-e10f5d72364b --before 01a221a3-e98c-714e-8b72-f9a36c5d01e8",
      answer: `01a221a3-e98e-7a63-b8c9-e10f5d72364b  ▸ Films · 12.50 every month · next Sun 2026-12-20

What a month comes to. Amounts are in EUR.
In 2400 · Out 1142.50 · Left 1257.50

Moved “Films” in the Budget.
Take it back with foyer history undo 01a221a3-fd21-7b94-9d0e-58c3f6a17e42`,
    },
    {
      run: "foyer budget move 01a221a3-e98c-714e-8b72-f9a36c5d01e8 --after 01a221a3-e98e-7a63-b8c9-e10f5d72364b --json",
      answer: `{
  "action": {
    "id": "01a221a3-fd21-7b94-9d0e-58c3f6a17e42",
    "at": "2026-12-02T09:30:00Z",
    "what": "Moved “Rent” in the Budget"
  },
  "rows": [
    {
      "item": {
        "id": "01a221a3-e98c-714e-8b72-f9a36c5d01e8",
        "title": "Rent",
        "in": [
          {
            "id": "019ae0f4-6bfe-7946-8c31-e60a5f27b9d4",
            "title": "Budget"
          }
        ],
        "shared": true,
        "task": true,
        "when": {
          "starts": "2026-12-05"
        },
        "repeat": {
          "rule": "FREQ=MONTHLY",
          "words": "every month"
        },
        "occurrence": "2026-12-05",
        "holdsMore": true,
        "budget": {
          "kind": "BUDGET_KIND_SUBSCRIPTION",
          "amount": "980",
          "monthly": "980",
          "byHand": true
        }
      },
      "monthly": "980"
    }
  ],
  "budget": {
    "currency": "EUR",
    "sums": {
      "income": "2400",
      "out": "1142.50",
      "left": "1257.50"
    }
  }
}`,
    },
    {
      run: "foyer budget move 01a221a3-e98e-7a63-b8c9-e10f5d72364b --kind budget --draft 01a221a3-e999-7a47-b3e2-07d81f5c94a6",
      answer: `01a221a3-e98e-7a63-b8c9-e10f5d72364b  ▸ Films · 12.50 every month · the draft changes it

What a month comes to with the draft “Pay the card every week”, which now makes 2 changes. Amounts are in EUR.
In 2400 · Out 1165.83 (1142.50 as planned) · Left 1234.17 (1257.50 as planned)

Moved “Films” in the draft “Pay the card every week”.
Take it back with foyer history undo 01a221a3-fd21-7b94-9d0e-58c3f6a17e42`,
    },
  ],
  refusals: [notInBudget, noDraft, notConnected, shareUsedUp],
  related: ["budget set", "budget show", "history undo"],
  async run(given, on) {
    const kind = kindNamed(given.kind);
    const beside = besideIn(given, "budget move");
    if (kind === undefined && Object.keys(said(beside)).length === 0) {
      throw mistyped("Say where it goes with --kind, --before or --after.", "budget move");
    }
    const asked = {
      ids: idsIn(given),
      ...said({ kind, ...beside, draftId: textIn(given, "draft") }),
    } satisfies BudgetServiceMoveRequestJson;
    const next = nextFor("budget move", given);
    const json = await act<BudgetServiceMoveResponseJson>(on, "BudgetService/Move", asked, next);
    const rows = (json.rows ?? []).map(rowWords).join("\n");
    return { json, text: changeWords(sections(rows, nowWords(json.budget)), json.action) };
  },
};

const remove: Command = {
  name: "delete",
  kind: "change",
  does: "Deletes something from the plan or a draft with all that's written in it, or a heading without what's under it.",
  takes: {
    name: "id",
    does: "The id of the item or the heading, or several with spaces between them.",
    many: true,
  },
  options: [{ ...inDraft, does: "Has this open draft take it out, and leaves it in the plan." }],
  examples: [
    {
      run: "foyer budget delete 01a221a3-e98e-7a63-b8c9-e10f5d72364b --draft 01a221a3-e999-7a47-b3e2-07d81f5c94a6",
      answer: `What a month comes to with the draft “Pay the card every week”, which now makes 2 changes. Amounts are in EUR.
In 2400 · Out 1153.33 (1142.50 as planned) · Left 1246.67 (1257.50 as planned)

Deleted “Films” from the draft “Pay the card every week”.
Take it back with foyer history undo 01a221a3-fd21-7b94-9d0e-58c3f6a17e42`,
    },
    {
      run: "foyer budget delete 01a221a3-e98e-7a63-b8c9-e10f5d72364b --json",
      answer: `{
  "action": {
    "id": "01a221a3-fd21-7b94-9d0e-58c3f6a17e42",
    "at": "2026-12-02T09:30:00Z",
    "what": "Deleted “Films” from the Budget"
  },
  "budget": {
    "currency": "EUR",
    "sums": {
      "income": "2400",
      "out": "1130",
      "left": "1270"
    }
  }
}`,
    },
  ],
  refusals: [notInBudget, noDraft, notConnected, shareUsedUp],
  related: ["budget show", "budget draft revert", "history undo"],
  async run(given, on) {
    const asked = {
      ids: idsIn(given),
      ...said({ draftId: textIn(given, "draft") }),
    } satisfies BudgetServiceDeleteRequestJson;
    const next = nextFor("budget delete", given);
    const method = "BudgetService/Delete";
    const json = await act<BudgetServiceDeleteResponseJson>(on, method, asked, next);
    return { json, text: changeWords(nowWords(json.budget), json.action) };
  },
};

const statementAdd: Command = {
  name: "statement add",
  kind: "change",
  does: "Keeps what a debt owed on a day, or its rate from then on, as its lender says.",
  takes: { name: "id", does: "The debt's id, as foyer budget show --kind debt gives it." },
  options: [
    {
      name: "balance",
      value: "amount",
      does: "What was owed at the end of the day, with that day's payment taken off. It's what Foyer works out if left out.",
    },
    {
      name: "rate",
      value: "percent",
      does: "Its yearly rate from then on, as in 19.9. It's the same as before if left out.",
    },
    { name: "date", value: "day", does: "The day, as in 2026-12-01. It's today if left out." },
    {
      ...inDraft,
      does: `${inDraft.does} A draft holds one statement of each debt, and the last one counts.`,
    },
  ],
  examples: [
    {
      run: "foyer budget statement add 01a221a3-e98d-77f1-9d06-2ce84b7fa539 --balance 780 --date 2026-12-01",
      answer: `01a221a3-e98d-77f1-9d06-2ce84b7fa539  ▸ Credit card · 150 every month · next Tue 2026-12-15 · still owes 780, at 19.9% a year, paid off in 2027-05 with 42.75 more in interest
01a221a3-fd21-7b94-9d0e-58c3f6a17e42  Tue 2026-12-01: 780 · the same rate as before · added by Sam

What a month comes to. Amounts are in EUR.
In 2400 · Out 1142.50 · Left 1257.50

Added a statement to “Credit card” in the Budget.
Take it back with foyer history undo 01a221a3-fd24-7e15-8b72-c49a0d6f3518`,
    },
    {
      run: "foyer budget statement add 01a221a3-e98d-77f1-9d06-2ce84b7fa539 --rate 9.9 --draft 01a221a3-e997-7b25-8c07-6e94d1a3f50b",
      answer: `01a221a3-e98d-77f1-9d06-2ce84b7fa539  ▸ Credit card · 300 every month · next Tue 2026-12-15 · still owes 900, at 9.9% a year, paid off in 2027-03 with 15.14 more in interest · the draft changes it
                                      Wed 2026-12-02: 900 · 9.9% a year from then on · added by Sam

What a month comes to with the draft “Pay the card off sooner”, which now makes 2 changes. Amounts are in EUR.
In 2400 · Out 1280 (1142.50 as planned) · Left 1120 (1257.50 as planned)

Added a statement to “Credit card” in the draft “Pay the card off sooner”.
Take it back with foyer history undo 01a221a3-fd21-7b94-9d0e-58c3f6a17e42`,
    },
  ],
  refusals: [
    {
      when: "Nothing has that id, or it isn't a debt",
      whatToDo: "See the debts with foyer budget show --kind debt.",
    },
    {
      when: "The day is still to come, or it's the debt's first statement and has no --balance",
      whatToDo: "Do what the refusal says. Nothing was kept.",
    },
    noDraft,
    notConnected,
    shareUsedUp,
  ],
  related: ["budget statement list", "budget statement delete", "budget show"],
  async run(given, on) {
    const asked = {
      itemId: String(given.id),
      ...said({
        balance: textIn(given, "balance"),
        rate: textIn(given, "rate"),
        on: textIn(given, "date"),
        draftId: textIn(given, "draft"),
      }),
    } satisfies AddStatementRequestJson;
    const next = { ...nextFor("budget statement add", given), not_found: debtsShown(given) };
    const method = "BudgetService/AddStatement";
    const json = await act<AddStatementResponseJson>(on, method, asked, next);
    const { debt, statement, budget } = json;
    const now = [debt && rowWords(debt), statement && statementWords(statement)];
    return {
      json,
      text: changeWords(sections(now.filter(Boolean).join("\n"), nowWords(budget)), json.action),
    };
  },
};

const statementDelete: Command = {
  name: "statement delete",
  kind: "change",
  does: "Deletes a debt's statement, so what it owes is worked out from the one before.",
  takes: { name: "id", does: "The statement's id, as foyer budget statement list gives it." },
  options: [],
  examples: [
    {
      run: "foyer budget statement delete 01a221a3-e998-7f19-a5de-c8027b46e913",
      answer: `01a221a3-e98d-77f1-9d06-2ce84b7fa539  ▸ Credit card · 150 every month · next Tue 2026-12-15

What a month comes to. Amounts are in EUR.
In 2400 · Out 1142.50 · Left 1257.50

Deleted a statement of “Credit card”.
Take it back with foyer history undo 01a221a3-fd21-7b94-9d0e-58c3f6a17e42`,
    },
    {
      run: "foyer budget statement delete 01a221a3-e998-7f19-a5de-c8027b46e913 --json",
      answer: `{
  "action": {
    "id": "01a221a3-fd21-7b94-9d0e-58c3f6a17e42",
    "at": "2026-12-02T09:30:00Z",
    "what": "Deleted a statement of “Credit card”"
  },
  "debt": {
    "item": {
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
        "monthly": "150"
      }
    },
    "monthly": "150"
  },
  "budget": {
    "currency": "EUR",
    "sums": {
      "income": "2400",
      "out": "1142.50",
      "left": "1257.50"
    }
  }
}`,
    },
  ],
  refusals: [
    {
      when: "No statement has that id",
      whatToDo:
        "List them with foyer budget statement list. One that's only in a draft goes with foyer budget draft revert --statement.",
    },
    notConnected,
    shareUsedUp,
  ],
  related: ["budget statement list", "budget statement add", "history undo"],
  async run({ id }, on) {
    const asked = { id: String(id) } satisfies DeleteStatementRequestJson;
    const next = { not_found: "foyer budget statement list --help" };
    const method = "BudgetService/DeleteStatement";
    const json = await act<DeleteStatementResponseJson>(on, method, asked, next);
    const now = sections(json.debt && rowWords(json.debt), nowWords(json.budget));
    return { json, text: changeWords(now, json.action) };
  },
};

/** The commands that change the plan, or an open draft. */
export const budgetChanges: readonly Command[] = [add, set, move, remove];

/** The commands that change what a debt owes. */
export const statementChanges: readonly Command[] = [statementAdd, statementDelete];

function valuesIn(given: Given, path: string) {
  const often = textIn(given, "every");
  return {
    kind: kindNamed(given.kind),
    amount: textIn(given, "amount"),
    often: often === undefined ? undefined : oftenByName[often],
    due: textIn(given, "due"),
    byHand: eitherOf(given, "by-hand", "automatic", path),
  };
}

function besideIn(given: Given, path: string) {
  refuseBoth(given, "before", "after", path);
  return { before: textIn(given, "before"), after: textIn(given, "after") };
}

function whenLeftOut({ name }: Option): string {
  switch (name) {
    case "every":
      return " It's every month if left out.";
    case "due":
      return " It's the next first of a month if left out.";
    case "automatic":
      return " It is unless --by-hand is given.";
    default:
      return "";
  }
}

function debtsShown(given: Given): string {
  const draft = textIn(given, "draft");
  return `foyer budget show --kind debt${draft === undefined ? "" : ` --draft ${draft}`}`;
}

function nextFor(path: string, given: Given): Next {
  const help = `foyer ${path} --help`;
  return {
    not_found: given.draft === undefined ? "foyer budget show" : "foyer budget draft list",
    failed_precondition: help,
    invalid_argument: help,
  };
}
