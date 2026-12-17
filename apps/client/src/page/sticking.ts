import { timestampMs } from "@bufbuild/protobuf/wkt";
import type { Item } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { type Space, SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import type { Sticker } from "@foyer/shared/gen/foyer/sticker/v1/sticker_pb";
import { titleOf } from "../notebook/notes";
import { stickersOn } from "./sticker-layout";

/** What a blank sticker can become: an item the member sees, with its space when it's another
 *  than the page's, or a new task, note or event titled with the sticker's words. */
export type StickChoice =
  | { readonly kind: "item"; readonly item: Item; readonly space?: Space }
  | { readonly kind: "make"; readonly makes: "task" | "note" | "event"; readonly title: string };

/** Choices under a heading, such as the page's space's name. */
export type StickSection = { readonly heading: string; readonly choices: readonly StickChoice[] };

/** Where a blank sticker lies, and what the household holds that it could become. */
export type StickingOn = {
  /** The page it's on, and the item the page belongs to, which it never becomes. */
  readonly pageId: string;
  readonly pageItemId: string;
  /** The page's space, where new items are made and whose items come first. */
  readonly spaceId: string;
  readonly items: ReadonlyMap<string, Item>;
  readonly stickers: ReadonlyMap<string, Sticker>;
  /** The spaces the member sees, whose items it can become. */
  readonly spaces: readonly Space[];
  /** Whether the page's space takes events, which only a space with a Google calendar does. */
  readonly events: boolean;
};

/** How many items each section offers at most. */
export const itemsPerSection = 3;

/** What a blank sticker offers for its `words`: the items not on its page whose names hold them,
 *  newest first, the space's then others', then what it can make, first with `makeFirst`. With no
 *  words, the space's newest items. */
export function stickChoices(
  words: string,
  on: StickingOn,
  makeFirst = false,
): readonly StickSection[] {
  const wanted = words.trim();
  const space = on.spaces.find(({ id }) => id === on.spaceId);
  const here = space ? spaceName(space) : "This space";
  const onPage = new Set(stickersOn(on.pageId, on.stickers.values()).map(({ itemId }) => itemId));
  const seen = new Map(on.spaces.map((each) => [each.id, each]));
  const matching = [...on.items.values()]
    .filter(
      (item) =>
        item.id !== on.pageItemId &&
        !onPage.has(item.id) &&
        seen.has(item.spaceId) &&
        titleOf(item).toLowerCase().includes(wanted.toLowerCase()),
    )
    .sort(newestFirst);
  const inSpace = matching
    .filter(({ spaceId }) => spaceId === on.spaceId)
    .slice(0, itemsPerSection);
  if (wanted === "")
    return section(
      here,
      inSpace.map((item) => asChoice(item)),
    );
  const elsewhere = matching
    .filter(({ spaceId }) => spaceId !== on.spaceId)
    .slice(0, itemsPerSection)
    .map((item) => asChoice(item, seen.get(item.spaceId)));
  const fits = inSpace.length + elsewhere.length > 0;
  const makes: readonly ("task" | "note" | "event")[] =
    fits && !makeFirst ? ["task"] : on.events ? ["task", "note", "event"] : ["task", "note"];
  const made = section(
    `Make it in ${here}`,
    makes.map((each) => ({ kind: "make", makes: each, title: wanted })),
  );
  const found = [
    ...section(
      here,
      inSpace.map((item) => asChoice(item)),
    ),
    ...section("Other spaces", elsewhere),
  ];
  return makeFirst ? [...made, ...found] : [...found, ...made];
}

/** A space's name as the list prints it: the Inbox's is Inbox. */
export function spaceName(space: Space): string {
  return space.kind === SpaceKind.INBOX ? "Inbox" : space.name;
}

function asChoice(item: Item, space?: Space): StickChoice {
  return space ? { kind: "item", item, space } : { kind: "item", item };
}

function section(heading: string, choices: readonly StickChoice[]): StickSection[] {
  return choices.length > 0 ? [{ heading, choices }] : [];
}

function newestFirst(a: Item, b: Item): number {
  return made(b) - made(a) || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);
}

function made(item: Item): number {
  return item.createdAt ? timestampMs(item.createdAt) : 0;
}
