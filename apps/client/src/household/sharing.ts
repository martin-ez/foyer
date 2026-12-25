import { holdsOf } from "@foyer/shared";
import { messages, named } from "../frame/messages";
import { ask } from "../frame/questions";
import type { Editor } from "../writing/editor";
import type { Household } from "./household";
import { spaceName } from "./item-facts";
import { joinedNames } from "./people";

/** What sharing a space does, to ask before it's done: who will see it, and that it stays that
 *  way. */
export function sharingWords(household: Household, spaceId: string) {
  const view = household.view.get();
  const holds = holdsOf(view.rows, spaceId).rows;
  return {
    title: `${joinedNames(household.others) || "Everyone"} will see everything in “${spaceName(view, spaceId)}”`,
    words: `${holds ? "After that" : "Once something is in it"}, it can’t be made private again.`,
    stay: "Keep it private",
    share: "Share it",
  };
}

/** Asks the owner of a space whether to share it, as an address that a program gave them does.
 *  Nothing is asked when it's someone else's, shared already or archived. */
export function askToShare(household: Household, editor: Editor, spaceId: string) {
  const { space } = household.view.get().item(spaceId) ?? {};
  if (space?.ownerId !== household.memberId || space.shared || space.archived) return;
  const { title, words, stay, share } = sharingWords(household, spaceId);
  const onPress = () => {
    if (!editor.setSpaceShared(spaceId, true)) return;
    const name = named(spaceName(household.view.get(), spaceId));
    messages.say(`${name} is shared with ${joinedNames(household.others) || "everyone"}`);
  };
  ask({ title, words, stay, go: { title: share, onPress } });
}
