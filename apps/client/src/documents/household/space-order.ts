import { change, positionsInOrder } from "@foyer/shared/documents";
import type { Household } from "./household";

/** Puts a space after another one in this person's own order, or first for null. The others see
 *  theirs as they left it. Says whether it could. */
export function orderSpace(household: Household, id: string, after: string | null): boolean {
  const view = household.view.get();
  const { spacePosition } = view.rows;
  const all = view.everySpace.map((space) => ({
    id: space.id,
    position: spacePosition.get(space.id)?.position ?? "",
  }));
  const moved = all.find((space) => space.id === id);
  if (!moved) return false;
  const others = all.filter((space) => space !== moved);
  const at = after === null ? 0 : others.findIndex((space) => space.id === after) + 1;
  const positions = positionsInOrder([...others.slice(0, at), moved, ...others.slice(at)], id);
  const changes = [...positions].map(([spaceId, position]) =>
    change({ case: "spaceSetPosition", value: { spaceId, position } }),
  );
  return household.make(...changes);
}
