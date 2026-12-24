import { AppState } from "react-native";

type Changed = (inSight: boolean) => void;

const firstOnes = new Set<Changed>();
const others = new Set<Changed>();

let shown = AppState.currentState !== "background";

AppState.addEventListener("change", (state) => {
  const now = state === "background" ? false : state === "active" ? true : shown;
  if (now === shown) return;
  shown = now;
  for (const changed of [...firstOnes, ...others]) changed(shown);
});

/** Whether someone has Foyer in front of them, rather than behind something else. */
export function isInSight(): boolean {
  return shown;
}

/** Calls `changed` as Foyer goes out of sight or comes back, until what it gives is called. With
 *  `first`, it's called before those without it. */
export function followSight(changed: Changed, { first = false } = {}): () => void {
  const followers = first ? firstOnes : others;
  followers.add(changed);
  return () => followers.delete(changed);
}
