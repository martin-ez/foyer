import {
  type BudgetKindName,
  budgetKindName,
  isId,
  itemTitleProblem,
  listLinePositionProblem,
  listLineProblem,
  newId,
  orderBetween,
  writeBlockMarkdown,
} from "@foyer/shared";
import type {
  ListLineCreate,
  ListLineDelete,
  ListLineEdit,
  ListLineMove,
  ListLineToTask,
  TaskToListLine,
} from "@foyer/shared/gen/foyer/lists/v1/lists_pb";
import type { Change } from "@foyer/shared/gen/foyer/sync/v1/sync_pb";
import { type Applied, isLater, type Setter } from "./changes";
import { findItem, idWasUsed, insertItem, itemFor, sees } from "./items";
import { nextSeq, type RowKey } from "./rows";
import { canSee, spaceKindOf } from "./spaces";

const lineUnderNote = "A line can't go under a note, whose writing is on its pages.";

const lineNeedsKind = "A line at the top of the Budget space's list is in a kind's section.";

const lineHasNoKind = "Only a line at the top of the Budget space's list is in a kind's section.";

/** Adds a line to a space's list, at the top or under a task, an event or a budget item in the
 *  same space, which the member sees. A line at the top of the Budget space's list says which
 *  kind's section it's in, and no other line does. Adding a line under a deleted item has no
 *  effect, as it would go with it. */
export function createListLine(
  sql: SqlStorage,
  memberId: string,
  setter: Setter,
  line: ListLineCreate,
): Applied {
  if (!isId(line.lineId)) return { refused: "A line's id must be a UUID version 7." };
  if (idWasUsed(sql, line.lineId)) {
    return { refused: "A line or an item with this id already exists." };
  }
  const problem = listLinePositionProblem(line.position) ?? listLineProblem(line.markdown);
  if (problem) return { refused: problem };
  if (!canSee(sql, memberId, line.spaceId)) return { refused: "There's no such space." };
  const key: RowKey = { kind: "list_line", id: line.lineId };
  const parent = parentFor(sql, memberId, line.spaceId, line.parentId);
  if ("refused" in parent) return parent;
  if ("gone" in parent) return { seq: nextSeq(sql), changed: [], unchanged: [key] };
  const budgetKind = budgetKindName(line.budgetKind);
  const inKind = spaceKindOf(sql, line.spaceId) === "budget" && parent.parentId === null;
  if (inKind && !budgetKind) return { refused: lineNeedsKind };
  if (!inKind && budgetKind) return { refused: lineHasNoKind };

  const seq = nextSeq(sql);
  insertLine(sql, {
    id: line.lineId,
    spaceId: line.spaceId,
    parentId: parent.parentId,
    position: line.position,
    markdown: line.markdown,
    budgetKind,
    createdBy: memberId,
    createdAt: setter.at,
    setter,
    seq,
  });
  return { seq, changed: [key], unchanged: [] };
}

/** Changes a line's text, unless a later change won. Editing a deleted line has no effect. */
export function editListLine(
  sql: SqlStorage,
  memberId: string,
  setter: Setter,
  edit: ListLineEdit,
): Applied {
  const problem = listLineProblem(edit.markdown);
  if (problem) return { refused: problem };
  const found = lineFor(sql, memberId, edit.lineId);
  if (!("line" in found)) return found.applied;
  const { line } = found;
  const key: RowKey = { kind: "list_line", id: edit.lineId };
  if (!isLater(setter, { at: line.markdown_at, changeId: line.markdown_change_id })) {
    return { seq: nextSeq(sql), changed: [], unchanged: [key] };
  }
  const seq = nextSeq(sql);
  sql.exec(
    `UPDATE list_lines SET markdown = ?, markdown_at = ?, markdown_change_id = ?, seq = ?
     WHERE id = ?`,
    edit.markdown,
    setter.at,
    setter.changeId,
    seq,
    edit.lineId,
  );
  return { seq, changed: [key], unchanged: [] };
}

/** Moves a line under a task or an event in its space, or to the top, and among the lines and items
 *  there, unless a later move won. In the Budget space, a line keeps its parent, so it stays in its
 *  kind's section or its item's document. Moving a deleted line, or under a deleted item, does
 *  nothing. */
export function moveListLine(
  sql: SqlStorage,
  memberId: string,
  setter: Setter,
  move: ListLineMove,
): Applied {
  const problem = listLinePositionProblem(move.position);
  if (problem) return { refused: problem };
  const found = lineFor(sql, memberId, move.lineId);
  if (!("line" in found)) return found.applied;
  const { line } = found;
  const key: RowKey = { kind: "list_line", id: move.lineId };
  const parent = parentFor(sql, memberId, line.space_id, move.parentId);
  if ("refused" in parent) return parent;
  if (line.space_kind === "budget" && "parentId" in parent && parent.parentId !== line.parent_id) {
    return { refused: "In the Budget space, a line stays in its kind's section or its document." };
  }
  if ("gone" in parent || !isLater(setter, { at: line.place_at, changeId: line.place_change_id })) {
    return { seq: nextSeq(sql), changed: [], unchanged: [key] };
  }
  const seq = nextSeq(sql);
  sql.exec(
    `UPDATE list_lines SET parent_id = ?, position = ?, place_at = ?, place_change_id = ?, seq = ?
     WHERE id = ?`,
    parent.parentId,
    move.position,
    setter.at,
    setter.changeId,
    seq,
    move.lineId,
  );
  return { seq, changed: [key], unchanged: [] };
}

/** Deletes a line, leaving a tombstone that the members who see its space receive. Deleting it
 *  again has no effect. */
export function deleteListLine(sql: SqlStorage, memberId: string, remove: ListLineDelete): Applied {
  const found = lineFor(sql, memberId, remove.lineId);
  if (!("line" in found)) return found.applied;
  const seq = nextSeq(sql);
  buryLine(sql, remove.lineId, found.line.owner_id, seq);
  return { seq, changed: [{ kind: "list_line", id: remove.lineId }], unchanged: [] };
}

/** Turns a line into a task with the same id, space, parent, position and creator, titled
 *  `title`. Turning a deleted line has no effect. */
export function turnListLineIntoTask(
  sql: SqlStorage,
  memberId: string,
  setter: Setter,
  turn: ListLineToTask,
): Applied {
  const title = turn.title.trim();
  const problem = itemTitleProblem(title);
  if (problem) return { refused: problem };
  const found = lineFor(sql, memberId, turn.lineId);
  if (!("line" in found)) return found.applied;
  const { line } = found;
  if (line.space_kind === "budget") return { refused: "The Budget space holds no tasks." };

  const seq = nextSeq(sql);
  buryLine(sql, turn.lineId, line.owner_id, seq);
  sql.exec("DELETE FROM tombstones WHERE kind = 'item' AND id = ?", turn.lineId);
  insertItem(sql, {
    itemId: turn.lineId,
    kind: "task",
    spaceId: line.space_id,
    title,
    description: "",
    date: null,
    time: null,
    createdBy: line.created_by,
    createdAt: line.created_at,
    setter,
    seq,
    place: { parentId: line.parent_id, position: line.position },
  });
  const changed: RowKey[] = [
    { kind: "list_line", id: turn.lineId },
    { kind: "item", id: turn.lineId },
  ];
  return { seq, changed, unchanged: [] };
}

const notPlain =
  "Only a task with nothing to lose can be turned into a line: no ticks, stickers, date, or " +
  "anything under it.";

/** Turns a task with nothing to lose into a line with the same id, space, parent, position and
 *  creator, holding `markdown`. Refused for any other item, so a tick or a sticker added on another
 *  device meanwhile is never lost. Turning a deleted task has no effect. */
export function turnTaskIntoListLine(
  sql: SqlStorage,
  memberId: string,
  setter: Setter,
  turn: TaskToListLine,
): Applied {
  const problem = listLineProblem(turn.markdown);
  if (problem) return { refused: problem };
  const found = itemFor(sql, memberId, turn.itemId);
  if (!("item" in found)) return found.applied;
  const { item } = found;
  if (item.kind !== "task") return { refused: "Only a task can be turned into a line." };
  const [task] = sql
    .exec<TaskToTurn>(
      `SELECT items.position, items.created_by, items.created_at,
         EXISTS (SELECT 1 FROM completions WHERE item_id = items.id)
         OR EXISTS (SELECT 1 FROM stickers WHERE item_id = items.id)
         OR EXISTS (SELECT 1 FROM items AS under WHERE under.parent_id = items.id)
         OR EXISTS (SELECT 1 FROM list_lines WHERE parent_id = items.id) AS holds
       FROM items WHERE items.id = ?`,
      turn.itemId,
    )
    .toArray();
  if (!task || task.holds || item.date !== null) return { refused: notPlain };

  const seq = nextSeq(sql);
  sql.exec("DELETE FROM last_ticks WHERE item_id = ?", turn.itemId);
  sql.exec("DELETE FROM items WHERE id = ?", turn.itemId);
  sql.exec(
    "INSERT INTO tombstones (kind, id, visible_to, seq) VALUES ('item', ?, ?, ?)",
    turn.itemId,
    item.owner_id,
    seq,
  );
  sql.exec("DELETE FROM tombstones WHERE kind = 'list_line' AND id = ?", turn.itemId);
  insertLine(sql, {
    id: turn.itemId,
    spaceId: item.space_id,
    parentId: item.parent_id,
    position: task.position,
    markdown: turn.markdown,
    budgetKind: null,
    createdBy: task.created_by ?? memberId,
    createdAt: task.created_at,
    setter,
    seq,
  });
  const changed: RowKey[] = [
    { kind: "item", id: turn.itemId },
    { kind: "list_line", id: turn.itemId },
  ];
  return { seq, changed, unchanged: [] };
}

type TaskToTurn = {
  position: string;
  created_by: string | null;
  created_at: number;
  holds: number;
};

type LineRow = {
  space_id: string;
  parent_id: string | null;
  position: string;
  created_by: string;
  created_at: number;
  owner_id: string | null;
  space_kind: string;
  place_at: number;
  place_change_id: string;
  markdown_at: number;
  markdown_change_id: string;
};

function lineFor(
  sql: SqlStorage,
  memberId: string,
  lineId: string,
): { line: LineRow } | { applied: Applied } {
  const [line] = sql
    .exec<LineRow>(
      `SELECT list_lines.space_id, list_lines.parent_id, list_lines.position,
         list_lines.created_by, list_lines.created_at, spaces.owner_id,
         spaces.kind AS space_kind, list_lines.place_at, list_lines.place_change_id,
         list_lines.markdown_at, list_lines.markdown_change_id
       FROM list_lines JOIN spaces ON spaces.id = list_lines.space_id WHERE list_lines.id = ?`,
      lineId,
    )
    .toArray();
  if (line && sees(memberId, line)) return { line };
  const deleted =
    !line &&
    sql.exec("SELECT 1 FROM tombstones WHERE kind = 'list_line' AND id = ?", lineId).toArray()
      .length > 0;
  if (!deleted) return { applied: { refused: "There's no such line." } };
  const key: RowKey = { kind: "list_line", id: lineId };
  return { applied: { seq: nextSeq(sql), changed: [], unchanged: [key] } };
}

function parentFor(
  sql: SqlStorage,
  memberId: string,
  spaceId: string,
  parentId: string,
): { parentId: string | null } | { gone: true } | { refused: string } {
  if (parentId === "") return { parentId: null };
  const parent = findItem(sql, parentId);
  if (parent && canSee(sql, memberId, parent.spaceId)) {
    if (parent.spaceId !== spaceId) return { refused: "A line goes under an item in its space." };
    if (parent.kind === "note") return { refused: lineUnderNote };
    return { parentId };
  }
  const deleted =
    !parent &&
    sql.exec("SELECT 1 FROM tombstones WHERE kind = 'item' AND id = ?", parentId).toArray().length >
      0;
  return deleted ? { gone: true } : { refused: "There's no such item to go under." };
}

function insertLine(
  sql: SqlStorage,
  line: {
    id: string;
    spaceId: string;
    parentId: string | null;
    position: string;
    markdown: string;
    budgetKind: BudgetKindName | null;
    createdBy: string;
    createdAt: number;
    setter: Setter;
    seq: number;
  },
): void {
  const { at, changeId } = line.setter;
  sql.exec(
    `INSERT INTO list_lines (id, space_id, parent_id, position, place_at, place_change_id,
       markdown, markdown_at, markdown_change_id, created_by, created_at, seq, budget_kind)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    line.id,
    line.spaceId,
    line.parentId,
    line.position,
    at,
    changeId,
    line.markdown,
    at,
    changeId,
    line.createdBy,
    line.createdAt,
    line.seq,
    line.budgetKind,
  );
}

function buryLine(sql: SqlStorage, lineId: string, visibleTo: string | null, seq: number): void {
  sql.exec("DELETE FROM list_lines WHERE id = ?", lineId);
  sql.exec(
    "INSERT INTO tombstones (kind, id, visible_to, seq) VALUES ('list_line', ?, ?, ?)",
    lineId,
    visibleTo,
    seq,
  );
}

/** Moves each task's description into its document, as its first lines of text, one for each line
 *  of the description that isn't blank, before everything under it, and clears the description:
 *  tasks keep their words in their document. Does nothing when no task has a description. */
export function moveDescriptionsIntoDocuments(storage: DurableObjectStorage): void {
  const { sql } = storage;
  const tasks = sql
    .exec<{ id: string; space_id: string; description: string; created_by: string | null }>(
      `SELECT id, space_id, description, created_by FROM items
       WHERE kind = 'task' AND description != '' ORDER BY id`,
    )
    .toArray();
  if (tasks.length === 0) return;
  const seq = nextSeq(sql);
  const setter: Setter = { at: Date.now(), changeId: newId() };
  const [anyone] = sql
    .exec<{ id: string }>("SELECT id FROM members ORDER BY joined_at, id LIMIT 1")
    .toArray();
  for (const task of tasks) {
    const createdBy = task.created_by ?? anyone?.id;
    const paragraphs = task.description
      .split(/\r?\n/)
      .map((text) => text.trim())
      .filter((text) => text !== "");
    if (createdBy !== undefined && paragraphs.length > 0) {
      const [first] = sql
        .exec<{ position: string }>(
          `SELECT min(position) AS position FROM (
             SELECT position FROM items WHERE parent_id = ?
             UNION ALL SELECT position FROM list_lines WHERE parent_id = ?)`,
          task.id,
          task.id,
        )
        .toArray();
      const before = first?.position ?? null;
      let after: string | null = null;
      for (const text of paragraphs) {
        const position = orderBetween(after, before);
        insertLine(sql, {
          id: newId(),
          spaceId: task.space_id,
          parentId: task.id,
          position,
          markdown: textLineOf(text),
          budgetKind: null,
          createdBy,
          createdAt: setter.at,
          setter,
          seq,
        });
        after = position;
      }
    }
    sql.exec(
      `UPDATE items SET description = '', description_at = ?, description_change_id = ?, seq = ?
       WHERE id = ?`,
      setter.at,
      setter.changeId,
      seq,
      task.id,
    );
  }
}

function textLineOf(text: string): string {
  const write = (words: string) =>
    writeBlockMarkdown({
      kind: "paragraph",
      indent: 0,
      runs: [{ text: words, bold: false, italic: false }],
    });
  const whole = write(text);
  return listLineProblem(whole) === null ? whole : write(Array.from(text).slice(0, 5_000).join(""));
}

/** The space whose list shows a line or a task's title, by its id, or null for neither. */
export function spaceOfLine(sql: SqlStorage, lineId: string): string | null {
  const [row] = sql
    .exec<{ space_id: string }>(
      `SELECT space_id FROM list_lines WHERE id = ?
       UNION ALL SELECT space_id FROM items WHERE id = ?`,
      lineId,
      lineId,
    )
    .toArray();
  return row?.space_id ?? null;
}

/** The lines of a list, and the tasks whose titles, a change would change or take away while
 *  someone else may be writing there: a line's text, turning it, deleting it or moving it under
 *  another item, and a task's title, turning it or deleting it. */
export function listLinesTouchedBy(sql: SqlStorage, change: Change["change"]): string[] {
  switch (change.case) {
    case "listLineEdit":
    case "listLineDelete":
    case "listLineToTask":
      return [change.value.lineId];
    case "listLineMove": {
      const [line] = sql
        .exec<{ parent_id: string | null }>(
          "SELECT parent_id FROM list_lines WHERE id = ?",
          change.value.lineId,
        )
        .toArray();
      return line && (line.parent_id ?? "") !== change.value.parentId ? [change.value.lineId] : [];
    }
    case "itemSetTitle":
    case "itemDelete":
    case "taskToListLine":
      return [change.value.itemId];
    default:
      return [];
  }
}
