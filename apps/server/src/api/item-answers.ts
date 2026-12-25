import { Code } from "@connectrpc/connect";
import { askedIn } from "@foyer/shared/documents";
import type { ItemService } from "@foyer/shared/gen/foyer/api/v1/item_pb";
import type { Item } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import type { MemberView } from "../documents/member-view";
import { mostResults } from "../documents/search/searching";
import { type Answers, CallRefusal } from "./answering";
import { describeDocument, describeItem, describeLine, titleOf } from "./describing";

const usualResults = 10;

/** How the household answers `ItemService`. */
export const itemAnswers: Answers<typeof ItemService> = {
  async search({ words, limit }, { view, search }) {
    if (!askedIn(words)) {
      throw new CallRefusal(Code.InvalidArgument, "A search needs at least 2 letters.");
    }
    if (limit < 0 || limit > mostResults) {
      throw new CallRefusal(
        Code.InvalidArgument,
        `A search returns between 1 and ${mostResults} results.`,
      );
    }
    const most = limit || usualResults;
    const { found, byMeaning } = await search({ typed: words, withWords: true });
    return {
      results: found.slice(0, most).flatMap(({ itemId, lineId }) => {
        const item = view.item(itemId);
        const line = lineId === "" ? undefined : view.line(lineId);
        if (!item) return [];
        return [
          {
            item: describeItem(view, item),
            ...(line ? { line: describeLine(view, line) } : {}),
          },
        ];
      }),
      more: found.length > most,
      wordsOnly: !byMeaning,
    };
  },

  get({ id }, { view }) {
    const item = itemWith(view, id);
    refuseBudget(item);
    return { document: describeDocument(view, item) };
  },
};

/** The item with an id, or a refusal when the member sees none. */
export function itemWith(view: MemberView, id: string): Item {
  const item = view.item(id);
  if (item) return item;
  const line = view.line(id);
  const holder = line && view.item(line.parentId);
  throw new CallRefusal(
    Code.NotFound,
    holder
      ? `This is the id of a line in “${titleOf(holder) || "No name"}”, whose own id is ${holder.id}.`
      : `Nothing you can see has the id “${id}”.`,
  );
}

/** Refuses the Budget where a document is asked for. */
export function refuseBudget({ space }: Item): void {
  if (space?.kind !== SpaceKind.BUDGET) return;
  throw new CallRefusal(
    Code.FailedPrecondition,
    "The Budget is a plan with sums, not a document like the others.",
  );
}
