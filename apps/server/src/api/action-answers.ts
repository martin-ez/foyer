import type { MessageInitShape } from "@bufbuild/protobuf";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import { Code } from "@connectrpc/connect";
import { isId } from "@foyer/shared";
import type { ActionSchema } from "@foyer/shared/gen/foyer/api/v1/action_pb";
import type { HistoryService } from "@foyer/shared/gen/foyer/api/v1/history_pb";
import type { Action } from "../connection-actions";
import { type Answers, CallRefusal } from "./answering";

const usualActions = 50;

const mostActions = 500;

/** How the household answers `HistoryService`. */
export const historyAnswers: Answers<typeof HistoryService> = {
  list({ limit }, { actions }) {
    if (limit < 0 || limit > mostActions) {
      throw new CallRefusal(
        Code.InvalidArgument,
        `A list returns between 1 and ${mostActions} actions.`,
      );
    }
    const { actions: done, more } = actions.list(limit || usualActions);
    return { actions: done.map(messageOf), more };
  },

  undo({ actionId }, { actions }) {
    const undone = actions.undo(actionId);
    if (!undone) {
      throw new CallRefusal(
        Code.NotFound,
        `This connection did nothing in the last 30 days with the id “${actionId}”.`,
      );
    }
    if ("stays" in undone) throw new CallRefusal(Code.FailedPrecondition, undone.stays);
    return describeAction(undone.action);
  },
};

/** An action as the answer to the call that did it carries it, or nothing for one that changed
 *  nothing. */
export function describeAction(action: Action | null): {
  action?: MessageInitShape<typeof ActionSchema>;
} {
  return action ? { action: messageOf(action) } : {};
}

/** The id a call gives its action, or empty for none. Refused when it isn't a UUID version 7. */
export function actionIdOf(actionId: string): string {
  if (actionId === "" || isId(actionId)) return actionId;
  throw new CallRefusal(Code.InvalidArgument, "An action's id must be a UUID version 7.");
}

function messageOf({ id, at, what, undone }: Action): MessageInitShape<typeof ActionSchema> {
  return { id, at: timestampFromMs(at), what, undone };
}
