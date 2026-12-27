import { Code } from "@connectrpc/connect";
import { foldWords } from "@foyer/shared";
import type { Item } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import type { Line } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import type { MemberView } from "../member-view";
import { refusals } from "../things";
import { CallRefusal } from "./answering";
import { titleOf } from "./describing";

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

/** The line with an id, or a refusal when the member sees none. */
export function lineWith(view: MemberView, id: string): Line {
  const line = view.line(id);
  if (line) return line;
  throw new CallRefusal(
    Code.NotFound,
    view.item(id)
      ? "This is the id of an item, not of a line."
      : `No line you can see has the id “${id}”.`,
  );
}

/** The space with an id or a name, whatever its capitals and accents, or null when the member sees
 *  none. The member's Habits come after any space people gave that name. */
export function spaceCalled(view: MemberView, asked: string): Item | null {
  const every = [...view.everySpace, view.habits];
  const named = every.filter((space) => foldWords(titleOf(space)) === foldWords(asked));
  const [first] = named;
  const known = every.find(({ id }) => id === asked);
  if (known || !first) return known ?? null;
  if (first.space?.kind === SpaceKind.INBOX) return first;
  return named.find((space) => titleOf(space) === asked) ?? first;
}

/** The space with an id or a name, as `spaceCalled` finds it, or a refusal when the member sees none. */
export function spaceWith(view: MemberView, asked: string): Item {
  const name = asked.trim();
  if (name === "") throw new CallRefusal(Code.InvalidArgument, "Say which space.");
  const found = spaceCalled(view, name);
  if (found) return found;
  throw new CallRefusal(Code.NotFound, `No space you can see is called “${name}”.`);
}

/** Refuses the daily puzzle, which only the app solves. */
export function refusePuzzle({ habit }: Item): void {
  if (habit?.puzzle) throw new CallRefusal(Code.FailedPrecondition, refusals.puzzleStays);
}

/** Refuses the Budget where a document is asked for. */
export function refuseBudget({ space }: Item): void {
  if (space?.kind !== SpaceKind.BUDGET) return;
  throw new CallRefusal(
    Code.FailedPrecondition,
    "The Budget is a plan with sums, not a document like the others.",
  );
}
