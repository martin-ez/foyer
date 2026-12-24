import { Code } from "@connectrpc/connect";
import type { LineService } from "@foyer/shared/gen/foyer/api/v1/line_pb";
import { pictureFile } from "../documents/pictures";
import { type Answers, CallRefusal } from "./answering";
import { describeLine } from "./describing";

/** How the household answers `LineService`. */
export const lineAnswers: Answers<typeof LineService> = {
  getPicture({ lineId }, { view, storage, member }) {
    const line = view.line(lineId);
    if (!line) {
      throw new CallRefusal(
        Code.NotFound,
        view.item(lineId)
          ? "This is the id of an item, not of a line."
          : `No line you can see has the id “${lineId}”.`,
      );
    }
    if (!line.picture) {
      throw new CallRefusal(Code.FailedPrecondition, "This line is text, not a picture.");
    }
    const jpeg = pictureFile(storage.sql, member.id, line.picture.pictureId, "picture");
    if (!jpeg) {
      throw new CallRefusal(
        Code.FailedPrecondition,
        "This picture is still on its way from the device that added it. Try again once that device is online.",
      );
    }
    return { line: describeLine(view, line), jpeg };
  },
};
