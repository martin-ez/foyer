import { router } from "expo-router";

/** Opens a note in the Notebook, on its first page. */
export function openNote(noteId: string): void {
  router.navigate({ pathname: "/notebook", params: { note: noteId } });
}
