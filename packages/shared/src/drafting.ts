import { clone, create, type MessageInitShape } from "@bufbuild/protobuf";
import { timestampFromMs, timestampMs } from "@bufbuild/protobuf/wkt";
import { type ChangeValue, change } from "./actions";
import { asBudgetKind, type BudgetItemValue, budgetItemValue } from "./budget-item";
import type { PlanValue } from "./budget-plan";
import { dueFrom, valuesOf } from "./draft";
import {
  BudgetItemSchema,
  BudgetKind,
  type DebtStatement,
  DebtStatementSchema,
} from "./gen/foyer/documents/v1/budget_pb";
import {
  type BudgetDraft,
  type BudgetDraftChange,
  BudgetDraftChangeKind,
  type BudgetDraftItem,
  type BudgetDraftItemSchema,
  type BudgetDraftLine,
  type BudgetDraftLineSchema,
} from "./gen/foyer/documents/v1/draft_pb";
import { type Item, ItemSchema, RepeatFrom, WhenSchema } from "./gen/foyer/documents/v1/item_pb";
import { type Line, LineKind, LineSchema } from "./gen/foyer/documents/v1/line_pb";

const { ADD, EDIT, REMOVE } = BudgetDraftChangeKind;

/** What a draft does to an item or a line: adds it, changes it or takes it out. */
export type DraftMark = "added" | "changed" | "removed";

/** A draft laid over the plan: what the Budget would hold, with what it takes out kept in place;
 *  what it does to each it touches; how many changes that is, where an added item counts once with
 *  its lines; and how many no longer have anything to change. */
export type LaidDraft = {
  items: Item[];
  lines: Line[];
  statements: DebtStatement[];
  marks: ReadonlyMap<string, DraftMark>;
  changes: number;
  dropped: number;
};

/** Lays an open draft over the plan as it is now, from what `changes` holds for any draft. A bill it
 *  makes paid by hand is due on its first date that hasn't passed, as once it's made the plan. What
 *  it sets as the plan already has it is no change. */
export function layDraft(
  budgetId: string,
  plan: PlanValue,
  draftId: string,
  changes: Iterable<BudgetDraftChange>,
  today: string,
): LaidDraft {
  const items = new Map([...plan.items].map((item) => [item.id, item]));
  const lines = new Map([...plan.lines].map((line) => [line.id, line]));
  const statements = [...plan.statements];
  const marks = new Map<string, DraftMark>();
  const own = [...changes].filter((each) => each.draftId === draftId);
  const added = new Set(own.filter(({ change }) => change === ADD).map(({ targetId }) => targetId));
  let count = 0;
  let dropped = 0;
  for (const { targetId: id, change: does, target } of own) {
    const isAdded = does === ADD;
    const was = target.case === "line" ? lines.get(id) : items.get(id);
    if (target.case === undefined || (!isAdded && !was)) {
      dropped += 1;
      continue;
    }
    if (does === EDIT && was && isAsPlanned(was, target)) continue;
    const goesWithItem = isAdded && target.case === "line" && added.has(target.value.parentId);
    if (!goesWithItem) count += 1;
    marks.set(id, isAdded ? "added" : does === REMOVE ? "removed" : "changed");
    if (does === REMOVE) continue;
    if (target.case === "line") {
      lines.set(id, lineIn(lines.get(id) ?? newLine(budgetId, id, target.value), target.value));
      continue;
    }
    items.set(id, itemIn(items.get(id) ?? newItem(budgetId, id), target.value, isAdded, today));
    const { statement } = target.value;
    if (statement) {
      const { on, balance, rate } = statement;
      const value = { on, balance, ...(rate === undefined ? {} : { rate }) };
      const place = { id: draftStatementId(id), itemId: id, setAt: afterEveryOther };
      statements.push(create(DebtStatementSchema, { ...place, ...value }));
    }
  }
  return {
    ...{ items: [...items.values()], lines: [...lines.values()], statements },
    ...{ marks, changes: count, dropped },
  };
}

/** What a budget item is with the values a draft sets for it, or an item the draft adds for null. */
export function draftedValue(
  planned: BudgetItemValue | null,
  fields: Partial<BudgetDraftItem>,
): BudgetItemValue {
  const { kind, amount, task, repeat, due } = fields;
  const value = planned ?? noValue;
  return {
    ...(kind === undefined ? value : asBudgetKind(value, kind, "")),
    ...(amount === undefined ? {} : { amount: Number(amount) }),
    ...(task === undefined ? {} : { task }),
    ...(repeat === undefined ? {} : { repeat }),
    ...(due === undefined ? {} : { when: whenDue(due) }),
  };
}

/** The values a draft sets along with an item's kind, beside those `set` gives: what its new kind
 *  can't keep of what the draft had made of it `before`. */
export function impliedByKind(
  planned: BudgetItemValue | null,
  before: Partial<BudgetDraftItem>,
  set: Partial<BudgetDraftItem>,
): Partial<BudgetDraftItem> {
  if (set.kind === undefined) return {};
  const was = draftedValue(planned, before);
  const now = asBudgetKind(was, set.kind, "");
  const implied: Partial<BudgetDraftItem> = {};
  if (set.task === undefined && was.task !== now.task) implied.task = now.task;
  if (set.due === undefined && was.when && !now.when) implied.due = "";
  if (set.repeat === undefined && was.repeat !== now.repeat) implied.repeat = now.repeat;
  return implied;
}

/** The changes that do in a draft what `changes` would do to the plan, one for each item or line.
 *  Leaves out what a draft can't hold, such as a tick. `isItem` says which ids are items. */
export function inDraft(
  budgetId: string,
  draftId: string,
  changes: readonly ChangeValue[],
  isItem: (id: string) => boolean,
): ChangeValue[] {
  const made: Drafted[] = [];
  const at = new Map<string, Drafted>();
  const items = new Set<string>();
  const others: ChangeValue[] = [];
  const set = (id: string, does: BudgetDraftChangeKind, target: DraftedTarget) => {
    const known = at.get(id);
    if (!known || known.does === REMOVE || does === REMOVE) {
      const next = { id, does, target };
      made.push(next);
      at.set(id, next);
    } else
      known.target = {
        ...known.target,
        value: { ...known.target.value, ...target.value },
      } as DraftedTarget;
  };
  const setItem = (id: string, value: ItemValues, does = EDIT) =>
    set(id, does, { case: "item", value });
  const setLine = (id: string, value: LineValues, does = EDIT) =>
    set(id, does, { case: "line", value });
  const isOne = (id: string) => items.has(id) || isItem(id);
  for (const each of changes) {
    switch (each.case) {
      case "itemCreate": {
        const { itemId, title, task, when, repeat, position, budget } = each.value;
        if (!budget) break;
        items.add(itemId);
        const { kind, amount } = budget;
        const due = when?.starts ?? "";
        setItem(itemId, { title, kind, amount, repeat, due, task, position }, ADD);
        break;
      }
      case "itemSetTitle":
        setItem(each.value.itemId, { title: each.value.title });
        break;
      case "itemSetTask":
        setItem(each.value.itemId, { task: each.value.task });
        break;
      case "itemSetWhen":
        setItem(each.value.itemId, { due: each.value.when?.starts ?? "" });
        break;
      case "itemSetRepeat":
        setItem(each.value.itemId, { repeat: each.value.repeat });
        break;
      case "budgetSetAmount":
        setItem(each.value.itemId, { amount: each.value.amount });
        break;
      case "budgetSetKind": {
        const { itemId, kind, due } = each.value;
        setItem(itemId, { kind, ...(due === "" ? {} : { due }) });
        break;
      }
      case "debtSetStatement": {
        const { itemId, on, balance, rate } = each.value;
        const statement = { on, balance, ...(rate === undefined ? {} : { rate }) };
        setItem(itemId, { statement });
        break;
      }
      case "debtDeleteStatement": {
        const itemId = each.value.statementId.replace(` ${draftStatement}`, "");
        if (itemId === each.value.statementId) break;
        others.push(change({ case: "draftUndoStatement", value: { draftId, itemId } }));
        break;
      }
      case "lineCreate": {
        const { lineId, parentId, position, kind, text, budgetKind } = each.value;
        const place = {
          parentId: parentId === budgetId ? "" : parentId,
          budgetKind,
          ...(position === "" ? {} : { position }),
        };
        setLine(lineId, { ...place, kind, text }, ADD);
        break;
      }
      case "lineSetText":
        setLine(each.value.lineId, { text: each.value.text });
        break;
      case "lineSetKind":
        setLine(each.value.lineId, { kind: each.value.kind });
        break;
      case "move": {
        const { id, position } = each.value;
        if (isOne(id)) setItem(id, { position });
        else setLine(id, { position });
        break;
      }
      case "delete": {
        const { id } = each.value;
        if (isOne(id)) setItem(id, {}, REMOVE);
        else setLine(id, {}, REMOVE);
        break;
      }
    }
  }
  const drafted = made.map(({ id: targetId, does, target }) =>
    change({ case: "draftChange", value: { draftId, targetId, change: does, target } }),
  );
  return [...drafted, ...others];
}

/** Takes back what a draft does to an item or a line. */
export function undoInDraft(draftId: string, targetId: string): ChangeValue[] {
  return [change({ case: "draftUndoChange", value: { draftId, targetId } })];
}

/** The values a draft sets of an item or a line, by their names, without where a line it adds is. */
export function valuesSetIn(target: BudgetDraftChange["target"]): Record<string, unknown> {
  const ofPlace = ["parentId", "budgetKind"];
  const set = Object.entries(target.value ?? {}).filter(
    ([name, value]) => !name.startsWith("$") && !ofPlace.includes(name) && value !== undefined,
  );
  return Object.fromEntries(set);
}

/** The drafts still open, the oldest first. */
export function openDrafts(drafts: Iterable<BudgetDraft>): BudgetDraft[] {
  return [...drafts]
    .filter(({ closedAt }) => !closedAt)
    .sort((a, b) => madeAt(a) - madeAt(b) || (a.id < b.id ? -1 : 1));
}

type ItemValues = MessageInitShape<typeof BudgetDraftItemSchema>;
type LineValues = MessageInitShape<typeof BudgetDraftLineSchema>;
type DraftedTarget = { case: "item"; value: ItemValues } | { case: "line"; value: LineValues };
type Drafted = { id: string; does: BudgetDraftChangeKind; target: DraftedTarget };

const noValue: BudgetItemValue = {
  kind: BudgetKind.UNSPECIFIED,
  amount: 0,
  task: false,
  when: null,
  repeat: "",
  repeatFrom: RepeatFrom.SCHEDULE,
};

const draftStatement = "in this draft";

const afterEveryOther = timestampFromMs(8_640_000_000_000_000);

function isAsPlanned(was: Item | Line, target: BudgetDraftChange["target"]): boolean {
  const values: object = "budgetKind" in was ? was : valuesOf(was);
  const planned = values as Record<string, unknown>;
  return Object.entries(valuesSetIn(target)).every(([name, value]) => planned[name] === value);
}

function draftStatementId(itemId: string): string {
  return `${itemId} ${draftStatement}`;
}

function whenDue(due: string): BudgetItemValue["when"] {
  return due === "" ? null : { starts: due, ends: "", timeZone: "" };
}

function newItem(budgetId: string, id: string): Item {
  return create(ItemSchema, { id, parentId: budgetId, spaceId: budgetId, budget: {} });
}

function newLine(budgetId: string, id: string, { parentId, budgetKind }: BudgetDraftLine): Line {
  const place = { parentId: parentId || budgetId, spaceId: budgetId, budgetKind };
  return create(LineSchema, { id, ...place, kind: LineKind.TEXT });
}

function itemIn(item: Item, fields: BudgetDraftItem, isAdded: boolean, today: string): Item {
  const planned = isAdded ? null : budgetItemValue(item);
  const { kind, amount, task, when, repeat, repeatFrom } = draftedValue(planned, fields);
  const { when: _, ...laid } = clone(ItemSchema, item);
  const becomesByHand = task && planned !== null && !planned.task;
  const due = when && becomesByHand ? dueFrom(when.starts, repeat, today) : when?.starts;
  return {
    ...laid,
    title: fields.title ?? item.title,
    position: fields.position ?? item.position,
    ...{ task, repeat, repeatFrom },
    ...(due === undefined ? {} : { when: create(WhenSchema, { starts: due }) }),
    budget: create(BudgetItemSchema, { kind, amount: BigInt(amount) }),
  };
}

function lineIn(line: Line, { kind, text, position }: BudgetDraftLine): Line {
  return Object.assign(clone(LineSchema, line), {
    kind: kind ?? line.kind,
    text: text ?? line.text,
    position: position ?? line.position,
  });
}

function madeAt({ madeAt: at }: BudgetDraft): number {
  return at ? timestampMs(at) : 0;
}
