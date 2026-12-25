import type { Item } from "../gen/foyer/documents/v1/item_pb";
import { SpaceKind, type SpacePosition } from "../gen/foyer/documents/v1/space_pb";
import { byPosition } from "../order";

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
