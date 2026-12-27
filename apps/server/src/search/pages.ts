import { byPosition, linkedItem, readText } from "@foyer/shared";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { first, inJson } from "../act";

/** An item or a space, as search reads it. `inside` is the name of what it's in, or empty for a
 *  space and in an Inbox. */
export type Page = {
  id: string;
  title: string;
  inside: string;
  isSpace: boolean;
  done: boolean;
  archived: boolean;
  lines: PageLine[];
};

/** What a line says, with the names of what it links to, and the words in its picture, with a line
 *  break between the picture's own lines. One of Google's description has no id. */
export type PageLine = { id: string; words: string; inPicture: string; isHeading: boolean };

type SpaceRow = { item_id: string; kind: SpaceKind; archived: number };

type ItemRow = {
  id: string;
  parent_id: string | null;
  space_id: string;
  title: string;
  google_description: string;
  done: number;
};

type LineRow = {
  id: string;
  parent_id: string;
  position: string;
  kind: LineKind;
  text: string;
  words: string | null;
  budget_kind: number;
};

type Named = { title: string; kind: SpaceKind | null };

type Item = ItemRow & Named & { archived: boolean };

const itemsWhere = `SELECT id, parent_id, space_id, title, google_description,
    task AND repeat = ''
      AND EXISTS (SELECT 1 FROM ticks WHERE item_id = items.id AND occurrence = '') AS done
  FROM items WHERE deleted_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM habits WHERE item_id = items.id
      AND (ended_at IS NOT NULL OR puzzle_of IS NOT NULL)) AND`;

const linesWhere = `SELECT id, parent_id, position, kind, text, words, budget_kind
  FROM lines WHERE deleted_at IS NULL AND`;

const spacesWhere = "SELECT item_id, kind, archived FROM spaces WHERE";

/** Everything a member can see, newest first, but for habits they deleted and their daily puzzle. */
export function pagesSeenBy(sql: SqlStorage, memberId: string): Page[] {
  const spaces = new Map(
    [...sql.exec<SpaceRow>(`${spacesWhere} shared = 1 OR owner_id = ?`, memberId)].map((space) => [
      space.item_id,
      space,
    ]),
  );
  const seen = JSON.stringify([...spaces.keys()]);
  const items = sql
    .exec<ItemRow>(`${itemsWhere} space_id ${inJson} ORDER BY id DESC`, seen)
    .toArray()
    .map((row) => itemFrom(row, spaces.get(row.space_id)));
  const lines = Map.groupBy(
    sql.exec<LineRow>(`${linesWhere} space_id ${inJson}`, seen),
    ({ parent_id }) => parent_id,
  );
  const named = new Map(items.map((item) => [item.id, item]));
  return items.map((item) => pageFrom(item, lines.get(item.id) ?? [], (id) => named.get(id)));
}

/** An item's page as everyone who sees it does, or null when it's deleted, as a habit that ended is,
 *  or a daily puzzle. A link to something that some of them can't see says nothing. */
export function pageOf(sql: SqlStorage, itemId: string): Page | null {
  const row = first<ItemRow>(sql, `${itemsWhere} id = ?`, itemId);
  if (!row) return null;
  const item = itemFrom(row, first<SpaceRow>(sql, `${spacesWhere} item_id = ?`, row.space_id));
  const lines = sql.exec<LineRow>(`${linesWhere} parent_id = ?`, itemId).toArray();
  return pageFrom(item, lines, (id) =>
    first<Named>(
      sql,
      `SELECT items.title, own.kind FROM items JOIN spaces ON spaces.item_id = items.space_id
       LEFT JOIN spaces AS own ON own.item_id = items.id
       WHERE items.id = ? AND items.deleted_at IS NULL
         AND (spaces.shared = 1 OR items.space_id = ?)`,
      id,
      item.space_id,
    ),
  );
}

function itemFrom(row: ItemRow, space: SpaceRow | null | undefined): Item {
  const kind = row.id === row.space_id ? (space?.kind ?? null) : null;
  return { ...row, kind, archived: space?.archived === 1 };
}

function pageFrom(
  item: Item,
  rows: LineRow[],
  find: (itemId: string) => Named | null | undefined,
): Page {
  const nameOfLinked = (itemId: string) => {
    const linked = find(itemId);
    return linked ? nameOf(linked) : "";
  };
  const lines = rows
    .sort((one, other) => one.budget_kind - other.budget_kind || byPosition(one, other))
    .map(({ id, kind, text, words }) => ({
      id,
      words: wordsOf(text, nameOfLinked),
      inPicture: words ?? "",
      isHeading: kind === LineKind.HEADING || kind === LineKind.SMALL_HEADING,
    }));
  const parent = item.parent_id === null ? null : find(item.parent_id);
  return {
    id: item.id,
    title: nameOf(item),
    inside: parent && parent.kind !== SpaceKind.INBOX ? nameOf(parent) : "",
    isSpace: item.kind !== null,
    done: item.done !== 0,
    archived: item.archived,
    lines: [...lines, ...describedBeside(item.google_description, lines)],
  };
}

function nameOf({ title, kind }: Named): string {
  if (kind === SpaceKind.INBOX) return "Inbox";
  if (kind === SpaceKind.BUDGET) return "Budget";
  if (kind === SpaceKind.HABITS) return "Habits";
  return title;
}

function wordsOf(text: string, nameOfLinked: (itemId: string) => string): string {
  return readText(text)
    .map((run) => {
      const linked = run.text === "" ? linkedItem(run.marks.at(-1) ?? "") : null;
      return linked === null ? run.text : nameOfLinked(linked);
    })
    .join("");
}

function describedBeside(description: string, lines: readonly PageLine[]): PageLine[] {
  const written = new Set(lines.map(({ words }) => words.trim()));
  return description
    .split("\n")
    .map((words) => words.trim())
    .filter((words) => words !== "" && !written.has(words))
    .map((words) => ({ id: "", words, inPicture: "", isHeading: false }));
}
