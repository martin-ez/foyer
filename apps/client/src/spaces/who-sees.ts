import { type Space, SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";

/** The members who see a space, among the household's `members`: every one for a shared space, its
 *  owner for a personal one, and nobody else's but its owner's for the Inbox. */
export function whoSees<M extends { id: string }>(
  space: Pick<Space, "kind" | "ownerId">,
  members: readonly M[],
): M[] {
  if (space.kind === SpaceKind.SHARED) return [...members];
  return members.filter(({ id }) => id === space.ownerId);
}

/** Who sees a space, said under its title: shared, personal, or, for the Inbox, only its owner. */
export function describeWhoSees(space: Pick<Space, "kind">): string {
  if (space.kind === SpaceKind.INBOX) return "Only you · what has no space yet";
  return space.kind === SpaceKind.SHARED ? "Shared" : "Personal";
}

/** The members who see a space, named for screen readers, such as "Seen by Alex and Sam". */
export function describeChips(names: readonly string[]): string {
  const last = names.at(-1) ?? "";
  const rest = names.slice(0, -1);
  return `Seen by ${rest.length === 0 ? last : `${rest.join(", ")} and ${last}`}`;
}
