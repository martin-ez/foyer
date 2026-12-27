import type { Places } from "../frame/places";
import type { Editor } from "../writing/editor";
import type { Household } from "./household";
import type { HeldDate } from "./moving";
import { skipOne } from "./skipping";

/** Deletes an item from its own page, which closes, and says so with a way to undo it, which opens
 *  the page again. */
export function deletePage(editor: Editor, household: Household, places: Places, itemId: string) {
  editor.moves.delete([itemId], {
    deleted: () => household.view.get().item(itemId) && closePage(places, itemId),
    undone: opensAgain(household, places, itemId),
  });
}

/** Skips the date that an item's page was opened from, which closes the page, and says so with a way
 *  to undo it, which opens the page again. */
export function skipFromPage(editor: Editor, household: Household, places: Places, date: HeldDate) {
  const undone = opensAgain(household, places, date.id);
  if (!skipOne(household, editor, date, { undone })) return;
  closePage(places, date.id);
}

function closePage(places: Places, itemId: string) {
  const at = places.place.get().trail.findIndex(({ id }) => id === itemId);
  if (at > 0) places.closeFrom(at);
}

function opensAgain(household: Household, places: Places, itemId: string): () => void {
  const { trail } = places.place.get();
  return () => {
    const isOpen = places.place.get().trail.some(({ id }) => id === itemId);
    if (household.view.get().item(itemId) && !isOpen) places.goTo(trail);
  };
}
