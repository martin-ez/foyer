/** Whether someone has Foyer in front of them, rather than behind something else. */
export function isInSight(): boolean {
  return document.visibilityState === "visible";
}

/** Calls `changed` as Foyer goes out of sight or comes back, until what it gives is called. With
 *  `first`, it's called before those without it. */
export function followSight(
  changed: (inSight: boolean) => void,
  { first = false } = {},
): () => void {
  const look = () => changed(isInSight());
  const options = { capture: first };
  document.addEventListener("visibilitychange", look, options);
  return () => document.removeEventListener("visibilitychange", look, options);
}
