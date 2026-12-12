/** Whether `member` ticked the last open task of a day's list: the list showed the tasks `before`
 *  open, shows none open now, `after`, and each of them was closed by `member`'s tick, as `ticked`
 *  says who ticked each task that's done. A list that showed none open hasn't been finished now. */
export function tickedTheLast(
  member: string,
  before: ReadonlySet<string>,
  after: ReadonlySet<string>,
  ticked: ReadonlyMap<string, string>,
): boolean {
  if (before.size === 0 || after.size > 0) return false;
  return [...before].every((id) => ticked.get(id) === member);
}
