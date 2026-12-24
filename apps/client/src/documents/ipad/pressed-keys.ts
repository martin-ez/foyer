import type { Key, PageKey } from "../frame/key";
import { Store } from "../frame/store";

/** Whether a keyboard of its own is attached to the iPad. */
export const hasKeyboard = new Store(false);

type Follower = (key: PageKey) => void;

const inFields = new Set<Follower>();
const onPage = new Set<Follower>();

/** Hears the keys pressed, before the page does when `inField`, until what it gives is called. */
export function followPressed(pressed: Follower, inField = false): () => void {
  const followers = inField ? inFields : onPage;
  const follower: Follower = (key) => pressed(key);
  followers.add(follower);
  return () => followers.delete(follower);
}

/** Has the page hear a key, as a browser's window does. */
export function pressOnPage(key: Key): void {
  let isDone = false;
  const pressed: PageKey = {
    ...key,
    target: null,
    get defaultPrevented() {
      return isDone;
    },
    preventDefault: () => {
      isDone = true;
    },
  };
  for (const follower of [...inFields, ...onPage]) follower(pressed);
}
