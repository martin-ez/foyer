import { byPosition, linkedItem, readText } from "@foyer/shared/documents";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";

/** Something search can find: an item or a space, with what its page says. `twins` are the other
 *  dates of the same event, which a copy keeps as items of their own. */
export type Page = {
  id: string;
  title: string;
  isSpace: boolean;
  parentTitle: string;
  spaceTitle: string;
  done: boolean;
  archived: boolean;
  lines: PageLine[];
  twins: string[];
};

export type PageLine = { id: string; isHeading: boolean; words: string; pictureId: string };

type ItemRow = {
  id: string;
  parent_id: string | null;
  space_id: string;
  title: string;
  task: number;
  repeat: string;
  google_description: string;
  kind: SpaceKind | null;
  archived: number;
  ticked: number;
};

type LineRow = {
  id: string;
  parent_id: string;
  position: string;
  kind: LineKind;
  text: string;
  picture_id: string | null;
  budget_kind: number;
};

const seen = `JOIN spaces ON spaces.item_id = %.space_id
  WHERE %.deleted_at IS NULL AND (spaces.shared = 1 OR spaces.owner_id = ?)`;

/** Every page a member can see, with the dates of one event as one page. */
export function pagesOf(sql: SqlStorage, memberId: string): Page[] {
  const items = sql
    .exec<ItemRow>(
      `SELECT items.id, items.parent_id, items.space_id, items.title, items.task, items.repeat,
         items.google_description, own.kind AS kind, spaces.archived AS archived,
         EXISTS (SELECT 1 FROM ticks WHERE ticks.item_id = items.id) AS ticked
       FROM items LEFT JOIN spaces AS own ON own.item_id = items.id ${seen.replaceAll("%", "items")}
       ORDER BY items.id`,
      memberId,
    )
    .toArray();
  const names = new Map(items.map((item) => [item.id, nameOf(item)]));
  const lines = Map.groupBy(
    sql
      .exec<LineRow>(
        `SELECT lines.id, lines.parent_id, lines.position, lines.kind, lines.text,
           lines.picture_id, lines.budget_kind
         FROM lines ${seen.replaceAll("%", "lines")}`,
        memberId,
      )
      .toArray(),
    ({ parent_id }) => parent_id,
  );
  const pages = new Map<string, Page>();
  for (const item of items) {
    const own = [...(lines.get(item.id) ?? [])]
      .filter(({ budget_kind }) => budget_kind === 0)
      .sort(byPosition)
      .map((line) => ({
        id: line.id,
        isHeading: line.kind === LineKind.HEADING || line.kind === LineKind.SMALL_HEADING,
        words: wordsOf(line.text, names),
        pictureId: line.picture_id ?? "",
      }));
    const described = item.google_description
      .split("\n")
      .filter((words) => words.trim() !== "")
      .map((words) => ({ id: "", isHeading: false, words, pictureId: "" }));
    const page: Page = {
      id: item.id,
      title: nameOf(item),
      isSpace: item.kind !== null,
      parentTitle: names.get(item.parent_id ?? "") ?? "",
      spaceTitle: names.get(item.space_id) ?? "",
      done: item.task !== 0 && item.repeat === "" && item.ticked !== 0,
      archived: item.archived !== 0,
      lines: [...own, ...described],
      twins: [],
    };
    if (page.title === "" && page.lines.every(({ words }) => words.trim() === "")) {
      if (page.lines.every(({ pictureId }) => pictureId === "")) continue;
    }
    const alike = JSON.stringify([
      ...[item.parent_id, item.task, page.title, page.done],
      ...page.lines.map(({ words, pictureId }) => words + pictureId),
    ]);
    const twin = pages.get(alike);
    if (twin) twin.twins.push(page.id);
    else pages.set(alike, page);
  }
  return [...pages.values()];
}

/** How long pages are split. */
export const splits = ["page", "section", "paragraph"] as const;
export type Split = (typeof splits)[number];

/** A piece of a page as the model reads it, opening at a line, or at the title without one. */
export type Piece = { key: string; pageId: string; lineId: string; text: string; splits: Split[] };

const longestPiece: Record<Split, number> = { page: 6000, section: 900, paragraph: 900 };

/** The pieces of a page for each way to split it, those that come out the same only once. */
export function piecesOf(page: Page): Piece[] {
  const pieces = new Map<string, Piece>();
  const add = (split: Split, lineId: string, title: string, words: string) => {
    const text = `title: ${title || "none"} | text: ${words}`;
    const key = `${page.id} ${hashOf(text)}`;
    const known = pieces.get(key);
    if (known) known.splits.push(split);
    else pieces.set(key, { key, pageId: page.id, lineId, text, splits: [split] });
  };
  const lines = page.lines.filter(({ words }) => words.trim() !== "");
  const under = page.isSpace ? "" : page.parentTitle;
  for (const split of splits) {
    const alone = lines.length === 0 || split !== "page";
    if (alone && page.title !== "") add(split, "", under, page.title);
    for (const { from, words } of stretchesOf(lines, split)) add(split, from, page.title, words);
  }
  return [...pieces.values()];
}

function stretchesOf(lines: readonly PageLine[], split: Split) {
  const stretches: { from: string; words: string; hasText: boolean }[] = [];
  let heading: PageLine | null = null;
  for (const line of lines) {
    const last = stretches.at(-1);
    const fits = last && last.words.length + line.words.length < longestPiece[split];
    if (split === "paragraph") {
      if (line.isHeading) heading = line;
      const words = heading && heading !== line ? `${heading.words}\n${line.words}` : line.words;
      stretches.push({ from: line.id, words, hasText: true });
    } else if (last && fits && !(split === "section" && line.isHeading && last.hasText)) {
      last.words += `\n${line.words}`;
      last.hasText ||= !line.isHeading;
    } else stretches.push({ from: line.id, words: line.words, hasText: !line.isHeading });
  }
  return stretches;
}

function nameOf({ title, kind }: ItemRow): string {
  if (kind === SpaceKind.INBOX) return "Inbox";
  if (kind === SpaceKind.BUDGET) return "Budget";
  return title;
}

function wordsOf(text: string, names: ReadonlyMap<string, string>): string {
  return readText(text)
    .map((run) => {
      const linked = run.marks.map(linkedItem).find((id) => id !== null);
      return run.text === "" && linked ? (names.get(linked) ?? "") : run.text;
    })
    .join("");
}

/** A short code of some words. */
export function hashOf(words: string): string {
  let [one, two] = [0xdeadbeef, 0x41c6ce57];
  for (let at = 0; at < words.length; at += 1) {
    const code = words.charCodeAt(at);
    one = Math.imul(one ^ code, 2654435761);
    two = Math.imul(two ^ code, 1597334677);
  }
  one = Math.imul(one ^ (one >>> 16), 2246822507) ^ Math.imul(two ^ (two >>> 13), 3266489909);
  two = Math.imul(two ^ (two >>> 16), 2246822507) ^ Math.imul(one ^ (one >>> 13), 3266489909);
  return (4294967296 * (2097151 & two) + (one >>> 0)).toString(36);
}
