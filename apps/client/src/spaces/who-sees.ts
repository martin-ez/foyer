import { type Space, SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";

/** The members who see a space, among the household's `members`: every one for a shared space and
 *  the Budget space, its owner for a personal one, and nobody else's but its owner's for the
 *  Inbox. */
export function whoSees<M extends { id: string }>(
  space: Pick<Space, "kind" | "ownerId">,
  members: readonly M[],
): M[] {
  if (space.kind === SpaceKind.SHARED || space.kind === SpaceKind.BUDGET) return [...members];
  return members.filter(({ id }) => id === space.ownerId);
}

/** The members who see a space, named for screen readers, such as "Seen by Alex and Sam". */
export function describeChips(names: readonly string[]): string {
  const last = names.at(-1) ?? "";
  const rest = names.slice(0, -1);
  return `Seen by ${rest.length === 0 ? last : `${rest.join(", ")} and ${last}`}`;
}
