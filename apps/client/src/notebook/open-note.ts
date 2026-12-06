import type { Space } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { router } from "expo-router";
import { placeHref, placeOfSpace } from "../shell/places";

/** Opens a note in its space's notebook, on its first page, given the `spaces` the member sees. */
export function openNote(note: { id: string; spaceId: string }, spaces: readonly Space[]): void {
  const href = placeHref(placeOfSpace(note.spaceId, spaces));
  router.navigate({ pathname: href, params: { note: note.id } });
}
