import type { ActionJson } from "@foyer/shared/gen/foyer/api/v1/action_pb";
import { ApiFailure, addressOf, call, type Next } from "./api.ts";
import { sections } from "./describe-items.ts";
import { Failure } from "./failure.ts";
import { newId } from "./new-id.ts";
import type { Surroundings } from "./surroundings.ts";

const waits = [1, 4];

/** Makes a call that changes something, as one action with an id of its own. It's sent again when
 *  the connection drops, since Foyer does each action only once. */
export function act<Answer>(
  on: Surroundings,
  method: string,
  request: object,
  next?: Next,
): Promise<Answer> {
  const actionId = newId(on.now());
  return untilAnswered(on, () => call<Answer>(on, method, { actionId, ...request }, next));
}

/** Makes a call again when the connection drops, up to twice. It must be one that does nothing more
 *  the second time. */
export async function tryAgain<Answer>(
  on: Surroundings,
  attempt: () => Promise<Answer>,
): Promise<Answer> {
  for (const seconds of waits) {
    try {
      return await attempt();
    } catch (error) {
      if (!isUnreachable(error)) throw error;
      await on.wait(seconds);
    }
  }
  return attempt();
}

/** Makes a call that changes something, again when the connection drops as `tryAgain` does. When it's
 *  never answered, the failure says that it may have been done. */
export async function untilAnswered<Answer>(
  on: Surroundings,
  attempt: () => Promise<Answer>,
): Promise<Answer> {
  try {
    return await tryAgain(on, attempt);
  } catch (error) {
    if (!isUnreachable(error)) throw error;
    const why =
      error instanceof ApiFailure
        ? error.message
        : `Foyer can't be reached at ${addressOf(on)}. Check the connection.`;
    throw new Failure(
      "unreachable",
      `${why} It may have been done all the same, so look at what was done before you try again.`,
      "foyer history list",
    );
  }
}

/** What a command changed: how that is now, what was done and who sees it when that could be new,
 *  and how to take it back. */
export function changeWords(
  now: string,
  action: ActionJson | undefined,
  seen?: { shared?: boolean | undefined },
): string {
  if (!action) return sections(now, "Nothing changed, since it was like that already.");
  const seenBy = seen?.shared ? "Seen by everyone in the household." : "Seen only by you.";
  return sections(
    now,
    `${action.what}.${seen ? ` ${seenBy}` : ""}\nTake it back with foyer history undo ${action.id}`,
  );
}

function isUnreachable(error: unknown): boolean {
  return error instanceof Failure && error.kind === "unreachable";
}
