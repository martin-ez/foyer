import type { MessageInitShape } from "@bufbuild/protobuf";
import { timestampMs } from "@bufbuild/protobuf/wkt";
import { Code } from "@connectrpc/connect";
import {
  addDays,
  addMonths,
  amountDecimal,
  type BudgetReading,
  type DocumentRow,
  type DraftMark as Drafted,
  dayIn,
  documentRows,
  dueBetween,
  everyBudgetKind,
  type LaidDraft,
  layDraft,
  openDrafts,
  placeInBudget,
  readBudget,
} from "@foyer/shared";
import {
  type BudgetRowSchema,
  type BudgetSchema,
  type BudgetService,
  type DraftChangeSchema,
  DraftMark,
  type DraftSchema,
  type EarlierPlanSchema,
} from "@foyer/shared/gen/foyer/api/v1/budget_pb";
import { BudgetKind } from "@foyer/shared/gen/foyer/api/v1/document_pb";
import {
  type DebtStatement,
  BudgetKind as StoredBudgetKind,
} from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import type {
  BudgetDraft,
  BudgetDraftChange,
  BudgetVersion,
} from "@foyer/shared/gen/foyer/documents/v1/draft_pb";
import type { BudgetHeld, MemberView } from "../member-view";
import { type Answers, CallRefusal } from "./answering";
import { checkDay } from "./asked-dates";
import {
  budgetKinds,
  describeDated,
  describeItem,
  describeLine,
  describePlace,
  describeRow,
  ratePercent,
} from "./describing";
import { itemWith } from "./finding";

/** How the household answers `BudgetService`. */
export const budgetAnswers: Answers<typeof BudgetService> = {
  get({ kind, draftId }, { view }) {
    if (draftId === "") return { budget: describeBudget(view, readPlan(view), { kind }) };
    const { draft, laid, drafted, reading } = openWith(view, draftId);
    return {
      budget: describeBudget(drafted, reading, { kind, marks: laid.marks }),
      draft: describeDraft(view, draft, laid),
      planned: sumsOf(view, readPlan(view)),
    };
  },

  listDue({ from: first, to: last, kind }, { view }) {
    const { from, to } = daysAsked(first || view.clock.today, last);
    const { dates, sum } = dueBetween(
      view.inside(view.budget.id),
      view.read("debtStatement"),
      view.clock,
      { from, to, kind: everyBudgetKind.find((each) => budgetKinds[each] === kind) },
    );
    return {
      ...{ from, to },
      currency: view.currency,
      dates: dates.map((date) => ({ item: describeDated(view, date), paidOff: date.isPaidOff })),
      sum: amountDecimal(sum, view.currency),
    };
  },

  listStatements({ itemId }, { view }) {
    const debt = itemWith(view, itemId);
    if (debt.budget?.kind !== StoredBudgetKind.DEBT) {
      throw new CallRefusal(Code.FailedPrecondition, "This isn't a debt, so it has no statements.");
    }
    return {
      debt: describeItem(view, debt),
      currency: view.currency,
      statements: view
        .statementsOf(itemId)
        .sort(bySetting)
        .map(({ id, on, balance, rate, setBy }) => ({
          ...{ id, on },
          balance: amountDecimal(balance, view.currency),
          rate: rate === undefined ? "" : ratePercent(rate),
          setBy: view.nameOf(setBy),
        })),
    };
  },

  listDrafts(_, { view }) {
    const changes = view.read("budgetDraftChange");
    return {
      drafts: openDrafts(view.read("budgetDraft")).map((draft) =>
        describeDraft(view, draft, lay(view, draft.id, changes)),
      ),
    };
  },

  getDraft({ id }, { view }) {
    const { draft, laid, drafted, reading } = openWith(view, id);
    return {
      draft: describeDraft(view, draft, laid),
      currency: view.currency,
      sums: sumsOf(view, reading),
      planned: sumsOf(view, readPlan(view)),
      changes: changesIn(view, drafted, laid, reading),
    };
  },

  listPlans(_, { view }) {
    const versions = view.read("budgetVersion").sort((one, other) => madeAt(other) - madeAt(one));
    return { plans: versions.map((version) => describePlan(view, version)) };
  },

  getPlan({ id }, { view }) {
    const [version] = view.read("budgetVersion", "budget_versions.id = ?2", id);
    if (!version?.plan) {
      throw new CallRefusal(Code.NotFound, `There's no earlier plan with the id “${id}”.`);
    }
    const lastDay = dayIn(madeAt(version), view.clock.timeZone);
    const then = view.withBudget(version.plan, lastDay);
    return {
      plan: describePlan(view, version),
      budget: describeBudget(then, readPlan(then), {}),
    };
  },
};

type Row = MessageInitShape<typeof BudgetRowSchema>;

type Marks = LaidDraft["marks"];

const marksOf: Record<Drafted, DraftMark> = {
  added: DraftMark.ADDED,
  changed: DraftMark.CHANGED,
  removed: DraftMark.REMOVED,
};

function daysAsked(from: string, last: string): { from: string; to: string } {
  for (const day of [from, last]) if (day !== "") checkDay(day);
  const to = last || addDays(from, 14);
  if (to < from) {
    throw new CallRefusal(
      Code.InvalidArgument,
      `The last day, ${to}, is before the first, ${from}.`,
    );
  }
  if (to > addMonths(from, 12)) {
    throw new CallRefusal(
      Code.InvalidArgument,
      `From ${from} to ${to} is more than a year. Ask for a year or less at a time.`,
    );
  }
  return { from, to };
}

function readPlan(view: MemberView): BudgetReading {
  return readBudget(view.budget.id, view.budgetHeld, view.clock.today);
}

function lay(view: MemberView, draftId: string, changes: BudgetDraftChange[]): LaidDraft {
  return layDraft(view.budget.id, view.budgetHeld, draftId, changes, view.clock.today);
}

function openWith(view: MemberView, draftId: string) {
  const [draft] = openDrafts(view.read("budgetDraft", "budget_drafts.id = ?2", draftId));
  if (!draft) {
    throw new CallRefusal(Code.NotFound, `There's no open draft with the id “${draftId}”.`);
  }
  const changes = view.read("budgetDraftChange", "budget_draft_changes.draft_id = ?2", draftId);
  const laid = lay(view, draftId, changes);
  const drafted = view.withBudget(laid);
  const removed = new Set([...laid.marks].flatMap(([id, mark]) => (mark === "removed" ? id : [])));
  const reading = readBudget(view.budget.id, laid, view.clock.today, removed);
  return { draft, laid, drafted, reading };
}

function describeBudget(
  view: MemberView,
  reading: BudgetReading,
  { kind = BudgetKind.UNSPECIFIED, marks = new Map() }: { kind?: BudgetKind; marks?: Marks },
): MessageInitShape<typeof BudgetSchema> {
  const cash = (amount: number) => amountDecimal(amount, view.currency);
  const sections = reading.sections.map((section) => ({
    kind: budgetKinds[section.kind],
    monthly: cash(section.sum),
    rows: section.rows.map((row): Row => {
      const mark = marks.get(row.id);
      return {
        row:
          row.is === "item"
            ? { case: "item", value: describeItem(view, row.item) }
            : { case: "heading", value: describeLine(view, row.line) },
        monthly: cash(monthlyOf(reading, row)),
        ...(mark ? { mark: marksOf[mark] } : {}),
      };
    }),
  }));
  return {
    on: view.clock.today,
    currency: view.currency,
    sums: sumsOf(view, reading),
    sections: sections.filter((section) => !kind || section.kind === kind),
  };
}

function monthlyOf(reading: BudgetReading, row: DocumentRow): number {
  const own = (id: string) => reading.monthly.get(id) ?? 0;
  if (row.is === "item") return own(row.id);
  const { rows = [] } = placeInBudget(reading, row.id) ?? {};
  return rows.reduce((sum, { id }) => sum + own(id), 0);
}

function sumsOf(view: MemberView, { income, out }: BudgetReading) {
  const cash = (amount: number) => amountDecimal(amount, view.currency);
  return { income: cash(income), out: cash(out), left: cash(income - out) };
}

function describeDraft(
  view: MemberView,
  { id, name, madeBy, madeAt }: BudgetDraft,
  { changes, dropped }: LaidDraft,
): MessageInitShape<typeof DraftSchema> {
  return {
    ...{ id, name, changes, dropped },
    madeBy: view.nameOf(madeBy),
    ...(madeAt ? { madeAt } : {}),
  };
}

function changesIn(
  view: MemberView,
  drafted: MemberView,
  { items, lines, marks }: LaidDraft,
  reading: BudgetReading,
): MessageInitShape<typeof DraftChangeSchema>[] {
  const top = reading.sections.flatMap(({ rows }) => rows);
  const linesIn = (id: string) => documentRows(id, [], lines);
  const planned = rowsHeld(view.budgetHeld);
  return top.flatMap((row) => {
    const inside = row.is === "item" && marks.get(row.id) !== "added" ? linesIn(row.id) : [];
    return [row, ...inside].flatMap((each) => {
      const mark = marks.get(each.id);
      if (!mark) return [];
      const was = mark === "changed" ? planned.get(each.id) : undefined;
      const holder = each === row ? undefined : items.find(({ id }) => id === row.id);
      return [
        {
          mark: marksOf[mark],
          now: describeRow(drafted, each),
          ...(was ? { planned: describeRow(view, was) } : {}),
          ...(holder ? { in: describePlace(holder) } : {}),
          lines:
            mark === "added" && each.is === "item"
              ? linesIn(each.id).flatMap((line) =>
                  line.is === "line" ? describeLine(drafted, line.line) : [],
                )
              : [],
        },
      ];
    });
  });
}

function rowsHeld({ items, lines }: BudgetHeld): Map<string, DocumentRow> {
  const rows: DocumentRow[] = [
    ...items.map((item) => ({ is: "item" as const, id: item.id, position: item.position, item })),
    ...lines.map((line) => ({ is: "line" as const, id: line.id, position: line.position, line })),
  ];
  return new Map(rows.map((row) => [row.id, row]));
}

function describePlan(
  view: MemberView,
  version: BudgetVersion,
): MessageInitShape<typeof EarlierPlanSchema> {
  return {
    id: version.id,
    untilDraft: version.draftName,
    ...(version.madeAt ? { until: version.madeAt } : {}),
    changedBy: view.nameOf(version.madeBy),
  };
}

function madeAt({ madeAt }: BudgetVersion): number {
  return madeAt ? timestampMs(madeAt) : 0;
}

function bySetting(one: DebtStatement, other: DebtStatement): number {
  const setAt = (statement: DebtStatement) => (statement.setAt ? timestampMs(statement.setAt) : 0);
  if (one.on !== other.on) return one.on < other.on ? 1 : -1;
  return setAt(other) - setAt(one) || (one.id < other.id ? 1 : -1);
}
