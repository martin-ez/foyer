import type { MessageInitShape } from "@bufbuild/protobuf";
import { timestampMs } from "@bufbuild/protobuf/wkt";
import { Code } from "@connectrpc/connect";
import {
  amountDecimal,
  type BudgetReading,
  type DocumentRow,
  type DraftMark as Drafted,
  type LaidDraft,
  layDraft,
  openDrafts,
  placeInBudget,
  readBudget,
} from "@foyer/shared";
import {
  type BudgetNowSchema,
  type BudgetRowSchema,
  type BudgetSchema,
  type DebtStatementSchema,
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
import type { Item } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import type { MemberView } from "../member-view";
import { CallRefusal } from "./answering";
import { budgetKinds, describeItem, describeLine, ratePercent } from "./describing";
import { itemWith } from "./finding";

/** What a draft does to each thing it touches, by its id. */
export type Marks = LaidDraft["marks"];

/** What a program calls each thing a draft can do. */
export const marksOf: Record<Drafted, DraftMark> = {
  added: DraftMark.ADDED,
  changed: DraftMark.CHANGED,
  removed: DraftMark.REMOVED,
};

/** The Budget as planned, read today. */
export function readPlan(view: MemberView): BudgetReading {
  return readBudget(view.budget.id, view.budgetHeld, view.clock.today);
}

/** A draft laid over the plan, from what `changes` holds for any draft. */
export function lay(view: MemberView, draftId: string, changes: BudgetDraftChange[]): LaidDraft {
  return layDraft(view.budget.id, view.budgetHeld, draftId, changes, view.clock.today);
}

/** An open draft, laid over the plan and read, and the household with it, or a refusal when there's
 *  none with this id. */
export function openWith(view: MemberView, draftId: string) {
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

/** The Budget read on a day, whole or only one kind of it. */
export function describeBudget(
  view: MemberView,
  reading: BudgetReading,
  { kind = BudgetKind.UNSPECIFIED, marks = new Map() }: { kind?: BudgetKind; marks?: Marks },
): MessageInitShape<typeof BudgetSchema> {
  const cash = (amount: number) => amountDecimal(amount, view.currency);
  const sections = reading.sections.map((section) => ({
    kind: budgetKinds[section.kind],
    monthly: cash(section.sum),
    rows: section.rows.map((row) => describeBudgetRow(view, reading, row, marks)),
  }));
  return {
    on: view.clock.today,
    currency: view.currency,
    sums: sumsOf(view, reading),
    sections: sections.filter((section) => !kind || section.kind === kind),
  };
}

/** An item or a heading of the Budget, with what it comes to in a month. */
export function describeBudgetRow(
  view: MemberView,
  reading: BudgetReading,
  row: DocumentRow,
  marks: Marks = new Map(),
): MessageInitShape<typeof BudgetRowSchema> {
  const mark = marks.get(row.id);
  return {
    row:
      row.is === "item"
        ? { case: "item", value: describeItem(view, row.item) }
        : { case: "heading", value: describeLine(view, row.line) },
    monthly: amountDecimal(monthlyOf(reading, row), view.currency),
    ...(mark ? { mark: marksOf[mark] } : {}),
  };
}

/** What the Budget comes to in a month. */
export function sumsOf(view: MemberView, { income, out }: BudgetReading) {
  const cash = (amount: number) => amountDecimal(amount, view.currency);
  return { income: cash(income), out: cash(out), left: cash(income - out) };
}

/** What the Budget comes to after a change, with an open draft, or for an empty id, as planned. */
export function describeNow(
  view: MemberView,
  draftId: string,
): MessageInitShape<typeof BudgetNowSchema> {
  const { currency } = view;
  const planned = sumsOf(view, readPlan(view));
  if (draftId === "") return { currency, sums: planned };
  const { draft, laid, reading } = openWith(view, draftId);
  const sums = sumsOf(view, reading);
  return { currency, sums, draft: describeDraft(view, draft, laid), planned };
}

/** A draft, with how much it changes. */
export function describeDraft(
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

/** An earlier plan, with what took its place. */
export function describePlan(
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

/** The debt with an id, or a refusal when it's anything else. */
export function debtWith(view: MemberView, id: string): Item {
  const debt = itemWith(view, id);
  if (debt.budget?.kind === StoredBudgetKind.DEBT) return debt;
  throw new CallRefusal(Code.FailedPrecondition, "This isn't a debt, so it has no statements.");
}

/** A debt's statement. */
export function describeStatement(
  view: MemberView,
  { id, on, balance, rate, setBy }: DebtStatement,
): MessageInitShape<typeof DebtStatementSchema> {
  return {
    ...{ id, on },
    balance: amountDecimal(balance, view.currency),
    rate: rate === undefined ? "" : ratePercent(rate),
    setBy: view.nameOf(setBy),
  };
}

/** When an earlier plan was replaced, in milliseconds since 1970. */
export function madeAt({ madeAt }: BudgetVersion): number {
  return madeAt ? timestampMs(madeAt) : 0;
}

function monthlyOf(reading: BudgetReading, row: DocumentRow): number {
  const own = (id: string) => reading.monthly.get(id) ?? 0;
  if (row.is === "item") return own(row.id);
  const { rows = [] } = placeInBudget(reading, row.id) ?? {};
  return rows.reduce((sum, { id }) => sum + own(id), 0);
}
