import type {
  ApplyDraftRequestJson,
  ApplyDraftResponseJson,
  CreateDraftRequestJson,
  CreateDraftResponseJson,
  DiscardDraftRequestJson,
  DiscardDraftResponseJson,
  RenameDraftRequestJson,
  RenameDraftResponseJson,
  RevertDraftChangeRequestJson,
  RevertDraftChangeResponseJson,
} from "@foyer/shared/gen/foyer/api/v1/budget_pb";
import { act, changeWords } from "./changing.ts";
import type { Command, Taken } from "./command.ts";
import { draftWords, nowWords, planWords, rowWords } from "./describe-budget.ts";
import { sections, titled } from "./describe-items.ts";
import { mistyped, said, textIn } from "./options.ts";
import { noDraft, notConnected, shareUsedUp } from "./refusals.ts";

const taken: Taken = {
  name: "id",
  does: "The draft's id, as foyer budget draft list gives it.",
};

const create: Command = {
  name: "draft create",
  kind: "change",
  does: "Starts a draft, which everyone in the household sees and which leaves the plan as it is.",
  takes: { name: "name", does: "What to call it, in one line.", many: true },
  options: [
    {
      name: "from",
      value: "plan",
      does: "The id of an earlier plan, as foyer budget plan list gives it. The draft then puts that plan back.",
    },
  ],
  examples: [
    {
      run: 'foyer budget draft create "A cheaper month"',
      answer: `01a221a3-fd21-7b94-9d0e-58c3f6a17e42  ▸ A cheaper month · 0 changes · made by Sam on Wed 2026-12-02, 09:30 UTC

What a month comes to with the draft “A cheaper month”, which changes nothing yet. Amounts are in EUR.
In 2400 · Out 1142.50 · Left 1257.50

Started the draft “A cheaper month”. Seen by everyone in the household.
Take it back with foyer history undo 01a221a3-fd24-7e15-8b72-c49a0d6f3518`,
    },
    {
      run: "foyer budget draft create Back to before --from 01a221a3-ea04-70e9-8b56-d3f17c2a9e40",
      answer: `01a221a3-fd21-7b94-9d0e-58c3f6a17e42  ▸ Back to before · 1 change · made by Sam on Wed 2026-12-02, 09:30 UTC

What a month comes to with the draft “Back to before”, which now makes 1 change. Amounts are in EUR.
In 2400 · Out 1112.50 (1142.50 as planned) · Left 1287.50 (1257.50 as planned)

Started the draft “Back to before”. Seen by everyone in the household.
Take it back with foyer history undo 01a221a3-fd24-7e15-8b72-c49a0d6f3518`,
    },
  ],
  refusals: [
    {
      when: "The name is empty or too long, or no earlier plan has that id",
      whatToDo: "Do what the refusal says. No draft was started.",
    },
    notConnected,
    shareUsedUp,
  ],
  related: ["budget set", "budget add", "budget draft show", "budget plan list"],
  async run(given, on) {
    const asked = {
      name: String(given.name),
      ...said({ planId: textIn(given, "from") }),
    } satisfies CreateDraftRequestJson;
    const json = await act<CreateDraftResponseJson>(on, "BudgetService/CreateDraft", asked, {
      not_found: "foyer budget plan list",
      invalid_argument: "foyer budget draft create --help",
    });
    const { draft = {} } = json.budget ?? {};
    return {
      json,
      text: changeWords(sections(draftWords(draft), nowWords(json.budget)), json.action, {
        shared: true,
      }),
    };
  },
};

const rename: Command = {
  name: "draft rename",
  kind: "change",
  does: "Renames an open draft.",
  takes: taken,
  options: [{ name: "name", value: "name", does: "What to call it, in one line." }],
  examples: [
    {
      run: 'foyer budget draft rename 01a221a3-e997-7b25-8c07-6e94d1a3f50b --name "No more films"',
      answer: `01a221a3-e997-7b25-8c07-6e94d1a3f50b  ▸ No more films · 2 changes · made by Alex on Sat 2026-11-28, 10:12 UTC

Renamed the draft “Pay the card off sooner” to “No more films”.
Take it back with foyer history undo 01a221a3-fd21-7b94-9d0e-58c3f6a17e42`,
    },
    {
      run: "foyer budget draft rename 01a221a3-e999-7a47-b3e2-07d81f5c94a6 --name Weekly --json",
      answer: `{
  "action": {
    "id": "01a221a3-fd21-7b94-9d0e-58c3f6a17e42",
    "at": "2026-12-02T09:30:00Z",
    "what": "Renamed the draft “Pay the card every week” to “Weekly”"
  },
  "draft": {
    "id": "01a221a3-e999-7a47-b3e2-07d81f5c94a6",
    "name": "Weekly",
    "madeBy": "Alex",
    "madeAt": "2026-11-28T10:12:00Z",
    "changes": 1
  }
}`,
    },
  ],
  refusals: [noDraft, notConnected, shareUsedUp],
  related: ["budget draft list", "budget draft show"],
  async run(given, on) {
    const name = textIn(given, "name");
    if (name === undefined)
      throw mistyped("Say what to call it with --name.", "budget draft rename");
    const asked = { id: String(given.id), name } satisfies RenameDraftRequestJson;
    const json = await act<RenameDraftResponseJson>(on, "BudgetService/RenameDraft", asked, {
      not_found: "foyer budget draft list",
      invalid_argument: "foyer budget draft rename --help",
    });
    return { json, text: changeWords(draftWords(json.draft ?? {}), json.action) };
  },
};

const revert: Command = {
  name: "draft revert",
  kind: "change",
  does: "Takes one change out of an open draft, so that the plan's own stays.",
  takes: taken,
  options: [
    {
      name: "change",
      value: "id",
      does: "The id of what the draft adds, changes or removes, as foyer budget draft show gives it.",
    },
    {
      name: "statement",
      does: "Takes out only the statement that the draft adds to that debt.",
    },
  ],
  examples: [
    {
      run: "foyer budget draft revert 01a221a3-e997-7b25-8c07-6e94d1a3f50b --change 01a221a3-e98e-7a63-b8c9-e10f5d72364b",
      answer: `01a221a3-e98e-7a63-b8c9-e10f5d72364b  ▸ Films · 12.50 every month · next Sun 2026-12-20

What a month comes to with the draft “Pay the card off sooner”, which now makes 1 change. Amounts are in EUR.
In 2400 · Out 1292.50 (1142.50 as planned) · Left 1107.50 (1257.50 as planned)

Took the change to “Films” out of the draft “Pay the card off sooner”.
Take it back with foyer history undo 01a221a3-fd21-7b94-9d0e-58c3f6a17e42`,
    },
    {
      run: "foyer budget draft revert 01a221a3-e999-7a47-b3e2-07d81f5c94a6 --change 01a221a3-e98d-77f1-9d06-2ce84b7fa539 --statement",
      answer: `01a221a3-e98d-77f1-9d06-2ce84b7fa539  ▸ Credit card · 40 every week, 173.33 a month · next Tue 2026-12-15 · still owes 826.74, at 19.9% a year, paid off in 2027-05 with 36.19 more in interest · the draft changes it

What a month comes to with the draft “Pay the card every week”, which now makes 1 change. Amounts are in EUR.
In 2400 · Out 1165.83 (1142.50 as planned) · Left 1234.17 (1257.50 as planned)

Took the statement of “Credit card” out of the draft “Pay the card every week”.
Take it back with foyer history undo 01a221a3-fd21-7b94-9d0e-58c3f6a17e42`,
    },
  ],
  refusals: [
    noDraft,
    {
      when: "The draft does nothing to what has that id, or adds no statement to it",
      whatToDo: "See what it changes with foyer budget draft show.",
    },
    notConnected,
    shareUsedUp,
  ],
  related: ["budget draft show", "budget draft discard", "history undo"],
  async run(given, on) {
    const targetId = textIn(given, "change");
    if (targetId === undefined) {
      throw mistyped("Say which change with --change.", "budget draft revert");
    }
    const asked = {
      id: String(given.id),
      targetId,
      ...said({ onlyStatement: given.statement === true ? true : undefined }),
    } satisfies RevertDraftChangeRequestJson;
    const method = "BudgetService/RevertDraftChange";
    const json = await act<RevertDraftChangeResponseJson>(on, method, asked, {
      not_found: "foyer budget draft show --help",
    });
    const now = json.row && rowWords(json.row);
    return { json, text: changeWords(sections(now, nowWords(json.budget)), json.action) };
  },
};

const apply: Command = {
  name: "draft apply",
  kind: "change",
  does: "Makes an open draft the plan for everyone, and keeps the plan before it.",
  takes: taken,
  options: [],
  examples: [
    {
      run: "foyer budget draft apply 01a221a3-e997-7b25-8c07-6e94d1a3f50b",
      answer: `What a month comes to. Amounts are in EUR.
In 2400 · Out 1280 · Left 1120

The plan before is kept
01a221a3-fd21-7b94-9d0e-58c3f6a17e42  ▸ The plan until Wed 2026-12-02, 09:30 UTC, when Sam made “Pay the card off sooner” the plan

Made the draft “Pay the card off sooner” the plan.
Take it back with foyer history undo 01a221a3-fd24-7e15-8b72-c49a0d6f3518`,
    },
    {
      run: "foyer budget draft apply 01a221a3-e999-7a47-b3e2-07d81f5c94a6 --json",
      answer: `{
  "action": {
    "id": "01a221a3-fd21-7b94-9d0e-58c3f6a17e42",
    "at": "2026-12-02T09:30:00Z",
    "what": "Made the draft “Pay the card every week” the plan"
  },
  "budget": {
    "currency": "EUR",
    "sums": {
      "income": "2400",
      "out": "1165.83",
      "left": "1234.17"
    }
  },
  "before": {
    "id": "01a221a3-fd24-7e15-8b72-c49a0d6f3518",
    "untilDraft": "Pay the card every week",
    "until": "2026-12-02T09:30:00Z",
    "changedBy": "Sam"
  }
}`,
    },
  ],
  refusals: [
    noDraft,
    {
      when: "The draft changes nothing",
      whatToDo: "Change something in it first, or throw it away with foyer budget draft discard.",
    },
    notConnected,
    shareUsedUp,
  ],
  related: ["budget draft show", "budget plan list", "history undo"],
  async run({ id }, on) {
    const asked = { id: String(id) } satisfies ApplyDraftRequestJson;
    const json = await act<ApplyDraftResponseJson>(on, "BudgetService/ApplyDraft", asked, {
      not_found: "foyer budget draft list",
      failed_precondition: `foyer budget draft show ${id}`,
    });
    const before = json.before && titled("The plan before is kept", [planWords(json.before)]);
    return { json, text: changeWords(sections(nowWords(json.budget), before), json.action) };
  },
};

const discard: Command = {
  name: "draft discard",
  kind: "change",
  does: "Throws an open draft away for everyone, whoever made it, and leaves the plan as it is.",
  takes: taken,
  options: [],
  examples: [
    {
      run: "foyer budget draft discard 01a221a3-e999-7a47-b3e2-07d81f5c94a6",
      answer: `Threw away the draft “Pay the card every week”.
Take it back with foyer history undo 01a221a3-fd21-7b94-9d0e-58c3f6a17e42`,
    },
    {
      run: "foyer budget draft discard 01a221a3-e997-7b25-8c07-6e94d1a3f50b --json",
      answer: `{
  "action": {
    "id": "01a221a3-fd21-7b94-9d0e-58c3f6a17e42",
    "at": "2026-12-02T09:30:00Z",
    "what": "Threw away the draft “Pay the card off sooner”"
  }
}`,
    },
  ],
  refusals: [noDraft, notConnected, shareUsedUp],
  related: ["budget draft list", "history undo"],
  async run({ id }, on) {
    const asked = { id: String(id) } satisfies DiscardDraftRequestJson;
    const json = await act<DiscardDraftResponseJson>(on, "BudgetService/DiscardDraft", asked, {
      not_found: "foyer budget draft list",
    });
    return { json, text: changeWords("", json.action) };
  },
};

/** The commands that make and change drafts of the Budget. */
export const draftChanges: readonly Command[] = [create, rename, revert, apply, discard];
