import { itemMark } from "@foyer/shared/documents";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import type { Ledger } from "./ledger";
import { madeId } from "./made-id";
import { lineFrom, linesOfWords } from "./text";
import type { TodaysHousehold, TodaysPage, TodaysSticker, TodaysTextBlock } from "./today";

/** A row of a document that a page makes: a line of its own, or something that already has a
 *  place in it. */
export type PageRow = { row: "line"; line: PageLine } | { row: "child"; id: string };

/** A line made from what's on a page. */
export type PageLine = {
  id: string;
  kind: LineKind;
  text: string;
  picture: { id: string; width: number; height: number } | null;
  createdBy: string;
  createdAt: number;
};

/** What each of today's pages has on it, but for its ink. */
export class Pages {
  readonly #groups: Map<string, TodaysHousehold["groups"]>;
  readonly #blocks: Map<string, TodaysTextBlock[]>;
  readonly #stickers: Map<string, TodaysSticker[]>;
  readonly #images: Map<string, TodaysHousehold["images"][number]>;

  constructor({ groups, blocks, stickers, images }: TodaysHousehold) {
    this.#groups = Map.groupBy(groups, ({ page_id }) => page_id);
    this.#blocks = Map.groupBy(blocks, ({ group_id }) => group_id);
    this.#stickers = Map.groupBy(stickers, ({ page_id }) => page_id);
    this.#images = new Map(images.map((image) => [image.id, image]));
  }

  /** The stickers on a page, from its top to its bottom, then from left to right. */
  stickersOn(pageId: string): TodaysSticker[] {
    return [...(this.#stickers.get(pageId) ?? [])].sort(byPlace);
  }

  /** The lines of text on a page, in the order they're read. */
  textOn(pageId: string): TodaysTextBlock[] {
    return this.#groupsOn(pageId).flatMap(({ id }) => this.#blocksIn(id));
  }

  /** Whether a page has any words typed on it. */
  hasWords(pageId: string): boolean {
    return this.textOn(pageId).some(({ markdown }) => lineFrom(markdown).text.trim() !== "");
  }

  /** What was under a page's ink, as a drawing keeps it for whoever brings ink back: where each
   *  piece of text, picture and sticker was, in points, with the words and the ids they have now. An
   *  item is named only by its id, as not everyone who sees the page may see it. */
  under(pageId: string): string {
    const stickers = this.stickersOn(pageId);
    const text = this.#groupsOn(pageId).map(({ id, x, y, width }) => ({
      ...{ x, y, width },
      lines: this.#blocksIn(id).map((block) => ({ id: block.id, text: textOfBlock(block) })),
    }));
    const pictures = stickers
      .filter(({ kind }) => kind === "image")
      .map(({ id, x, y, height, caption, image_width, image_height }) => ({
        ...{ line: id, x, y, height },
        ...{ width: image_width, imageHeight: image_height, caption },
      }));
    const items = stickers.flatMap(({ x, y, height, item_id }) =>
      item_id === null ? [] : [{ item: item_id, x, y, height }],
    );
    if (text.length + pictures.length + items.length === 0) return "";
    return JSON.stringify({ text, pictures, items });
  }

  /** The rows that the text, pictures and stickers on a note's pages make of its document, in the
   *  order they're read. A sticker is the item itself where the item is in the document, and a link
   *  to it elsewhere, but for one with nothing to open. */
  async rowsOf(
    pages: readonly TodaysPage[],
    {
      ledger,
      spaceId,
      isChild,
      isHidden,
    }: {
      ledger: Ledger;
      spaceId: string;
      isChild: (itemId: string) => boolean;
      isHidden: (itemId: string) => boolean;
    },
  ): Promise<PageRow[]> {
    const placed = new Set<string>();
    const rowsOfSticker = async (sticker: TodaysSticker): Promise<PageRow[]> => {
      const { id, item_id, placed_by, placed_at } = sticker;
      if (item_id === null) return this.#pictureRows(sticker, spaceId, ledger);
      if (isHidden(item_id)) {
        ledger.leftOut("sticker", id, spaceId, "It's of a note that stays out of view.");
        return [];
      }
      if (placed.has(item_id)) {
        ledger.leftOut("sticker", id, spaceId, "The same note has another sticker of it.");
        return [];
      }
      placed.add(item_id);
      if (isChild(item_id)) {
        ledger.folded("sticker", id, spaceId, item_id, "It's the item itself, in its place.");
        return [{ row: "child", id: item_id }];
      }
      ledger.moved("sticker", id, spaceId, id, "It's a line that links to the item.");
      const link = { id, kind: LineKind.TEXT, text: `[](${itemMark(item_id)})`, picture: null };
      return [{ row: "line", line: { ...link, createdBy: placed_by, createdAt: placed_at } }];
    };
    const rowsOfGroup = async ({ id }: { id: string }): Promise<PageRow[]> =>
      this.#blocksIn(id).map((block) => ({
        row: "line",
        line: lineOfBlock(block, spaceId, ledger),
      }));

    const rows: PageRow[] = [];
    for (const { id: pageId } of pages) {
      const pieces = [
        ...this.#groupsOn(pageId).map((place) => ({ place, rows: () => rowsOfGroup(place) })),
        ...this.stickersOn(pageId).map((place) => ({ place, rows: () => rowsOfSticker(place) })),
      ].sort((a, b) => byPlace(a.place, b.place));
      for (const piece of pieces) rows.push(...(await piece.rows()));
    }
    return rows;
  }

  async #pictureRows(sticker: TodaysSticker, spaceId: string, ledger: Ledger): Promise<PageRow[]> {
    const { id, image_id, caption, image_width, image_height, placed_by, placed_at } = sticker;
    const image = this.#images.get(image_id ?? "");
    const picture = {
      id: image_id ?? "",
      width: image_width || (image?.width ?? 0),
      height: image_height || (image?.height ?? 0),
    };
    const made = { createdBy: placed_by, createdAt: placed_at };
    const [first = "", ...rest] = linesOfWords(caption);
    ledger.moved("picture", id, spaceId);
    const more = await Promise.all(
      rest.map(async (text, index) => ({
        ...{ id: await madeId(`caption:${id}:${index}`, placed_at), kind: LineKind.TEXT, text },
        ...{ picture: null, ...made },
      })),
    );
    return [{ id, kind: LineKind.PICTURE, text: first, picture, ...made }, ...more].map((line) => ({
      row: "line",
      line,
    }));
  }

  #groupsOn(pageId: string) {
    return [...(this.#groups.get(pageId) ?? [])].sort(byPlace);
  }

  #blocksIn(groupId: string): TodaysTextBlock[] {
    return [...(this.#blocks.get(groupId) ?? [])].sort((a, b) =>
      compare([a.block_order, a.id], [b.block_order, b.id]),
    );
  }
}

/** The line a block of today's text becomes. */
export function lineOfBlock(block: TodaysTextBlock, spaceId: string, ledger: Ledger): PageLine {
  const { kind, text, nested } = lineFrom(block.markdown);
  ledger.moved("text", block.id, spaceId, block.id, nested ? nestedInList : undefined);
  const { id, created_by, created_at } = block;
  const made = { createdBy: created_by, createdAt: created_at };
  return { id, kind, text, picture: null, ...made };
}

/** What a report says of a list item that was inside another. */
export const nestedInList = "It was inside another list item, and is now beside it.";

function textOfBlock({ markdown }: TodaysTextBlock): string {
  return lineFrom(markdown).text;
}

type Place = { x: number; y: number; id: string };

function byPlace(a: Place, b: Place): number {
  return a.y - b.y || a.x - b.x || compare([a.id], [b.id]);
}

function compare(a: readonly string[], b: readonly string[]): number {
  const at = a.findIndex((value, index) => value !== b[index]);
  return at < 0 ? 0 : (a[at] ?? "") < (b[at] ?? "") ? -1 : 1;
}
