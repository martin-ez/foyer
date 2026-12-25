import { Code } from "@connectrpc/connect";
import { askedIn } from "@foyer/shared";
import type { ItemService } from "@foyer/shared/gen/foyer/api/v1/item_pb";
import { mostResults } from "../search/searching";
import { type Answers, CallRefusal } from "./answering";
import { describeDocument, describeItem, describeLine } from "./describing";
import { itemWith, refuseBudget } from "./finding";
import { itemWriting } from "./item-writing";

const usualResults = 10;

/** How the household answers `ItemService`. */
export const itemAnswers: Answers<typeof ItemService> = {
  ...itemWriting,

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
