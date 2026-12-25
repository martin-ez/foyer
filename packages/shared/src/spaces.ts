import { type ChangeValue, change } from "./actions";
import type { Item } from "./gen/foyer/documents/v1/item_pb";
import { SpaceKind, type SpacePosition } from "./gen/foyer/documents/v1/space_pb";
import { byPosition, positionsInOrder } from "./order";

/** The parameter in the address of a space that opens the question whether to share it. */
export const sharingParameter = "share";

/** The path of a space in the web app, where it asks its owner whether to share it. */
export function sharingPath(spaceId: string): string {
  return `/${spaceId}?${sharingParameter}`;
}

/** The spaces people made, among `items`, as a member ordered them, with those they never placed
 *  after the others, the oldest first. */
export function spacesInOrder(items: Iterable<Item>, positions: Iterable<SpacePosition>): Item[] {
  const placed = new Map([...positions].map(({ spaceId, position }) => [spaceId, position]));
  return [...items]
    .filter(({ space }) => space?.kind === SpaceKind.ORDINARY)
    .map((space) => ({ space, id: space.id, position: placed.get(space.id) ?? "" }))
    .sort((one, other) =>
      one.position === "" || other.position === ""
        ? Number(one.position === "") - Number(other.position === "") ||
          (one.id < other.id ? -1 : 1)
        : byPosition(one, other),
    )
    .map(({ space }) => space);
}

/** Puts a space after another one in a member's own order, or first for null. `spaces` are all those
 *  people made that the member sees, in that order. Gives no changes when it's there already. */
export function orderSpace(
  spaces: readonly Item[],
  positions: Iterable<SpacePosition>,
  id: string,
  after: string | null,
): ChangeValue[] {
  const placed = new Map([...positions].map(({ spaceId, position }) => [spaceId, position]));
  const all = spaces.map((space) => ({ id: space.id, position: placed.get(space.id) ?? "" }));
  const from = all.findIndex((space) => space.id === id);
  const moved = all[from];
  if (!moved || (all[from - 1]?.id ?? null) === after) return [];
  const others = all.filter((space) => space !== moved);
  const at = after === null ? 0 : others.findIndex((space) => space.id === after) + 1;
  const ordered = [...others.slice(0, at), moved, ...others.slice(at)];
  return [...positionsInOrder(ordered, id)].map(([spaceId, position]) =>
    change({ case: "spaceSetPosition", value: { spaceId, position } }),
  );
}
