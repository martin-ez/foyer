import { create, fromBinary } from "@bufbuild/protobuf";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import { type BudgetKindName, budgetKindNamed } from "@foyer/shared";
import {
  BudgetDraftChangeKind,
  BudgetDraftChangeSchema,
  BudgetDraftSchema,
  BudgetDraftTarget,
  BudgetPlanSchema,
  BudgetVersionSchema,
} from "@foyer/shared/gen/foyer/budget/v1/budget_pb";
import {
  GoogleConnectionSchema,
  GoogleConnectionState,
  OtherCalendarSchema,
  OtherEventSchema,
} from "@foyer/shared/gen/foyer/calendar/v1/calendar_pb";
import { DebtStatementSchema } from "@foyer/shared/gen/foyer/debt/v1/debt_pb";
import { Input, type Stroke, StrokeSchema, Tool } from "@foyer/shared/gen/foyer/ink/v1/ink_pb";
import {
  BudgetKind,
  ItemKind,
  ItemSchema,
  RepeatFrom,
} from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { ListLineSchema } from "@foyer/shared/gen/foyer/lists/v1/lists_pb";
import { MemberSchema } from "@foyer/shared/gen/foyer/member/v1/member_pb";
import { PageKind, PageSchema } from "@foyer/shared/gen/foyer/page/v1/page_pb";
import { CalendarState, SpaceKind, SpaceSchema } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { StickerKind, StickerSchema } from "@foyer/shared/gen/foyer/sticker/v1/sticker_pb";
import { type Row, RowKind, RowSchema } from "@foyer/shared/gen/foyer/sync/v1/sync_pb";
import { CompletionSchema } from "@foyer/shared/gen/foyer/task/v1/task_pb";
import { TextBlockSchema, TextGroupSchema } from "@foyer/shared/gen/foyer/text/v1/text_pb";
import {
  draftItemOf,
  draftLineOf,
  type StoredItemFields,
  type StoredLineFields,
} from "./draft-fields";

/** Which row devices hold: its kind and its id. */
export type RowKey = {
  kind:
    | "member"
    | "space"
    | "page"
    | "item"
    | "sticker"
    | "completion"
    | "google_connection"
    | "text_group"
    | "text_block"
    | "stroke"
    | "other_calendar"
    | "other_event"
    | "list_line"
    | "debt_statement"
    | "budget_draft"
    | "budget_draft_change"
    | "budget_version";
  id: string;
};

/** A row as devices receive it, and who can see it: one member, or every member when null. */
export type VisibleRow = { row: Row; visibleTo: string | null };

/** At most this many rows go in one reply to a pull, unless one change alone changed more. */
export const pullReplyRowLimit = 500;

/** The number of the household's latest change. */
export function latestSeq(sql: SqlStorage): number {
  return sql.exec<{ seq: number }>("SELECT seq FROM household").one().seq;
}

/** Gives a change the next number in the household's sequence. The rows it changes keep that
 *  number as their `seq`. */
export function nextSeq(sql: SqlStorage): number {
  return sql.exec<{ seq: number }>("UPDATE household SET seq = seq + 1 RETURNING seq").one().seq;
}

/** Gives `count` changes the next numbers in the household's sequence, in order. */
export function nextSeqs(sql: SqlStorage, count: number): number[] {
  const last = sql
    .exec<{ seq: number }>("UPDATE household SET seq = seq + ? RETURNING seq", count)
    .one().seq;
  return Array.from({ length: count }, (_, index) => last - count + 1 + index);
}

const pulledTables = [
  ["members", "spaces", "pages", "google_connections"],
  ["items", "stickers", "completions", "tombstones", "hidden_rows"],
  ["text_groups", "text_blocks", "list_lines", "debt_statements"],
  ["other_calendars", "other_events"],
  ["budget_drafts", "budget_draft_changes", "budget_versions"],
];

/** The rows a member can see that changed after a cursor, oldest change first. The limit counts
 *  every row that changed, seen or not, and the rows that one change changed always come together,
 *  so a reply holds more than the limit only when a single change changed more rows than that. */
export function pullRows(
  sql: SqlStorage,
  memberId: string,
  cursor: number,
  limit = pullReplyRowLimit,
): { rows: Row[]; cursor: number; done: boolean } {
  const seqs = pulledTables
    .flatMap((tables) =>
      readAll<{ seq: number }>(
        sql,
        `${tables.map((table) => `SELECT seq FROM ${table} WHERE seq > ?`).join(" UNION ALL ")}
         ORDER BY seq LIMIT ?`,
        ...tables.map(() => cursor),
        limit + 1,
      ).map(({ seq }) => seq),
    )
    .sort((a, b) => a - b)
    .slice(0, limit + 1);

  const first = seqs[0];
  const beyondLimit = seqs[limit];
  if (first === undefined || beyondLimit === undefined) {
    const upTo = latestSeq(sql);
    return { rows: rowsBetween(sql, memberId, cursor, upTo), cursor: upTo, done: true };
  }
  const upTo = beyondLimit > first ? beyondLimit - 1 : beyondLimit;
  return { rows: rowsBetween(sql, memberId, cursor, upTo), cursor: upTo, done: false };
}

/** SQL for a list of values bound in its place as one JSON array, as in `id IN ${inJson}` bound to
 *  `JSON.stringify(ids)`, so that one statement covers any number of rows. */
export const inJson = "(SELECT value FROM json_each(?))";

function readAll<T>(sql: SqlStorage, query: string, ...bindings: unknown[]): T[] {
  const cursor = sql.exec(query, ...bindings);
  const names = cursor.columnNames;
  const rows: T[] = [];
  for (const values of cursor.raw()) {
    const row: Record<string, SqlStorageValue> = {};
    for (const [index, name] of names.entries()) row[name] = values[index] ?? null;
    rows.push(row as T);
  }
  return rows;
}

/** A deleted row's tombstone: the change that deleted it, and the member who could see it, or
 *  every member when null. */
export type Buried = RowKey & { visibleTo: string | null; seq: number };

/** Leaves tombstones for deleted rows. */
export function bury(sql: SqlStorage, rows: readonly Buried[]): void {
  if (rows.length === 0) return;
  sql.exec(
    `INSERT INTO tombstones (kind, id, visible_to, seq)
     SELECT value ->> 0, value ->> 1, value ->> 2, value ->> 3 FROM json_each(?)`,
    JSON.stringify(rows.map(({ kind, id, visibleTo, seq }) => [kind, id, visibleTo, seq])),
  );
}

/** The ids of some rows, by kind, each kind in the order its rows first come. */
export function idsByKind(keys: Iterable<RowKey>): Map<RowKey["kind"], string[]> {
  const byKind = new Map<RowKey["kind"], string[]>();
  for (const { kind, id } of keys) {
    const ids = byKind.get(kind);
    if (ids) ids.push(id);
    else byKind.set(kind, [id]);
  }
  return byKind;
}

/** The rows as they are now, each once, with who can see each. A row that no longer exists comes
 *  as deleted when the household keeps its tombstone, and is left out otherwise. */
export function readRows(sql: SqlStorage, keys: RowKey[]): VisibleRow[] {
  const unique = new Map(keys.map((key) => [keyOf(key), key]));
  const read = new Map<string, VisibleRow[]>();
  for (const [kind, ids] of idsByKind(unique.values())) {
    for (const [id, rows] of readRowsOfKind(sql, kind, ids)) read.set(keyOf({ kind, id }), rows);
  }
  return [...unique.keys()].flatMap((key) => read.get(key) ?? []);
}

function keyOf({ kind, id }: RowKey): string {
  return `${kind} ${id}`;
}

function readRowsOfKind(
  sql: SqlStorage,
  kind: RowKey["kind"],
  ids: readonly string[],
): Map<string, VisibleRow[]> {
  const json = JSON.stringify(ids);
  const read = new Map(readCurrentRows(sql, kind, json).map(([id, row]) => [id, [row]]));
  if (read.size > 0) {
    const hidden = sql
      .exec<Tombstone>(`${selectHiddenRows} WHERE kind = ? AND id IN ${inJson}`, kind, json)
      .toArray();
    for (const row of hidden) {
      const current = read.get(row.id);
      if (Number(current?.[0]?.row.seq) === row.seq) current?.push(deletedRow(row));
    }
  }
  const missing = ids.filter((id) => !read.has(id));
  if (missing.length === 0) return read;
  const tombstones = sql
    .exec<Tombstone>(
      `${selectTombstones} WHERE kind = ? AND id IN ${inJson}`,
      kind,
      JSON.stringify(missing),
    )
    .toArray();
  for (const tombstone of tombstones) read.set(tombstone.id, [deletedRow(tombstone)]);
  return read;
}

function readCurrentRows(
  sql: SqlStorage,
  kind: RowKey["kind"],
  ids: string,
): [string, VisibleRow][] {
  const readAs = <T extends { id: string }>(query: string, toRow: (row: T) => VisibleRow) =>
    sql
      .exec<T>(query, ids)
      .toArray()
      .map((row): [string, VisibleRow] => [row.id, toRow(row)]);
  switch (kind) {
    case "member":
      return readAs(`${selectMembers} WHERE id IN ${inJson}`, memberRow);
    case "space":
      return readAs(`${selectSpaces} WHERE spaces.id IN ${inJson}`, spaceRow);
    case "page":
      return readAs(`${selectPages} AND pages.id IN ${inJson}`, pageRow);
    case "item":
      return readAs(`${selectItems} WHERE items.id IN ${inJson}`, itemRow);
    case "sticker":
      return readAs(`${selectStickers} AND stickers.id IN ${inJson}`, stickerRow);
    case "completion":
      return readAs(`${selectCompletions} WHERE completions.id IN ${inJson}`, completionRow);
    case "google_connection":
      return sql
        .exec<GoogleConnectionRow>(`${selectGoogleConnections} WHERE member_id IN ${inJson}`, ids)
        .toArray()
        .map((row): [string, VisibleRow] => [row.member_id, googleConnectionRow(row)]);
    case "text_group":
      return readAs(`${selectTextGroups} AND text_groups.id IN ${inJson}`, textGroupRow);
    case "text_block":
      return readAs(`${selectTextBlocks} AND text_blocks.id IN ${inJson}`, textBlockRow);
    case "stroke":
      return readAs(`${selectStrokes} AND strokes.id IN ${inJson}`, strokeRow);
    case "other_calendar":
      return readAs(`${selectOtherCalendars} WHERE id IN ${inJson}`, otherCalendarRow);
    case "other_event":
      return readAs(`${selectOtherEvents} WHERE other_events.id IN ${inJson}`, otherEventRow);
    case "list_line":
      return readAs(`${selectListLines} WHERE list_lines.id IN ${inJson}`, listLineRow);
    case "debt_statement":
      return readAs(
        `${selectDebtStatements} WHERE debt_statements.id IN ${inJson}`,
        debtStatementRow,
      );
    case "budget_draft":
      return readAs(`${selectBudgetDrafts} WHERE id IN ${inJson}`, budgetDraftRow);
    case "budget_draft_change":
      return readAs(`${selectBudgetDraftChanges} WHERE id IN ${inJson}`, budgetDraftChangeRow);
    case "budget_version":
      return readAs(`${selectBudgetVersions} WHERE id IN ${inJson}`, budgetVersionRow);
  }
}

/** The strokes on a page that haven't been erased, in the order they were drawn. */
export function strokesOnPage(sql: SqlStorage, pageId: string): Stroke[] {
  return sql
    .exec<StrokeRow>(
      `${selectStrokes} AND strokes.page_id = ? AND strokes.samples IS NOT NULL
       ORDER BY strokes.drawn_at, strokes.id`,
      pageId,
    )
    .toArray()
    .flatMap((stroke) => {
      const { row } = strokeRow(stroke).row;
      return row.case === "stroke" ? [row.value] : [];
    });
}

/** The strokes on a page that changed after one change and up to another, oldest first. */
export function strokesOnPageBetween(
  sql: SqlStorage,
  pageId: string,
  after: number,
  upTo: number,
): Row[] {
  return sql
    .exec<StrokeRow>(
      `${selectStrokes} AND strokes.page_id = ? AND strokes.seq > ? AND strokes.seq <= ?
       ORDER BY strokes.seq`,
      pageId,
      after,
      upTo,
    )
    .toArray()
    .map((stroke) => strokeRow(stroke).row);
}

type MemberRow = { id: string; name: string; seq: number };

type SpaceRow = {
  id: string;
  kind: "inbox" | "personal" | "shared" | "budget";
  owner_id: string | null;
  name: string | null;
  seq: number;
  calendar_member_id: string | null;
  calendar_holder_state: "connected" | "needs_reconnecting" | null;
  archived: number;
  colour: string;
  show_done: number;
  currency: string;
};

type GoogleConnectionRow = {
  member_id: string;
  state: "connected" | "needs_reconnecting";
  seq: number;
};

type PageRow = {
  id: string;
  kind: "month" | "week" | "day" | "item";
  item_id: string | null;
  width: number;
  height: number;
  changed_at: number | null;
  guides: string;
  seq: number;
  owner_id: string | null;
};

type ItemRow = {
  id: string;
  kind: "task" | "event" | "note" | "budget";
  space_id: string;
  title: string;
  description: string;
  date: string | null;
  time: string | null;
  repeat: string | null;
  repeat_from: "schedule" | "completion" | null;
  parent_id: string | null;
  created_by: string | null;
  created_at: number;
  starts_on: string | null;
  ends_on: string | null;
  starts_at: number | null;
  ends_at: number | null;
  series_id: string | null;
  position: string;
  budget_kind: BudgetKindName | null;
  amount: number | null;
  paid_by_hand: number;
  seq: number;
  owner_id: string | null;
};

type ListLineRow = {
  id: string;
  space_id: string;
  parent_id: string | null;
  position: string;
  markdown: string;
  created_by: string;
  created_at: number;
  budget_kind: BudgetKindName | null;
  seq: number;
  owner_id: string | null;
};

type StickerRow = {
  id: string;
  page_id: string;
  x: number;
  y: number;
  height: number;
  kind: "task" | "event" | "note" | "image";
  item_id: string | null;
  occurrence: string | null;
  placed_at: number;
  placed_by: string;
  seq: number;
  image_id: string | null;
  caption: string;
  image_width: number;
  image_height: number;
  owner_id: string | null;
};

type CompletionRow = {
  id: string;
  item_id: string;
  occurrence: string;
  done_at: number;
  done_by: string;
  seq: number;
  owner_id: string | null;
};

type DebtStatementRow = {
  id: string;
  item_id: string;
  day: string;
  balance: number;
  rate: number | null;
  set_at: number;
  set_by: string;
  seq: number;
  owner_id: string | null;
};

type BudgetDraftRow = {
  id: string;
  name: string;
  made_by: string;
  made_at: number;
  closed_at: number | null;
  seq: number;
};

type BudgetDraftChangeRow = {
  id: string;
  draft_id: string;
  target: "item" | "line";
  target_id: string;
  change: "add" | "edit" | "remove";
  fields: string;
  seq: number;
};

type BudgetVersionRow = {
  id: string;
  draft_id: string;
  draft_name: string;
  made_by: string;
  made_at: number;
  plan: ArrayBuffer;
  seq: number;
};

type TextGroupRow = {
  id: string;
  page_id: string;
  x: number;
  y: number;
  width: number;
  placed_at: number;
  placed_by: string;
  created_by: string;
  created_at: number;
  seq: number;
  owner_id: string | null;
};

type TextBlockRow = {
  id: string;
  group_id: string;
  block_order: string;
  markdown: string;
  created_by: string;
  created_at: number;
  seq: number;
  owner_id: string | null;
};

type StrokeRow = {
  id: string;
  page_id: string;
  drawn_at: number;
  drawn_by: string;
  input: "pencil" | "finger" | "mouse" | "stylus";
  tool: "pen" | "monoline";
  colour: number;
  size: number;
  samples: ArrayBuffer | null;
  seq: number;
  owner_id: string | null;
};

type OtherCalendarRow = { id: string; member_id: string; name: string; seq: number };

type OtherEventRow = {
  id: string;
  calendar_id: string;
  title: string;
  starts_on: string | null;
  ends_on: string | null;
  starts_at: number | null;
  ends_at: number | null;
  seq: number;
  member_id: string;
};

type Tombstone = { kind: RowKey["kind"]; id: string; visible_to: string | null; seq: number };

const memberColumns = "id, name, seq";

const selectMembers = `SELECT ${memberColumns} FROM members`;

const selectSpaces = `SELECT spaces.id, spaces.kind, spaces.owner_id, spaces.name, spaces.seq,
  spaces.archived, spaces.colour, spaces.show_done, space_calendars.member_id AS calendar_member_id,
  google_connections.state AS calendar_holder_state,
  CASE spaces.kind WHEN 'budget' THEN (SELECT currency FROM household) ELSE '' END AS currency
  FROM spaces LEFT JOIN space_calendars ON space_calendars.space_id = spaces.id
  LEFT JOIN google_connections ON google_connections.member_id = space_calendars.member_id`;

const selectGoogleConnections = "SELECT member_id, state, seq FROM google_connections";

/** Joins each of the `pages` to the space whose members see it, as `spaces`: an item page's
 *  item's. Calendar pages have none, as every member sees them. */
export const joinPageSpace = `LEFT JOIN items AS page_items ON page_items.id = pages.item_id
  LEFT JOIN spaces ON spaces.id = page_items.space_id`;

const pagesWithOwner = `pages ${joinPageSpace}
  WHERE (pages.kind != 'item' OR page_items.id IS NOT NULL)`;

const pageSeenBy = "(spaces.owner_id IS NULL OR spaces.owner_id = ?)";

const selectPages = `SELECT pages.id, pages.kind, pages.item_id, pages.width, pages.height,
  pages.changed_at, pages.guides, pages.seq, spaces.owner_id FROM ${pagesWithOwner}`;

const itemsWithOwner = "items JOIN spaces ON spaces.id = items.space_id";

const itemSeenBy = "(spaces.owner_id IS NULL OR spaces.owner_id = ?)";

const itemColumns = `items.id, items.kind, items.space_id, items.title, items.description,
  items.date, items.time, items.repeat, items.repeat_from, items.parent_id, items.created_by, items.created_at,
  items.starts_on, items.ends_on, items.starts_at, items.ends_at, items.series_id, items.position,
  items.budget_kind, items.amount, items.paid_by_hand, items.seq`;

const selectItems = `SELECT ${itemColumns}, spaces.owner_id FROM ${itemsWithOwner}`;

const listLineColumns = `list_lines.id, list_lines.space_id, list_lines.parent_id,
  list_lines.position, list_lines.markdown, list_lines.created_by, list_lines.created_at,
  list_lines.budget_kind, list_lines.seq`;

const selectListLines = `SELECT ${listLineColumns}, spaces.owner_id
  FROM list_lines JOIN spaces ON spaces.id = list_lines.space_id`;

const stickersWithOwner = `stickers JOIN pages ON pages.id = stickers.page_id ${joinPageSpace}
  WHERE (pages.kind != 'item' OR page_items.id IS NOT NULL)`;

const stickerColumns = `stickers.id, stickers.page_id, stickers.x, stickers.y, stickers.height, stickers.kind,
  stickers.item_id, stickers.occurrence, stickers.placed_at, stickers.placed_by, stickers.seq,
  stickers.image_id, stickers.caption, stickers.image_width, stickers.image_height`;

const selectStickers = `SELECT ${stickerColumns}, spaces.owner_id FROM ${stickersWithOwner}`;

const completionsWithOwner = `completions JOIN items ON items.id = completions.item_id
  JOIN spaces ON spaces.id = items.space_id`;

const completionColumns = `completions.id, completions.item_id, completions.occurrence,
  completions.done_at, completions.done_by, completions.seq`;

const selectCompletions = `SELECT ${completionColumns}, spaces.owner_id FROM ${completionsWithOwner}`;

const debtStatementColumns = `debt_statements.id, debt_statements.item_id, debt_statements.day,
  debt_statements.balance, debt_statements.rate, debt_statements.set_at, debt_statements.set_by,
  debt_statements.seq`;

const selectDebtStatements = `SELECT ${debtStatementColumns}, spaces.owner_id FROM debt_statements
  JOIN items ON items.id = debt_statements.item_id JOIN spaces ON spaces.id = items.space_id`;

const budgetDraftColumns = "id, name, made_by, made_at, closed_at, seq";

const selectBudgetDrafts = `SELECT ${budgetDraftColumns} FROM budget_drafts`;

const budgetDraftChangeColumns = "id, draft_id, target, target_id, change, fields, seq";

const selectBudgetDraftChanges = `SELECT ${budgetDraftChangeColumns} FROM budget_draft_changes`;

const budgetVersionColumns = "id, draft_id, draft_name, made_by, made_at, plan, seq";

const selectBudgetVersions = `SELECT ${budgetVersionColumns} FROM budget_versions`;

const textGroupsWithOwner = `text_groups JOIN pages ON pages.id = text_groups.page_id
  ${joinPageSpace} WHERE (pages.kind != 'item' OR page_items.id IS NOT NULL)`;

const textGroupColumns = `text_groups.id, text_groups.page_id, text_groups.x, text_groups.y,
  text_groups.width, text_groups.placed_at, text_groups.placed_by, text_groups.created_by,
  text_groups.created_at, text_groups.seq`;

const selectTextGroups = `SELECT ${textGroupColumns}, spaces.owner_id FROM ${textGroupsWithOwner}`;

const textBlocksWithOwner = `text_blocks JOIN text_groups ON text_groups.id = text_blocks.group_id
  JOIN pages ON pages.id = text_groups.page_id ${joinPageSpace}
  WHERE (pages.kind != 'item' OR page_items.id IS NOT NULL)`;

const textBlockColumns = `text_blocks.id, text_blocks.group_id, text_blocks.block_order,
  text_blocks.markdown, text_blocks.created_by, text_blocks.created_at, text_blocks.seq`;

const selectTextBlocks = `SELECT ${textBlockColumns}, spaces.owner_id FROM ${textBlocksWithOwner}`;

const strokesWithOwner = `strokes JOIN pages ON pages.id = strokes.page_id ${joinPageSpace}
  WHERE (pages.kind != 'item' OR page_items.id IS NOT NULL)`;

const selectStrokes = `SELECT strokes.id, strokes.page_id, strokes.drawn_at, strokes.drawn_by,
  strokes.input, strokes.tool, strokes.colour, strokes.size, strokes.samples, strokes.seq,
  spaces.owner_id
  FROM ${strokesWithOwner}`;

const seenSpacesAmong = `SELECT id, owner_id FROM spaces
  WHERE id IN ${inJson} AND (owner_id IS NULL OR owner_id = ?)`;

const seenPagesAmong = `SELECT pages.id, spaces.owner_id FROM ${pagesWithOwner}
  AND pages.id IN ${inJson} AND ${pageSeenBy}`;

const seenItemsAmong = `SELECT items.id, spaces.owner_id FROM ${itemsWithOwner}
  WHERE items.id IN ${inJson} AND ${itemSeenBy}`;

const seenTextGroupsAmong = `SELECT text_groups.id, spaces.owner_id FROM ${textGroupsWithOwner}
  AND text_groups.id IN ${inJson} AND ${pageSeenBy}`;

const selectOtherCalendars = "SELECT id, member_id, name, seq FROM other_calendars";

const selectOtherEvents = `SELECT other_events.id, other_events.calendar_id, other_events.title,
  other_events.starts_on, other_events.ends_on, other_events.starts_at, other_events.ends_at,
  other_events.seq, other_calendars.member_id
  FROM other_events JOIN other_calendars ON other_calendars.id = other_events.calendar_id`;

const selectTombstones = "SELECT kind, id, visible_to, seq FROM tombstones";

const selectHiddenRows = "SELECT kind, id, member_id AS visible_to, seq FROM hidden_rows";

const spaceKinds = {
  inbox: SpaceKind.INBOX,
  personal: SpaceKind.PERSONAL,
  shared: SpaceKind.SHARED,
  budget: SpaceKind.BUDGET,
} as const;

const pageKinds = {
  month: PageKind.MONTH,
  week: PageKind.WEEK,
  day: PageKind.DAY,
  item: PageKind.ITEM,
} as const;

const itemKinds = {
  task: ItemKind.TASK,
  event: ItemKind.EVENT,
  note: ItemKind.NOTE,
  budget: ItemKind.BUDGET,
} as const;

const repeatFroms = {
  schedule: RepeatFrom.SCHEDULE,
  completion: RepeatFrom.COMPLETION,
} as const;

const stickerKinds = {
  task: StickerKind.TASK,
  event: StickerKind.EVENT,
  note: StickerKind.NOTE,
  image: StickerKind.IMAGE,
} as const;

const rowKinds = {
  member: RowKind.MEMBER,
  space: RowKind.SPACE,
  page: RowKind.PAGE,
  item: RowKind.ITEM,
  sticker: RowKind.STICKER,
  completion: RowKind.COMPLETION,
  google_connection: RowKind.GOOGLE_CONNECTION,
  text_group: RowKind.TEXT_GROUP,
  text_block: RowKind.TEXT_BLOCK,
  stroke: RowKind.STROKE,
  other_calendar: RowKind.OTHER_CALENDAR,
  other_event: RowKind.OTHER_EVENT,
  list_line: RowKind.LIST_LINE,
  debt_statement: RowKind.DEBT_STATEMENT,
  budget_draft: RowKind.BUDGET_DRAFT,
  budget_draft_change: RowKind.BUDGET_DRAFT_CHANGE,
  budget_version: RowKind.BUDGET_VERSION,
} as const;

const googleConnectionStates = {
  connected: GoogleConnectionState.CONNECTED,
  needs_reconnecting: GoogleConnectionState.NEEDS_RECONNECTING,
} as const;

function rowsBetween(sql: SqlStorage, memberId: string, after: number, upTo: number): Row[] {
  const changedIn = <T>(table: string, columns: string) =>
    readAll<T>(sql, `SELECT ${columns} FROM ${table} WHERE seq > ? AND seq <= ?`, after, upTo);
  const seenAmong = (query: string) => (ids: string[]) =>
    readAll<SeenParent>(sql, query, JSON.stringify(ids), memberId);

  const members = changedIn<MemberRow>("members", memberColumns).map(memberRow);
  const spaces = readAll<SpaceRow>(
    sql,
    `${selectSpaces} WHERE spaces.seq > ? AND spaces.seq <= ?
     AND (spaces.owner_id IS NULL OR spaces.owner_id = ?)`,
    after,
    upTo,
    memberId,
  ).map(spaceRow);
  const pages = readAll<PageRow>(
    sql,
    `${selectPages} AND pages.seq > ? AND pages.seq <= ? AND ${pageSeenBy}`,
    after,
    upTo,
    memberId,
  ).map(pageRow);
  const items = keepSeen(
    changedIn<Unowned<ItemRow>>("items", itemColumns),
    (item) => item.space_id,
    seenAmong(seenSpacesAmong),
  ).map(itemRow);
  const listLines = keepSeen(
    changedIn<Unowned<ListLineRow>>("list_lines", listLineColumns),
    (line) => line.space_id,
    seenAmong(seenSpacesAmong),
  ).map(listLineRow);
  const stickers = keepSeen(
    changedIn<Unowned<StickerRow>>("stickers", stickerColumns),
    (sticker) => sticker.page_id,
    seenAmong(seenPagesAmong),
  ).map(stickerRow);
  const completions = keepSeen(
    changedIn<Unowned<CompletionRow>>("completions", completionColumns),
    (completion) => completion.item_id,
    seenAmong(seenItemsAmong),
  ).map(completionRow);
  const debtStatements = keepSeen(
    changedIn<Unowned<DebtStatementRow>>("debt_statements", debtStatementColumns),
    (statement) => statement.item_id,
    seenAmong(seenItemsAmong),
  ).map(debtStatementRow);
  const budgetDrafts = changedIn<BudgetDraftRow>("budget_drafts", budgetDraftColumns).map(
    budgetDraftRow,
  );
  const budgetDraftChanges = changedIn<BudgetDraftChangeRow>(
    "budget_draft_changes",
    budgetDraftChangeColumns,
  ).map(budgetDraftChangeRow);
  const budgetVersions = changedIn<BudgetVersionRow>("budget_versions", budgetVersionColumns).map(
    budgetVersionRow,
  );
  const googleConnections = readAll<GoogleConnectionRow>(
    sql,
    `${selectGoogleConnections} WHERE seq > ? AND seq <= ? AND member_id = ?`,
    after,
    upTo,
    memberId,
  ).map(googleConnectionRow);
  const textGroups = keepSeen(
    changedIn<Unowned<TextGroupRow>>("text_groups", textGroupColumns),
    (group) => group.page_id,
    seenAmong(seenPagesAmong),
  ).map(textGroupRow);
  const textBlocks = keepSeen(
    changedIn<Unowned<TextBlockRow>>("text_blocks", textBlockColumns),
    (block) => block.group_id,
    seenAmong(seenTextGroupsAmong),
  ).map(textBlockRow);
  const otherCalendars = readAll<OtherCalendarRow>(
    sql,
    `${selectOtherCalendars} WHERE seq > ? AND seq <= ? AND member_id = ?`,
    after,
    upTo,
    memberId,
  ).map(otherCalendarRow);
  const otherEvents = readAll<OtherEventRow>(
    sql,
    `${selectOtherEvents} WHERE other_events.seq > ? AND other_events.seq <= ?
     AND other_calendars.member_id = ?`,
    after,
    upTo,
    memberId,
  ).map(otherEventRow);
  const tombstones = readAll<Tombstone>(
    sql,
    `${selectTombstones} WHERE seq > ? AND seq <= ? AND (visible_to IS NULL OR visible_to = ?)`,
    after,
    upTo,
    memberId,
  ).map(deletedRow);
  const hidden = readAll<Tombstone>(
    sql,
    `${selectHiddenRows} WHERE seq > ? AND seq <= ? AND member_id = ?`,
    after,
    upTo,
    memberId,
  ).map(deletedRow);
  return [
    ...members,
    ...spaces,
    ...pages,
    ...items,
    ...listLines,
    ...stickers,
    ...completions,
    ...debtStatements,
    ...budgetDrafts,
    ...budgetDraftChanges,
    ...budgetVersions,
    ...googleConnections,
    ...textGroups,
    ...textBlocks,
    ...otherCalendars,
    ...otherEvents,
    ...tombstones,
    ...hidden,
  ]
    .map(({ row }) => row)
    .sort((a, b) => Number(a.seq - b.seq));
}

type Unowned<T extends { owner_id: string | null }> = Omit<T, "owner_id">;

type SeenParent = { id: string; owner_id: string | null };

function keepSeen<T>(
  rows: T[],
  parentOf: (row: T) => string,
  seen: (ids: string[]) => SeenParent[],
): (T & { owner_id: string | null })[] {
  if (rows.length === 0) return [];
  const owners = new Map(
    seen([...new Set(rows.map(parentOf))]).map(({ id, owner_id }) => [id, owner_id]),
  );
  return rows.flatMap((row) => {
    const owner = owners.get(parentOf(row));
    return owner === undefined ? [] : [{ ...row, owner_id: owner }];
  });
}

function memberRow({ id, name, seq }: MemberRow): VisibleRow {
  const member = create(MemberSchema, { id, name });
  return {
    row: create(RowSchema, { seq: BigInt(seq), row: { case: "member", value: member } }),
    visibleTo: null,
  };
}

function spaceRow(space: SpaceRow): VisibleRow {
  const value = create(SpaceSchema, {
    id: space.id,
    kind: spaceKinds[space.kind],
    ownerId: space.owner_id ?? "",
    name: space.name ?? "",
    calendarMemberId: space.calendar_member_id ?? "",
    calendarState: calendarStateOf(space),
    archived: space.archived !== 0,
    colour: space.colour,
    showDone: space.show_done !== 0,
    currency: space.currency,
  });
  return {
    row: create(RowSchema, { seq: BigInt(space.seq), row: { case: "space", value } }),
    visibleTo: space.owner_id,
  };
}

function calendarStateOf(space: SpaceRow): CalendarState {
  if (space.calendar_member_id === null) return CalendarState.NONE;
  return space.calendar_holder_state === "connected" ? CalendarState.SYNCING : CalendarState.PAUSED;
}

function googleConnectionRow(connection: GoogleConnectionRow): VisibleRow {
  const value = create(GoogleConnectionSchema, {
    memberId: connection.member_id,
    state: googleConnectionStates[connection.state],
  });
  return {
    row: create(RowSchema, {
      seq: BigInt(connection.seq),
      row: { case: "googleConnection", value },
    }),
    visibleTo: connection.member_id,
  };
}

function pageRow(page: PageRow): VisibleRow {
  const value = create(PageSchema, {
    id: page.id,
    kind: pageKinds[page.kind],
    itemId: page.item_id ?? "",
    width: page.width,
    height: page.height,
    ...(page.changed_at === null ? {} : { changedAt: timestampFromMs(page.changed_at) }),
    guides: page.guides,
  });
  return {
    row: create(RowSchema, { seq: BigInt(page.seq), row: { case: "page", value } }),
    visibleTo: page.owner_id,
  };
}

function itemRow(item: ItemRow): VisibleRow {
  const value = create(ItemSchema, {
    id: item.id,
    kind: itemKinds[item.kind],
    spaceId: item.space_id,
    title: item.title,
    description: item.description,
    date: item.date ?? "",
    time: item.time ?? "",
    repeat: item.repeat ?? "",
    repeatFrom: item.repeat_from ? repeatFroms[item.repeat_from] : RepeatFrom.UNSPECIFIED,
    parentId: item.parent_id ?? "",
    createdBy: item.created_by ?? "",
    createdAt: timestampFromMs(item.created_at),
    startsOn: item.starts_on ?? "",
    endsOn: item.ends_on ?? "",
    ...(item.starts_at === null ? {} : { startsAt: timestampFromMs(item.starts_at) }),
    ...(item.ends_at === null ? {} : { endsAt: timestampFromMs(item.ends_at) }),
    seriesId: item.series_id ?? "",
    position: item.position,
    budgetKind: item.budget_kind ? budgetKindNamed(item.budget_kind) : BudgetKind.UNSPECIFIED,
    amount: BigInt(item.amount ?? 0),
    paidByHand: item.paid_by_hand !== 0,
  });
  return {
    row: create(RowSchema, { seq: BigInt(item.seq), row: { case: "item", value } }),
    visibleTo: item.owner_id,
  };
}

function listLineRow(line: ListLineRow): VisibleRow {
  const value = create(ListLineSchema, {
    id: line.id,
    spaceId: line.space_id,
    parentId: line.parent_id ?? "",
    position: line.position,
    markdown: line.markdown,
    createdBy: line.created_by,
    createdAt: timestampFromMs(line.created_at),
    budgetKind: line.budget_kind ? budgetKindNamed(line.budget_kind) : BudgetKind.UNSPECIFIED,
  });
  return {
    row: create(RowSchema, { seq: BigInt(line.seq), row: { case: "listLine", value } }),
    visibleTo: line.owner_id,
  };
}

function stickerRow(sticker: StickerRow): VisibleRow {
  const value = create(StickerSchema, {
    id: sticker.id,
    pageId: sticker.page_id,
    x: sticker.x,
    y: sticker.y,
    height: sticker.height,
    kind: stickerKinds[sticker.kind],
    itemId: sticker.item_id ?? "",
    placedAt: timestampFromMs(sticker.placed_at),
    placedBy: sticker.placed_by,
    occurrence: sticker.occurrence ?? "",
    imageId: sticker.image_id ?? "",
    caption: sticker.caption,
    imageWidth: sticker.image_width,
    imageHeight: sticker.image_height,
  });
  return {
    row: create(RowSchema, { seq: BigInt(sticker.seq), row: { case: "sticker", value } }),
    visibleTo: sticker.owner_id,
  };
}

function completionRow(completion: CompletionRow): VisibleRow {
  const value = create(CompletionSchema, {
    id: completion.id,
    itemId: completion.item_id,
    occurrence: completion.occurrence,
    doneAt: timestampFromMs(completion.done_at),
    doneBy: completion.done_by,
  });
  return {
    row: create(RowSchema, { seq: BigInt(completion.seq), row: { case: "completion", value } }),
    visibleTo: completion.owner_id,
  };
}

function debtStatementRow(statement: DebtStatementRow): VisibleRow {
  const value = create(DebtStatementSchema, {
    id: statement.id,
    itemId: statement.item_id,
    on: statement.day,
    balance: BigInt(statement.balance),
    ...(statement.rate === null ? {} : { rate: statement.rate }),
    setAt: timestampFromMs(statement.set_at),
    setBy: statement.set_by,
  });
  return {
    row: create(RowSchema, {
      seq: BigInt(statement.seq),
      row: { case: "debtStatement", value },
    }),
    visibleTo: statement.owner_id,
  };
}

function budgetDraftRow(draft: BudgetDraftRow): VisibleRow {
  const value = create(BudgetDraftSchema, {
    id: draft.id,
    name: draft.name,
    madeBy: draft.made_by,
    madeAt: timestampFromMs(draft.made_at),
    ...(draft.closed_at === null ? {} : { closedAt: timestampFromMs(draft.closed_at) }),
  });
  return {
    row: create(RowSchema, { seq: BigInt(draft.seq), row: { case: "budgetDraft", value } }),
    visibleTo: null,
  };
}

const draftTargets = { item: BudgetDraftTarget.ITEM, line: BudgetDraftTarget.LINE } as const;

const draftChangeKinds = {
  add: BudgetDraftChangeKind.ADD,
  edit: BudgetDraftChangeKind.EDIT,
  remove: BudgetDraftChangeKind.REMOVE,
} as const;

function budgetDraftChangeRow(change: BudgetDraftChangeRow): VisibleRow {
  const stored: unknown = JSON.parse(change.fields);
  const value = create(BudgetDraftChangeSchema, {
    id: change.id,
    draftId: change.draft_id,
    targetId: change.target_id,
    target: draftTargets[change.target],
    change: draftChangeKinds[change.change],
    fields:
      change.change === "remove"
        ? { case: undefined }
        : change.target === "item"
          ? { case: "item", value: draftItemOf(stored as StoredItemFields) }
          : { case: "line", value: draftLineOf(stored as StoredLineFields) },
  });
  return {
    row: create(RowSchema, { seq: BigInt(change.seq), row: { case: "budgetDraftChange", value } }),
    visibleTo: null,
  };
}

function budgetVersionRow(version: BudgetVersionRow): VisibleRow {
  const value = create(BudgetVersionSchema, {
    id: version.id,
    draftId: version.draft_id,
    draftName: version.draft_name,
    madeBy: version.made_by,
    madeAt: timestampFromMs(version.made_at),
    plan: fromBinary(BudgetPlanSchema, new Uint8Array(version.plan)),
  });
  return {
    row: create(RowSchema, { seq: BigInt(version.seq), row: { case: "budgetVersion", value } }),
    visibleTo: null,
  };
}

function textGroupRow(group: TextGroupRow): VisibleRow {
  const value = create(TextGroupSchema, {
    id: group.id,
    pageId: group.page_id,
    x: group.x,
    y: group.y,
    width: group.width,
    placedAt: timestampFromMs(group.placed_at),
    placedBy: group.placed_by,
    createdBy: group.created_by,
    createdAt: timestampFromMs(group.created_at),
  });
  return {
    row: create(RowSchema, { seq: BigInt(group.seq), row: { case: "textGroup", value } }),
    visibleTo: group.owner_id,
  };
}

function textBlockRow(block: TextBlockRow): VisibleRow {
  const value = create(TextBlockSchema, {
    id: block.id,
    groupId: block.group_id,
    order: block.block_order,
    markdown: block.markdown,
    createdBy: block.created_by,
    createdAt: timestampFromMs(block.created_at),
  });
  return {
    row: create(RowSchema, { seq: BigInt(block.seq), row: { case: "textBlock", value } }),
    visibleTo: block.owner_id,
  };
}

const inputs = {
  pencil: Input.PENCIL,
  finger: Input.FINGER,
  mouse: Input.MOUSE,
  stylus: Input.STYLUS,
} as const;

const tools = { pen: Tool.PEN, monoline: Tool.MONOLINE } as const;

function strokeRow(stroke: StrokeRow): VisibleRow {
  const seq = BigInt(stroke.seq);
  const visible = { visibleTo: stroke.owner_id };
  if (stroke.samples === null) {
    const value = { kind: RowKind.STROKE, id: stroke.id };
    return { row: create(RowSchema, { seq, row: { case: "deleted", value } }), ...visible };
  }
  const value = create(StrokeSchema, {
    id: stroke.id,
    pageId: stroke.page_id,
    drawnAt: timestampFromMs(stroke.drawn_at),
    drawnBy: stroke.drawn_by,
    input: inputs[stroke.input],
    tool: tools[stroke.tool],
    colour: stroke.colour,
    size: stroke.size,
    samples: new Uint8Array(stroke.samples),
  });
  return { row: create(RowSchema, { seq, row: { case: "stroke", value } }), ...visible };
}

function otherCalendarRow(calendar: OtherCalendarRow): VisibleRow {
  const value = create(OtherCalendarSchema, {
    id: calendar.id,
    memberId: calendar.member_id,
    name: calendar.name,
  });
  return {
    row: create(RowSchema, { seq: BigInt(calendar.seq), row: { case: "otherCalendar", value } }),
    visibleTo: calendar.member_id,
  };
}

function otherEventRow(event: OtherEventRow): VisibleRow {
  const value = create(OtherEventSchema, {
    id: event.id,
    calendarId: event.calendar_id,
    title: event.title,
    startsOn: event.starts_on ?? "",
    endsOn: event.ends_on ?? "",
    ...(event.starts_at === null ? {} : { startsAt: timestampFromMs(event.starts_at) }),
    ...(event.ends_at === null ? {} : { endsAt: timestampFromMs(event.ends_at) }),
  });
  return {
    row: create(RowSchema, { seq: BigInt(event.seq), row: { case: "otherEvent", value } }),
    visibleTo: event.member_id,
  };
}

function deletedRow(tombstone: Tombstone): VisibleRow {
  const value = { kind: rowKinds[tombstone.kind], id: tombstone.id };
  return {
    row: create(RowSchema, { seq: BigInt(tombstone.seq), row: { case: "deleted", value } }),
    visibleTo: tombstone.visible_to,
  };
}
