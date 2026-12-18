import { create } from "@bufbuild/protobuf";
import { timestampMs } from "@bufbuild/protobuf/wkt";
import {
  defaultSpaceColour,
  freeSpaceName,
  isId,
  isSpaceColour,
  nameClashProblem,
  newId,
  spaceNameProblem,
} from "@foyer/shared";
import { SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import {
  type Change,
  type ChangeResult,
  ChangeResultSchema,
  type Push,
} from "@foyer/shared/gen/foyer/sync/v1/sync_pb";
import { spaceIsArchived, touchesArchivedSpace } from "./archived";
import { setItemAmount, setItemBudgetKind, setItemPaidByHand } from "./budget";
import {
  applyDraft,
  changeDraft,
  createDraft,
  discardDraft,
  draftFromVersion,
  renameDraft,
  undoDraftChange,
  undoDraftStatement,
} from "./budget-drafts";
import { dayPagesHolding, itemsOfRows, settleCalendarStickers } from "./calendar-stickers";
import { tickTask, tickTasksTogether, untickTask } from "./completions";
import { deleteDebtStatement, setDebtStatement } from "./debts";
import { queueEventWrites, wakeWaitingWrites } from "./event-sync";
import { setEventTime } from "./events";
import { addStroke, eraseStrokes } from "./ink";
import {
  createItem,
  deleteItem,
  deleteItemsTogether,
  moveItem,
  setItemField,
  setItemKind,
  setItemPosition,
  setItemRepeat,
} from "./items";
import {
  createListLine,
  deleteListLine,
  editListLine,
  listLinesTouchedBy,
  moveListLine,
  turnListLineIntoTask,
  turnTaskIntoListLine,
} from "./lists";
import { setItemParent } from "./nesting";
import { createPage, deletePage, markWrittenOn, pagesWrittenOn, setPageGuides } from "./pages";
import { inJson, nextSeq, type RowKey } from "./rows";
import { coloursSeenBy, namesSeenBy, spacesSeenBy } from "./spaces";
import { moveSticker, placeSticker, removeSticker } from "./stickers";
import {
  blocksTouchedBy,
  createTextBlock,
  createTextGroup,
  deleteTextBlock,
  deleteTextGroup,
  editTextBlock,
  moveTextBlock,
  moveTextGroup,
  resizeTextGroup,
} from "./text";

/** What a push did: what became of each change, the rows it changed, and the rows that changes
 *  with no effect would have changed, which only the device that pushed them receives. */
export type PushOutcome = { results: ChangeResult[]; changed: RowKey[]; unchanged: RowKey[] };

/** Who is writing in a line, by its id: a text block, a list line or a task's title. A member, or
 *  null when nobody is. */
export type WriterOf = (lineId: string) => string | null;

/** Applies a member's changes in order, each action's all or none, remembering each by its id so
 *  that sending it again has no effect. Queues the events they change for Google, then lays out
 *  again the day pages that hold, or held, stickers of the items and stickers they named. */
export function applyPush(
  storage: DurableObjectStorage,
  memberId: string,
  push: Push,
  now: number,
  writerOf: WriterOf = nobodyWriting,
): PushOutcome {
  const outcome: PushOutcome = { results: [], changed: [], unchanged: [] };
  const dayPages = dayPagesHolding(storage.sql, ...namedIn(push.changes));
  for (const action of actionsOf(push.changes)) {
    const outcomes = applyAction(storage, memberId, action, now, writerOf);
    for (const [index, change] of action.entries()) {
      const applied = outcomes[index] ?? { refused: unexpected };
      outcome.results.push(resultOf(change.changeId, applied));
      if ("seq" in applied) {
        outcome.changed.push(...applied.changed);
        outcome.unchanged.push(...applied.unchanged);
      }
    }
  }
  try {
    const items = itemsOfRows(storage.sql, outcome.changed);
    const setter = { at: now, changeId: newId() };
    outcome.changed.push(
      ...storage.transactionSync(() =>
        settleCalendarStickers(storage.sql, items, setter, memberId, dayPages),
      ),
    );
  } catch (error) {
    console.error(`Keeping calendar stickers on their days failed: ${error}`);
  }
  return outcome;
}

type Outcome = { seq: number } | { refused: string };

const nobodyWriting: WriterOf = () => null;

/** Why `applyPush` refuses a change to a line `writerOf` says someone else is writing in. */
export const someoneIsWriting = "Someone else is writing here.";

function applyTogether(
  sql: SqlStorage,
  memberId: string,
  changes: Change[],
  now: number,
  writerOf: WriterOf,
): Applied[] | null {
  const ids = changes.map(({ changeId }) => changeId);
  if (changes.length < 2 || new Set(ids).size !== ids.length || !ids.every(isId)) return null;
  const made = changes.flatMap((change) => {
    const setter = setterOf(change, now);
    return setter ? [{ setter, change: change.change }] : [];
  });
  if (made.length < changes.length) return null;
  const deleted = made.flatMap(({ change }) =>
    change.case === "itemDelete" ? [change.value.itemId] : [],
  );
  const othersWriting = deleted.some((id) => ![null, memberId].includes(writerOf(id)));
  if (deleted.length === changes.length && !othersWriting) {
    return deleteItemsTogether(sql, memberId, deleted);
  }
  const ticks = made.flatMap(({ setter, change }) =>
    change.case === "taskTick" ? [{ setter, tick: change.value }] : [],
  );
  if (ticks.length === changes.length) return tickTasksTogether(sql, memberId, ticks);
  return null;
}

function setterOf({ changeId, at }: Change, now: number): Setter | null {
  return at ? { at: Math.min(timestampMs(at), now), changeId } : null;
}

const unexpected = "Something went wrong while saving this change.";

function actionsOf(changes: Change[]): Change[][] {
  const actions: Change[][] = [];
  for (const change of changes) {
    const last = actions.at(-1);
    if (change.actionId !== "" && last?.[0]?.actionId === change.actionId) last.push(change);
    else actions.push([change]);
  }
  return actions;
}

class ActionRefused extends Error {
  constructor(readonly reason: string) {
    super(reason);
  }
}

function applyAction(
  storage: DurableObjectStorage,
  memberId: string,
  changes: Change[],
  now: number,
  writerOf: WriterOf,
): Applied[] {
  const actionId = changes[0]?.actionId ?? "";
  const problem =
    actionId === "" || isId(actionId) ? null : "An action's id must be a UUID version 7.";
  let refused: { refused: string };
  try {
    return storage.transactionSync(() => {
      const before = rememberedOutcomes(storage.sql, changes);
      const together =
        problem === null && before.size === 0
          ? applyTogether(storage.sql, memberId, changes, now, writerOf)
          : null;
      const committed: [string, Applied][] = [];
      const outcomes = changes.map((change, index) => {
        const remembered = before.get(change.changeId);
        if (remembered && "refused" in remembered) throw new ActionRefused(remembered.refused);
        if (remembered) return answerAgain(remembered);
        const applied =
          together?.[index] ??
          (problem ? { refused: problem } : apply(storage.sql, memberId, change, now, writerOf));
        if ("refused" in applied) throw new ActionRefused(applied.refused);
        before.set(change.changeId, applied);
        committed.push([change.changeId, applied]);
        return applied;
      });
      remember(storage.sql, memberId, committed, now);
      queueEventWrites(
        storage.sql,
        committed.flatMap(([, applied]) => ("changed" in applied ? applied.changed : [])),
      );
      return outcomes;
    });
  } catch (error) {
    if (!(error instanceof ActionRefused)) return failed(changes, error);
    refused = { refused: error.reason };
  }
  try {
    return storage.transactionSync(() => {
      const before = rememberedOutcomes(storage.sql, changes);
      const newlyRefused: [string, Applied][] = [];
      const outcomes = changes.map((change) => {
        const remembered = before.get(change.changeId);
        if (remembered) return answerAgain(remembered);
        before.set(change.changeId, refused);
        newlyRefused.push([change.changeId, refused]);
        return refused;
      });
      remember(storage.sql, memberId, newlyRefused, now);
      return outcomes;
    });
  } catch (error) {
    return failed(changes, error);
  }
}

function failed(changes: Change[], error: unknown): Applied[] {
  const ids = changes.map(({ changeId }) => changeId).join(", ");
  console.error(`Applying changes ${ids} failed: ${error}`);
  return changes.map(() => ({ refused: unexpected }));
}

function answerAgain(before: Outcome): Applied {
  return "seq" in before ? { ...before, changed: [], unchanged: [] } : before;
}

function resultOf(changeId: string, outcome: Outcome): ChangeResult {
  return create(ChangeResultSchema, {
    changeId,
    result:
      "refused" in outcome
        ? { case: "refused", value: { reason: outcome.refused } }
        : { case: "seq", value: BigInt(outcome.seq) },
  });
}

/** What applying one change did: refused it, or committed it with its number, along with the rows
 *  it changed and the rows it would have changed if it had had an effect. */
export type Applied = { refused: string } | { seq: number; changed: RowKey[]; unchanged: RowKey[] };

/** Which change sets a value, and when it was made, by the device's clock but no later than the
 *  household's. */
export type Setter = { at: number; changeId: string };

const creatableSpaceKinds: Partial<Record<SpaceKind, "personal" | "shared">> = {
  [SpaceKind.PERSONAL]: "personal",
  [SpaceKind.SHARED]: "shared",
};

function apply(
  sql: SqlStorage,
  memberId: string,
  change: Change,
  now: number,
  writerOf: WriterOf,
): Applied {
  if (!isId(change.changeId)) return { refused: "A change's id must be a UUID version 7." };
  const setter = setterOf(change, now);
  if (!setter) return { refused: "A change must say when it was made." };
  if (touchesArchivedSpace(sql, memberId, change.change)) return { refused: spaceIsArchived };
  const touched = [
    ...blocksTouchedBy(sql, change.change),
    ...listLinesTouchedBy(sql, change.change),
  ];
  const writers = touched.map(writerOf);
  if (writers.some((writer) => writer !== null && writer !== memberId)) {
    return { refused: someoneIsWriting };
  }
  const writtenOn = pagesWrittenOn(sql, change.change);
  const applied = applyChange(sql, memberId, setter, change, now);
  if (!("seq" in applied) || applied.changed.length === 0) return applied;
  const marked = markWrittenOn(sql, writtenOn, applied.seq, now);
  return { ...applied, changed: [...applied.changed, ...marked] };
}

function applyChange(
  sql: SqlStorage,
  memberId: string,
  setter: Setter,
  change: Change,
  now: number,
): Applied {
  switch (change.change.case) {
    case "spaceCreate":
      return createSpace(sql, memberId, setter, change.change.value);
    case "spaceRename":
      return renameSpace(sql, memberId, setter, change.change.value);
    case "spaceSetArchived":
      return setSpaceArchived(sql, memberId, setter, change.change.value);
    case "spaceSetColour":
      return setSpaceColour(sql, memberId, setter, change.change.value);
    case "spaceSetShowDone":
      return setSpaceShowDone(sql, memberId, setter, change.change.value);
    case "pageCreate":
      return createPage(sql, memberId, setter, change.change.value);
    case "pageDelete":
      return deletePage(sql, memberId, change.change.value);
    case "pageSetGuides":
      return setPageGuides(sql, memberId, setter, change.change.value);
    case "itemCreate":
      return createItem(sql, memberId, setter, change.change.value);
    case "stickerPlace":
      return placeSticker(sql, memberId, setter, change.change.value);
    case "stickerMove":
      return moveSticker(sql, memberId, setter, change.change.value);
    case "stickerRemove":
      return removeSticker(sql, memberId, change.change.value);
    case "itemSetTitle": {
      const { itemId, title } = change.change.value;
      return setItemField(sql, memberId, setter, itemId, "title", title);
    }
    case "itemSetDescription": {
      const { itemId, description } = change.change.value;
      return setItemField(sql, memberId, setter, itemId, "description", description);
    }
    case "itemSetDate": {
      const { itemId, date } = change.change.value;
      return setItemField(sql, memberId, setter, itemId, "date", date);
    }
    case "itemMove":
      return moveItem(sql, memberId, setter, change.change.value);
    case "itemDelete":
      return deleteItem(sql, memberId, setter, change.change.value, now);
    case "taskTick":
      return tickTask(sql, memberId, setter, change.change.value);
    case "taskUntick":
      return untickTask(sql, memberId, setter, change.change.value);
    case "itemSetRepeat":
      return setItemRepeat(sql, memberId, setter, change.change.value);
    case "itemSetParent":
      return setItemParent(sql, memberId, setter, change.change.value);
    case "itemSetKind":
      return setItemKind(sql, memberId, setter, change.change.value);
    case "itemSetPosition":
      return setItemPosition(sql, memberId, setter, change.change.value);
    case "itemSetAmount":
      return setItemAmount(sql, memberId, setter, change.change.value);
    case "itemSetBudgetKind":
      return setItemBudgetKind(sql, memberId, setter, change.change.value);
    case "itemSetPaidByHand":
      return setItemPaidByHand(sql, memberId, setter, change.change.value);
    case "debtSetStatement":
      return setDebtStatement(sql, memberId, setter, change.change.value);
    case "debtDeleteStatement":
      return deleteDebtStatement(sql, memberId, change.change.value);
    case "draftCreate":
      return createDraft(sql, memberId, setter, change.change.value);
    case "draftRename":
      return renameDraft(sql, setter, change.change.value);
    case "draftChange":
      return changeDraft(sql, setter, change.change.value);
    case "draftUndoChange":
      return undoDraftChange(sql, change.change.value);
    case "draftUndoStatement":
      return undoDraftStatement(sql, change.change.value);
    case "draftDiscard":
      return discardDraft(sql, change.change.value);
    case "draftApply":
      return applyDraft(sql, memberId, setter, change.change.value, now);
    case "draftFromVersion":
      return draftFromVersion(sql, memberId, setter, change.change.value);
    case "eventSetTime":
      return setEventTime(sql, memberId, setter, change.change.value);
    case "itemSetTime": {
      const { itemId, time } = change.change.value;
      return setItemField(sql, memberId, setter, itemId, "time", time);
    }
    case "textGroupCreate":
      return createTextGroup(sql, memberId, setter, change.change.value);
    case "textGroupMove":
      return moveTextGroup(sql, memberId, setter, change.change.value);
    case "textGroupResize":
      return resizeTextGroup(sql, memberId, setter, change.change.value);
    case "textGroupDelete":
      return deleteTextGroup(sql, memberId, change.change.value);
    case "textBlockCreate":
      return createTextBlock(sql, memberId, setter, change.change.value);
    case "textBlockEdit":
      return editTextBlock(sql, memberId, setter, change.change.value);
    case "textBlockDelete":
      return deleteTextBlock(sql, memberId, change.change.value);
    case "textBlockMove":
      return moveTextBlock(sql, memberId, setter, change.change.value);
    case "strokeAdd":
      return addStroke(sql, memberId, setter, change.change.value);
    case "strokeErase":
      return eraseStrokes(sql, memberId, change.change.value);
    case "listLineCreate":
      return createListLine(sql, memberId, setter, change.change.value);
    case "listLineEdit":
      return editListLine(sql, memberId, setter, change.change.value);
    case "listLineMove":
      return moveListLine(sql, memberId, setter, change.change.value);
    case "listLineDelete":
      return deleteListLine(sql, memberId, change.change.value);
    case "listLineToTask":
      return turnListLineIntoTask(sql, memberId, setter, change.change.value);
    case "taskToListLine":
      return turnTaskIntoListLine(sql, memberId, setter, change.change.value);
    default:
      return { refused: "The household doesn't know this kind of change." };
  }
}

function createSpace(
  sql: SqlStorage,
  memberId: string,
  setter: Setter,
  space: { spaceId: string; kind: SpaceKind; name: string; colour: string },
): Applied {
  if (!isId(space.spaceId)) return { refused: "A space's id must be a UUID version 7." };
  const kind = creatableSpaceKinds[space.kind];
  if (!kind) return { refused: "Only personal and shared spaces can be created." };
  if (sql.exec("SELECT 1 FROM spaces WHERE id = ?", space.spaceId).toArray().length > 0) {
    return { refused: "A space with this id already exists." };
  }
  const name = space.name.trim();
  const problem = spaceNameProblem(name);
  if (problem) return { refused: problem };

  const colour = isSpaceColour(space.colour)
    ? space.colour
    : defaultSpaceColour(coloursSeenBy(sql, memberId));

  const seq = nextSeq(sql);
  sql.exec(
    `INSERT INTO spaces (id, kind, owner_id, name, created_by, created_at, seq, name_at,
       name_change_id, colour, colour_at, colour_change_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    space.spaceId,
    kind,
    kind === "personal" ? memberId : null,
    freeSpaceName(name, namesSeenBy(sql, memberId)),
    memberId,
    setter.at,
    seq,
    setter.at,
    setter.changeId,
    colour,
    setter.at,
    setter.changeId,
  );
  return { seq, changed: [{ kind: "space", id: space.spaceId }], unchanged: [] };
}

function renameSpace(
  sql: SqlStorage,
  memberId: string,
  setter: Setter,
  rename: { spaceId: string; name: string },
): Applied {
  const [space] = sql
    .exec<{ kind: string; name_at: number; name_change_id: string }>(
      "SELECT kind, name_at, name_change_id FROM spaces WHERE id = ? AND (owner_id IS NULL OR owner_id = ?)",
      rename.spaceId,
      memberId,
    )
    .toArray();
  if (!space) return { refused: "There's no such space." };
  if (space.kind === "inbox") return { refused: "The Inbox can't be renamed." };
  if (space.kind === "budget") return { refused: "The Budget space's name can't be changed." };
  const name = rename.name.trim();
  const problem = spaceNameProblem(name);
  if (problem) return { refused: problem };

  const key: RowKey = { kind: "space", id: rename.spaceId };
  if (!isLater(setter, { at: space.name_at, changeId: space.name_change_id })) {
    return { seq: nextSeq(sql), changed: [], unchanged: [key] };
  }
  const clash = nameClashProblem(name, spacesSeenBy(sql, memberId, rename.spaceId));
  if (clash) return { refused: clash };

  const seq = nextSeq(sql);
  sql.exec(
    "UPDATE spaces SET name = ?, name_at = ?, name_change_id = ?, seq = ? WHERE id = ?",
    name,
    setter.at,
    setter.changeId,
    seq,
    rename.spaceId,
  );
  return { seq, changed: [key], unchanged: [] };
}

function setSpaceColour(
  sql: SqlStorage,
  memberId: string,
  setter: Setter,
  change: { spaceId: string; colour: string },
): Applied {
  const [space] = sql
    .exec<{ kind: string; colour_at: number; colour_change_id: string }>(
      `SELECT kind, colour_at, colour_change_id FROM spaces
       WHERE id = ? AND (owner_id IS NULL OR owner_id = ?)`,
      change.spaceId,
      memberId,
    )
    .toArray();
  if (!space) return { refused: "There's no such space." };
  if (space.kind === "inbox") return { refused: "The Inbox's colour can't be changed." };
  if (!isSpaceColour(change.colour)) return { refused: "There's no such colour." };

  const key: RowKey = { kind: "space", id: change.spaceId };
  if (!isLater(setter, { at: space.colour_at, changeId: space.colour_change_id })) {
    return { seq: nextSeq(sql), changed: [], unchanged: [key] };
  }
  const seq = nextSeq(sql);
  sql.exec(
    "UPDATE spaces SET colour = ?, colour_at = ?, colour_change_id = ?, seq = ? WHERE id = ?",
    change.colour,
    setter.at,
    setter.changeId,
    seq,
    change.spaceId,
  );
  return { seq, changed: [key], unchanged: [] };
}

function setSpaceShowDone(
  sql: SqlStorage,
  memberId: string,
  setter: Setter,
  change: { spaceId: string; showDone: boolean },
): Applied {
  const [space] = sql
    .exec<{ kind: string; show_done_at: number; show_done_change_id: string }>(
      `SELECT kind, show_done_at, show_done_change_id FROM spaces
       WHERE id = ? AND (owner_id IS NULL OR owner_id = ?)`,
      change.spaceId,
      memberId,
    )
    .toArray();
  if (!space) return { refused: "There's no such space." };
  if (space.kind === "inbox") return { refused: "The Inbox always shows its done tasks." };
  if (space.kind === "budget") return { refused: "The Budget has no done bills to hide." };

  const key: RowKey = { kind: "space", id: change.spaceId };
  if (!isLater(setter, { at: space.show_done_at, changeId: space.show_done_change_id })) {
    return { seq: nextSeq(sql), changed: [], unchanged: [key] };
  }
  const seq = nextSeq(sql);
  sql.exec(
    `UPDATE spaces SET show_done = ?, show_done_at = ?, show_done_change_id = ?, seq = ?
     WHERE id = ?`,
    change.showDone ? 1 : 0,
    setter.at,
    setter.changeId,
    seq,
    change.spaceId,
  );
  return { seq, changed: [key], unchanged: [] };
}

function setSpaceArchived(
  sql: SqlStorage,
  memberId: string,
  setter: Setter,
  change: { spaceId: string; archived: boolean },
): Applied {
  const [space] = sql
    .exec<{ kind: string; archived_at: number; archived_change_id: string }>(
      `SELECT kind, archived_at, archived_change_id FROM spaces
       WHERE id = ? AND (owner_id IS NULL OR owner_id = ?)`,
      change.spaceId,
      memberId,
    )
    .toArray();
  if (!space) return { refused: "There's no such space." };
  if (space.kind === "inbox") return { refused: "The Inbox can't be archived." };
  if (space.kind === "budget") return { refused: "The Budget space can't be archived." };

  const key: RowKey = { kind: "space", id: change.spaceId };
  if (!isLater(setter, { at: space.archived_at, changeId: space.archived_change_id })) {
    return { seq: nextSeq(sql), changed: [], unchanged: [key] };
  }
  const seq = nextSeq(sql);
  sql.exec(
    `UPDATE spaces SET archived = ?, archived_at = ?, archived_change_id = ?, seq = ?
     WHERE id = ?`,
    change.archived ? 1 : 0,
    setter.at,
    setter.changeId,
    seq,
    change.spaceId,
  );
  if (!change.archived) wakeWaitingWrites(sql);
  return { seq, changed: [key], unchanged: [] };
}

/** Whether a change was made after another, by the device's clock, with equal times settled by the
 *  larger change id. */
export function isLater(change: Setter, than: Setter): boolean {
  return change.at > than.at || (change.at === than.at && change.changeId > than.changeId);
}

function rememberedOutcomes(sql: SqlStorage, changes: Change[]): Map<string, Outcome> {
  const remembered = sql
    .exec<{ id: string; seq: number | null; refused: string | null }>(
      `SELECT id, seq, refused FROM changes WHERE id IN ${inJson}`,
      JSON.stringify(changes.map(({ changeId }) => changeId)),
    )
    .toArray();
  return new Map(
    remembered.map(({ id, seq, refused }): [string, Outcome] => [
      id,
      seq === null ? { refused: refused ?? "" } : { seq },
    ]),
  );
}

function remember(
  sql: SqlStorage,
  memberId: string,
  outcomes: [changeId: string, applied: Applied][],
  now: number,
): void {
  const rows = outcomes
    .filter(([changeId]) => isId(changeId))
    .map(([changeId, applied]) => [
      changeId,
      "seq" in applied ? applied.seq : null,
      "refused" in applied ? applied.refused : null,
    ]);
  if (rows.length === 0) return;
  sql.exec(
    `INSERT INTO changes (id, member_id, seq, refused, received_at)
     SELECT value ->> 0, ?, value ->> 1, value ->> 2, ? FROM json_each(?)`,
    memberId,
    now,
    JSON.stringify(rows),
  );
}

function namedIn(changes: readonly Change[]): [string[], string[]] {
  const items = new Set<string>();
  const stickers = new Set<string>();
  for (const { change } of changes) {
    const value: object = change.value ?? {};
    if ("itemId" in value && typeof value.itemId === "string") items.add(value.itemId);
    if ("stickerId" in value && typeof value.stickerId === "string") stickers.add(value.stickerId);
  }
  return [[...items], [...stickers]];
}
