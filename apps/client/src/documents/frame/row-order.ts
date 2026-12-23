/** Where a row goes that's dragged `by` points in a list whose rows are `height` tall: its new index
 *  among them. */
export function indexAfter(from: number, by: number, height: number, count: number): number {
  return Math.max(0, Math.min(count - 1, from + Math.round(by / height)));
}

/** The one a row goes after once it's at `to` among the others, null when it's first, or undefined
 *  where it was already. */
export function rowBefore(ids: readonly string[], from: number, to: number) {
  if (from === to) return undefined;
  const others = ids.filter((_, index) => index !== from);
  return others[to - 1] ?? null;
}
