import { Code } from "@connectrpc/connect";
import { foldWords } from "@foyer/shared/documents";
import type { SpaceService } from "@foyer/shared/gen/foyer/api/v1/space_pb";
import type { Item } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import type { MemberView } from "../documents/member-view";
import { type Answers, CallRefusal } from "./answering";
import { describeDocument, describeItem, titleOf } from "./describing";
import { refuseBudget } from "./item-answers";

/** How the household answers `SpaceService`. */
export const spaceAnswers: Answers<typeof SpaceService> = {
  list({ archived }, { view }) {
    const spaces = view.everySpace.filter(({ space }) => space?.archived === archived);
    return { spaces: spaces.map((space) => describeItem(view, space)) };
  },

  get({ space: asked, withDone }, { view }) {
    const space = spaceWith(view, asked.trim());
    refuseBudget(space);
    return { document: describeDocument(view, space, { withDone }) };
  },
};

function spaceWith(view: MemberView, asked: string): Item {
  if (asked === "") throw new CallRefusal(Code.InvalidArgument, "Say which space.");
  const named = view.everySpace.filter((space) => foldWords(titleOf(space)) === foldWords(asked));
  const [first] = named;
  const found =
    view.everySpace.find(({ id }) => id === asked) ??
    (first?.space?.kind === SpaceKind.INBOX
      ? first
      : (named.find((space) => titleOf(space) === asked) ?? first));
  if (found) return found;
  throw new CallRefusal(Code.NotFound, `No space you can see is called “${asked}”.`);
}
