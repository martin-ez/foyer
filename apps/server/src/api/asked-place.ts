import { Code } from "@connectrpc/connect";
import type { DocumentRows } from "@foyer/shared";
import type { ItemServiceMoveRequest } from "@foyer/shared/gen/foyer/api/v1/item_pb";
import type { Item } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import type { Line } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import type { MemberView } from "../member-view";
import { CallRefusal } from "./answering";
import { titleOf } from "./describing";
import { itemWith, refuseBudget, refusePuzzle, spaceCalled } from "./finding";
import { nameOf } from "./naming";

/** The most items or lines one call can name. */
export const mostIds = 200;

/** Where a call asks to put something. */
export type PlaceAsked = Pick<ItemServiceMoveRequest, "in" | "beside">;

/** A document something goes in, with its rows, and the row it goes after there: null for the start,
 *  or undefined when it goes at the end. */
export type Place = { document: DocumentRows; parent: Item; after: string | null | undefined };

/** The place a call asks for, beside a row or at the end of a document, or of the Inbox when it says
 *  neither. `moved` are the ids of the rows that go there, which it can't be beside. */
export function placeFor(
  view: MemberView,
  { in: inside, beside }: PlaceAsked,
  moved: readonly string[] = [],
): Place {
  const asked = inside.trim();
  if (beside.case === undefined) return placeIn(view, documentWith(view, asked), undefined);
  const row = rowWith(view, beside.value);
  const parent = view.item(row.parentId) as Item;
  if (asked !== "" && documentWith(view, asked).id !== parent.id) {
    throw new CallRefusal(
      Code.InvalidArgument,
      `${nameOf(view, row)} is in ${nameOf(view, parent)}, not in “${asked}”.`,
    );
  }
  refuseBudget(parent);
  if (moved.includes(row.id)) {
    throw new CallRefusal(Code.InvalidArgument, `${nameOf(view, row)} can't go beside itself.`);
  }
  if (beside.case === "after") return placeIn(view, parent, row.id);
  const others = view.rowsIn(parent.id).filter(({ id }) => !moved.includes(id));
  const above = others[others.findIndex(({ id }) => id === row.id) - 1];
  return placeIn(view, parent, above?.id ?? null);
}

/** What a place is called in a sentence. */
export function placeName({ parent }: Pick<Place, "parent">): string {
  return titleOf(parent) || "something without a name";
}

/** Whether everyone in the household sees what's in an item, or only the member. */
export function isShared(view: MemberView, item: Item): boolean {
  return view.item(item.spaceId)?.space?.shared ?? false;
}

/** The ids a call names, each once, refusing none or too many. */
export function idsAsked(ids: readonly string[], what: string): string[] {
  const asked = [...new Set(ids)];
  if (asked.length === 0) throw new CallRefusal(Code.InvalidArgument, `Say which ${what}.`);
  if (asked.length <= mostIds) return asked;
  throw new CallRefusal(Code.InvalidArgument, `One call can change ${mostIds} ${what} at most.`);
}

function placeIn(view: MemberView, parent: Item, after: Place["after"]): Place {
  return { document: { id: parent.id, rows: view.rowsIn(parent.id) }, parent, after };
}

function documentWith(view: MemberView, asked: string): Item {
  const found =
    asked === ""
      ? view.everySpace.find(({ space }) => space?.kind === SpaceKind.INBOX)
      : (view.item(asked) ?? spaceCalled(view, asked));
  if (found) {
    refuseBudget(found);
    return found;
  }
  const line = view.line(asked);
  throw line
    ? new CallRefusal(
        Code.FailedPrecondition,
        `${nameOf(view, line)} is a line, which nothing goes in until it's made a page.`,
      )
    : new CallRefusal(
        Code.NotFound,
        `Nothing you can see has the id “${asked}”, and no space is called that.`,
      );
}

function rowWith(view: MemberView, id: string): Item | Line {
  const row = view.line(id) ?? itemWith(view, id);
  if (!("title" in row)) return row;
  if (row.space) {
    throw new CallRefusal(
      Code.FailedPrecondition,
      `${nameOf(view, row)} is a space, which nothing goes beside.`,
    );
  }
  refusePuzzle(row);
  if (row.position !== "") return row;
  throw new CallRefusal(
    Code.FailedPrecondition,
    `${nameOf(view, row)} is on the calendar and not a row of a document, so nothing goes beside it.`,
  );
}
