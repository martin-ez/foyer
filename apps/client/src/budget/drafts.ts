import { create } from "@bufbuild/protobuf";
import { timestampFromMs, timestampMs } from "@bufbuild/protobuf/wkt";
import { budgetKindName, budgetRule, canBePaidByHand, hasDueDate } from "@foyer/shared";
import {
  type BudgetDraft,
  type BudgetDraftChange,
  BudgetDraftChangeKind,
  type BudgetDraftItem,
  type BudgetDraftLine,
  BudgetDraftTarget,
  type BudgetVersion,
} from "@foyer/shared/gen/foyer/budget/v1/budget_pb";
import { type DebtStatement, DebtStatementSchema } from "@foyer/shared/gen/foyer/debt/v1/debt_pb";
import {
  type Item,
  ItemKind,
  ItemSchema,
  RepeatFrom,
} from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { type ListLine, ListLineSchema } from "@foyer/shared/gen/foyer/lists/v1/lists_pb";
import type { Space } from "@foyer/shared/gen/foyer/space/v1/space_pb";

/** The Budget space's plan, as a draft is laid over it: its items, lines and Debts' statements. */
export type BudgetPlanNow = {
  readonly space: Space;
  readonly items: ReadonlyMap<string, Item>;
  readonly listLines: ReadonlyMap<string, ListLine>;
  readonly debtStatements: ReadonlyMap<string, DebtStatement>;
};

/** What a draft does to an item or a line: adds it, changes some of its fields, or takes it out. */
export type DraftMark = "added" | "changed" | "removed";

/** A draft laid over the plan as it is now: its items, lines and statements, those it takes out
 *  kept in place; what it does to each it touches; how many of its changes apply, a line added
 *  under an added item counting with it; and how many dropped as their item or line left. */
export type DraftedBudget = BudgetPlanNow & {
  readonly draft: BudgetDraft;
  readonly plan: BudgetPlanNow;
  readonly marks: ReadonlyMap<string, DraftMark>;
  readonly changes: number;
  readonly dropped: number;
};

/** The draft `draft` laid over `plan`, from the changes of every draft, `changes`: each add, edit
 *  and removal of its own that still has something to apply to. */
export function layDraft(
  plan: BudgetPlanNow,
  draft: BudgetDraft,
  changes: Iterable<BudgetDraftChange>,
): DraftedBudget {
  const items = new Map(plan.items);
  const listLines = new Map(plan.listLines);
  const debtStatements = new Map(plan.debtStatements);
  const marks = new Map<string, DraftMark>();
  let count = 0;
  let dropped = 0;
  const own = [...changes].filter(({ draftId }) => draftId === draft.id);
  const addedItems = new Set(
    own.flatMap(({ target, change, targetId }) =>
      target === BudgetDraftTarget.ITEM && change === BudgetDraftChangeKind.ADD ? [targetId] : [],
    ),
  );
  for (const change of own) {
    const { targetId } = change;
    const added = change.change === BudgetDraftChangeKind.ADD;
    const was =
      change.target === BudgetDraftTarget.ITEM
        ? plan.items.get(targetId)
        : plan.listLines.get(targetId);
    if (!added && !was) {
      dropped += 1;
      continue;
    }
    const withItsItem =
      added && change.fields.case === "line" && addedItems.has(change.fields.value.parentId);
    if (!withItsItem) count += 1;
    if (change.change === BudgetDraftChangeKind.REMOVE) {
      marks.set(targetId, "removed");
      if (change.target === BudgetDraftTarget.LINE) listLines.delete(targetId);
      continue;
    }
    marks.set(targetId, added ? "added" : "changed");
    const { fields } = change;
    if (fields.case === "item") {
      const item = plan.items.get(targetId);
      items.set(
        targetId,
        item ? withItemFields(item, fields.value) : addedItem(plan, targetId, fields.value),
      );
      const statement = fields.value.statement;
      if (statement) {
        const id = `draft ${targetId}`;
        const { on, balance, rate } = statement;
        debtStatements.set(
          id,
          create(DebtStatementSchema, {
            id,
            itemId: targetId,
            on,
            balance,
            rate,
            setAt: afterEveryStatement,
          }),
        );
      }
    } else if (fields.case === "line") {
      const line = plan.listLines.get(targetId);
      listLines.set(
        targetId,
        line ? withLineFields(line, fields.value) : addedLine(plan, targetId, fields.value),
      );
    }
  }
  return { ...plan, items, listLines, debtStatements, draft, plan, marks, changes: count, dropped };
}

/** The items `drafted` takes out, which it shows but doesn't count. */
export function takenOutOf(drafted: DraftedBudget): ReadonlySet<string> {
  return new Set(
    [...drafted.marks].flatMap(([id, mark]) =>
      mark === "removed" && drafted.items.has(id) ? [id] : [],
    ),
  );
}

/** The drafts still open, the oldest first. */
export function openDrafts(drafts: Iterable<BudgetDraft>): BudgetDraft[] {
  return [...drafts].filter(({ closedAt }) => !closedAt).sort(byMade);
}

/** The earlier plans, the latest first. */
export function earlierPlans(versions: Iterable<BudgetVersion>): BudgetVersion[] {
  return [...versions].sort((a, b) => msOf(b.madeAt) - msOf(a.madeAt));
}

/** The name of a draft that puts back the plan kept when the draft `draftName` was made the plan,
 *  as the menu lists that earlier plan. */
export function beforeDraft(draftName: string): string {
  return `Before “${draftName}”`;
}

/** How a count of a draft's changes is said, such as "3 changes". */
export function describeChanges(count: number): string {
  return count === 1 ? "1 change" : `${count} changes`;
}

function addedItem(plan: BudgetPlanNow, id: string, fields: BudgetDraftItem): Item {
  return withItemFields(
    create(ItemSchema, {
      id,
      kind: ItemKind.BUDGET,
      spaceId: plan.space.id,
      repeatFrom: RepeatFrom.SCHEDULE,
    }),
    fields,
  );
}

function withItemFields(item: Item, fields: BudgetDraftItem): Item {
  const next: Item = { ...item };
  if (fields.title !== undefined) next.title = fields.title;
  if (fields.budgetKind !== undefined) next.budgetKind = fields.budgetKind;
  if (fields.amount !== undefined) next.amount = fields.amount;
  if (fields.repeat !== undefined) next.repeat = fields.repeat;
  if (fields.date !== undefined) next.date = fields.date;
  if (fields.paidByHand !== undefined) next.paidByHand = fields.paidByHand;
  if (fields.position !== undefined) next.position = fields.position;
  const kind = fields.budgetKind === undefined ? null : budgetKindName(fields.budgetKind);
  if (kind && !canBePaidByHand(kind) && fields.paidByHand === undefined) next.paidByHand = false;
  if (kind && !hasDueDate(kind)) {
    if (fields.date === undefined) next.date = "";
    if (fields.repeat === undefined) next.repeat = budgetRule;
  }
  return next;
}

function addedLine(plan: BudgetPlanNow, id: string, fields: BudgetDraftLine): ListLine {
  return create(ListLineSchema, {
    id,
    spaceId: plan.space.id,
    parentId: fields.parentId,
    position: fields.position ?? "",
    markdown: fields.markdown ?? "",
    budgetKind: fields.budgetKind,
  });
}

function withLineFields(line: ListLine, fields: BudgetDraftLine): ListLine {
  const next: ListLine = { ...line };
  if (fields.markdown !== undefined) next.markdown = fields.markdown;
  if (fields.position !== undefined) next.position = fields.position;
  return next;
}

const afterEveryStatement = timestampFromMs(8_640_000_000_000_000);

function byMade(a: BudgetDraft, b: BudgetDraft): number {
  return msOf(a.madeAt) - msOf(b.madeAt) || a.id.localeCompare(b.id);
}

function msOf(at: Parameters<typeof timestampMs>[0] | undefined): number {
  return at ? timestampMs(at) : 0;
}
