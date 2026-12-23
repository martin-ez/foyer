import { fromBinary } from "@bufbuild/protobuf";
import { type Timestamp, timestampMs } from "@bufbuild/protobuf/wkt";
import {
  type BudgetKindName,
  budgetKindName,
  budgetRule,
  budgetSums,
  mergeRuns,
  paidOffBefore,
  readBlockMarkdown,
  workOutDebt,
} from "@foyer/shared";
import { budgetKindName as newKindName, readText } from "@foyer/shared/documents";
import { BudgetPlanSchema } from "@foyer/shared/gen/foyer/budget/v1/budget_pb";
import {
  type BudgetDraftChange,
  BudgetDraftChangeKind,
} from "@foyer/shared/gen/foyer/documents/v1/draft_pb";
import type { Item } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import type { Line } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import type { StoredItemFields, StoredLineFields } from "../draft-fields";
import { Check, type CheckResult } from "./check";
import type { Received } from "./received";
import type { TodaysDraftChange, TodaysHousehold } from "./today";

type PlanItem = {
  title: string;
  kind: BudgetKindName | null;
  amount: number;
  repeat: string;
  date: string;
  byHand: boolean;
  position: string;
};
type PlanLine = { words: string; parent: string; kind: BudgetKindName | null; position: string };
type Statement = {
  id: string;
  itemId: string;
  on: string;
  balance: number;
  rate: number | null;
  setAt: number;
};
type Plan = {
  items: Map<string, PlanItem>;
  lines: Map<string, PlanLine>;
  statements: Statement[];
};
type Change = {
  id: string;
  target: "item" | "line";
  does: "add" | "edit" | "remove";
  item: Partial<PlanItem>;
  line: Partial<PlanLine>;
  statement: Omit<Statement, "id" | "itemId" | "setAt"> | null;
};

/** Compares the Budget's plan, each draft laid over it, each earlier plan and each Debt, as each
 *  store has them, down to the cent. */
export function checkBudget(
  today: TodaysHousehold,
  received: readonly Received[],
  day: string,
): CheckResult {
  const check = new Check("The Budget matches");
  const budgetId = today.spaces.find(({ kind }) => kind === "budget")?.id ?? "";
  const before = planToday(today, budgetId);
  for (const store of received) {
    const after = planIn(store, budgetId);
    const compare = (a: Plan, b: Plan, name: string) =>
      comparePlans(check, { before: a, after: b, name, day, budgetId });
    check.expect(store.currency === today.currency, budgetId, "", "The currency is different.");
    compare(before, after, "The plan");
    for (const draft of today.drafts) {
      const now = store.drafts.get(draft.id);
      const closed = now?.closedAt ? timestampMs(now.closedAt) : null;
      const same = now?.name === draft.name && closed === draft.closed_at;
      check.expect(same, budgetId, draft.name, "This draft isn't as it was.");
      const changes = today.draftChanges.filter(({ draft_id }) => draft_id === draft.id);
      const changesNow = [...store.draftChanges.values()].filter(
        ({ draftId }) => draftId === draft.id,
      );
      compare(
        withDraft(before, changes.map(changeToday), day),
        withDraft(after, changesNow.map(changeNow), day),
        draft.name,
      );
    }
    for (const version of today.versions) {
      const now = store.versions.get(version.id);
      const same =
        now?.draftName === version.draft_name &&
        now.madeBy === version.made_by &&
        ms(now.madeAt) === version.made_at;
      check.expect(same, budgetId, version.draft_name, "This earlier plan isn't as it was.");
      const plan = now?.plan;
      const items = (plan?.items ?? []).map((item) => [item.id, itemNow(item)] as const);
      const lines = (plan?.lines ?? []).map((line) => [line.id, lineNow(line, budgetId)] as const);
      const statements = (plan?.statements ?? []).map(statementNow);
      compare(
        planBefore(version.plan),
        { items: new Map(items), lines: new Map(lines), statements },
        version.draft_name,
      );
    }
  }
  return check.result;
}

function comparePlans(
  check: Check,
  given: { before: Plan; after: Plan; name: string; day: string; budgetId: string },
): void {
  const { before, after, name, day, budgetId } = given;
  const expect = (holds: boolean, words: string, detail: string) =>
    check.expect(holds, budgetId, words, `${name}: ${detail}`);
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  for (const id of new Set([...before.items.keys(), ...after.items.keys()])) {
    const [was, is] = [before.items.get(id), after.items.get(id)];
    expect(same(was, is), was?.title ?? is?.title ?? "", "this item isn't as it was.");
  }
  for (const id of new Set([...before.lines.keys(), ...after.lines.keys()])) {
    const [was, is] = [before.lines.get(id), after.lines.get(id)];
    expect(same(was, is), "", "a line isn't as it was.");
  }
  expect(same(sumsOf(before, day), sumsOf(after, day)), "", "its sums are different.");
  for (const [id, item] of before.items) {
    if (item.kind !== "debt") continue;
    const is = after.items.get(id);
    const worked = is && workOutDebt(is, statementsOf(after, id), day);
    const matches = same(workOutDebt(item, statementsOf(before, id), day), worked);
    expect(matches, item.title, "what's left of this Debt is different.");
  }
}

function sumsOf(plan: Plan, day: string) {
  return budgetSums(
    [...plan.items].flatMap(([id, item]) => {
      const { kind, amount, repeat } = item;
      if (kind === null) return [];
      const paidOff = kind === "debt" && paidOffBefore(item, statementsOf(plan, id), day);
      return [{ budgetKind: kind, amount, repeat, paidOff }];
    }),
  );
}

function statementsOf(plan: Plan, itemId: string) {
  return plan.statements
    .filter((statement) => statement.itemId === itemId)
    .map(({ rate, ...statement }) => ({ ...statement, rate: rate ?? undefined }));
}

function withDraft(plan: Plan, changes: readonly Change[], day: string): Plan {
  const [items, lines] = [new Map(plan.items), new Map(plan.lines)];
  const statements = [...plan.statements];
  for (const { id, target, does, item, line, statement } of changes) {
    if (target === "item") {
      const was = items.get(id);
      if (does === "remove") items.delete(id);
      else if (was || does === "add") items.set(id, { ...(was ?? noItem), ...item });
      const setAt = Date.parse(`${day}T00:00Z`);
      if (statement) statements.push({ id: `${id} draft`, itemId: id, ...statement, setAt });
    } else {
      const was = lines.get(id);
      if (does === "remove") lines.delete(id);
      else if (was || does === "add") lines.set(id, { ...(was ?? noLine), ...line });
    }
  }
  return { items, lines, statements };
}

const noItem: PlanItem = {
  ...{ title: "", kind: null, amount: 0, repeat: "", date: "", byHand: false, position: "" },
};
const noLine: PlanLine = { words: "", parent: "", kind: null, position: "" };

function planToday(today: TodaysHousehold, budgetId: string): Plan {
  const items = today.items.flatMap((item) =>
    item.kind !== "budget"
      ? []
      : [
          [
            item.id,
            {
              title: item.title,
              kind: item.budget_kind,
              amount: item.amount ?? 0,
              repeat: item.repeat ?? budgetRule,
              date: item.date ?? "",
              byHand: item.paid_by_hand !== 0,
              position: item.position,
            },
          ] as const,
        ],
  );
  const lines = today.lines
    .filter((line) => line.space_id === budgetId)
    .map(
      (line) =>
        [
          line.id,
          {
            words: wordsToday(line.markdown),
            parent: line.parent_id ?? "",
            kind: line.budget_kind,
            position: line.position,
          },
        ] as const,
    );
  const statements = today.statements.map(({ id, item_id, day, balance, rate, set_at }) => ({
    ...{ id, itemId: item_id, on: day, balance, rate, setAt: set_at },
  }));
  return { items: new Map(items), lines: new Map(lines), statements };
}

function planBefore(plan: ArrayBuffer): Plan {
  const { items, lines, statements } = fromBinary(BudgetPlanSchema, new Uint8Array(plan));
  return {
    items: new Map(
      items.map((item) => [
        item.id,
        {
          title: item.title,
          kind: budgetKindName(item.budgetKind),
          amount: Number(item.amount),
          repeat: item.repeat || budgetRule,
          date: item.date,
          byHand: item.paidByHand,
          position: item.position,
        },
      ]),
    ),
    lines: new Map(
      lines.map((line) => [
        line.id,
        {
          words: wordsToday(line.markdown),
          parent: line.parentId,
          kind: budgetKindName(line.budgetKind),
          position: line.position,
        },
      ]),
    ),
    statements: statements.map(({ id, itemId, on, balance, rate, setAt }) => ({
      ...{ id, itemId, on, balance: Number(balance), rate: rate ?? null, setAt: ms(setAt) },
    })),
  };
}

function changeToday(change: TodaysDraftChange): Change {
  const { target_id: id, target, change: does } = change;
  const blank = { id, target, does, item: {}, line: {}, statement: null };
  if (does === "remove") return blank;
  if (target === "line") {
    const { markdown, position, parent_id, budget_kind }: StoredLineFields = JSON.parse(
      change.fields,
    );
    const line: Partial<PlanLine> = {
      ...(markdown === undefined ? {} : { words: wordsToday(markdown) }),
      ...(position === undefined ? {} : { position }),
      ...(does === "add" ? { parent: parent_id ?? "", kind: budget_kind ?? null } : {}),
    };
    return { ...blank, line };
  }
  const stored: StoredItemFields = JSON.parse(change.fields);
  const { title, budget_kind, amount, repeat, date, paid_by_hand, position, statement } = stored;
  const item: Partial<PlanItem> = {
    ...(title === undefined ? {} : { title }),
    ...(budget_kind === undefined ? {} : { kind: budget_kind }),
    ...(amount === undefined ? {} : { amount }),
    ...(repeat === undefined ? {} : { repeat }),
    ...(date === undefined ? {} : { date }),
    ...(paid_by_hand === undefined ? {} : { byHand: paid_by_hand }),
    ...(position === undefined ? {} : { position }),
  };
  return {
    ...blank,
    item,
    statement: statement ? { ...statement, rate: statement.rate ?? null } : null,
  };
}

function planIn(store: Received, budgetId: string): Plan {
  const items = [...store.items.values()].filter(
    (item) => item.spaceId === budgetId && item.id !== budgetId,
  );
  const lines = [...store.lines.values()].filter((line) => line.spaceId === budgetId);
  return {
    items: new Map(items.map((item) => [item.id, itemNow(item)])),
    lines: new Map(lines.map((line) => [line.id, lineNow(line, budgetId)])),
    statements: [...store.statements.values()].map(statementNow),
  };
}

function itemNow({ title, budget, repeat, when, task, position }: Item): PlanItem {
  return {
    title,
    kind: budget ? newKindName(budget.kind) : null,
    amount: Number(budget?.amount ?? 0n),
    repeat,
    date: when?.starts ?? "",
    byHand: task,
    position,
  };
}

function lineNow({ text, parentId, budgetKind, position }: Line, budgetId: string): PlanLine {
  const parent = parentId === budgetId ? "" : parentId;
  return { words: wordsNow(text), parent, kind: newKindName(budgetKind), position };
}

function statementNow(statement: {
  id: string;
  itemId: string;
  on: string;
  balance: bigint;
  rate?: number | undefined;
  setAt?: Timestamp | undefined;
}): Statement {
  const { id, itemId, on, balance, rate, setAt } = statement;
  return { id, itemId, on, balance: Number(balance), rate: rate ?? null, setAt: ms(setAt) };
}

function changeNow({ targetId, change, target }: BudgetDraftChange): Change {
  const does =
    change === BudgetDraftChangeKind.ADD
      ? "add"
      : change === BudgetDraftChangeKind.EDIT
        ? "edit"
        : "remove";
  const of = target.case === "line" ? "line" : "item";
  const blank: Change = { id: targetId, target: of, does, item: {}, line: {}, statement: null };
  if (does === "remove" || target.case === undefined) return blank;
  if (target.case === "line") {
    const { text, position, parentId, budgetKind } = target.value;
    const line: Partial<PlanLine> = {
      ...(text === undefined ? {} : { words: wordsNow(text) }),
      ...(position === undefined ? {} : { position }),
      ...(does === "add" ? { parent: parentId, kind: newKindName(budgetKind) } : {}),
    };
    return { ...blank, line };
  }
  const { title, kind, amount, repeat, due, task, position, statement } = target.value;
  const item: Partial<PlanItem> = {
    ...(title === undefined ? {} : { title }),
    ...(kind === undefined ? {} : { kind: newKindName(kind) }),
    ...(amount === undefined ? {} : { amount: Number(amount) }),
    ...(repeat === undefined ? {} : { repeat }),
    ...(due === undefined ? {} : { date: due }),
    ...(task === undefined ? {} : { byHand: task }),
    ...(position === undefined ? {} : { position }),
  };
  const { on, balance, rate } = statement ?? {};
  return {
    ...blank,
    item,
    statement: on === undefined ? null : { on, balance: Number(balance ?? 0n), rate: rate ?? null },
  };
}

function wordsToday(markdown: string): string {
  return JSON.stringify(mergeRuns(readBlockMarkdown(markdown).runs));
}

function wordsNow(text: string): string {
  const runs = readText(text).map(({ text: words, bold, italic }) => ({
    text: words,
    bold,
    italic,
  }));
  return JSON.stringify(mergeRuns(runs));
}

function ms(at: Timestamp | undefined): number {
  return at ? timestampMs(at) : 0;
}
