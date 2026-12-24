import type { Places } from "../frame/places";
import type { Editor } from "../writing/editor";
import type { Household } from "./household";

/** Deletes an item from its own page, which closes, and says so with a way to undo it, which opens
 *  the page again. */
export function deletePage(editor: Editor, household: Household, places: Places, itemId: string) {
  const isOpen = () => places.place.get().trail.some(({ id }) => id === itemId);
  const { trail } = places.place.get();
  editor.moves.delete([itemId], {
    undone: () => {
      if (household.view.get().item(itemId) && !isOpen()) places.goTo(trail);
    },
  });
}
