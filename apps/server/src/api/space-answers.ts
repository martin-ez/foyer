import type { SpaceService } from "@foyer/shared/gen/foyer/api/v1/space_pb";
import type { Answers } from "./answering";
import { describeDocument, describeItem } from "./describing";
import { refuseBudget, spaceWith } from "./finding";
import { spaceWriting } from "./space-writing";

/** How the household answers `SpaceService`. */
export const spaceAnswers: Answers<typeof SpaceService> = {
  ...spaceWriting,

  list({ archived }, { view }) {
    const spaces = view.everySpace.filter(({ space }) => space?.archived === archived);
    return { spaces: spaces.map((space) => describeItem(view, space)) };
  },

  get({ space: asked, withDone }, { view }) {
    const space = spaceWith(view, asked);
    refuseBudget(space);
    return { document: describeDocument(view, space, { withDone }) };
  },
};
