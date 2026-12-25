import { addTask } from "@foyer/shared";
import { messages, named } from "../frame/messages";
import type { Editor } from "../writing/editor";
import type { Household } from "./household";

/** Adds a task to this person's Inbox with what someone typed, which starts with a capital, and says
 *  so, with a way to undo it. */
export function addToInbox(editor: Editor, household: Household, typed: string) {
  const view = household.view.get();
  const { inbox } = view;
  if (!inbox) return;
  const words = typed.trim().replace(/\s+/g, " ");
  const title = words.charAt(0).toLocaleUpperCase() + words.slice(1);
  const added = editor.make(
    ...addTask({ id: inbox.id, rows: view.rowsIn(inbox.id) }, title).changes,
  );
  if (added)
    messages.sayAbout(added, `${named(title)} is in your Inbox`, () => editor.takeBack(added));
}
