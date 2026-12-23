import type { Step } from "./trail";

/** The row a page is on its way off from, and how wide the colour was that joined the two. */
export type LeftJoin = { step: Step; width: number };

/** The rows to join to a column beside, out of the one that's `opened` and the one it `left`, each
 *  with how wide its colour stays, or null while it follows its row. */
export function joinsOf(
  opened: Step | null,
  left: LeftJoin | null,
): { step: Step; leftWidth: number | null }[] {
  const isLeft = left && left.step.id !== opened?.id;
  return [
    ...(isLeft ? [{ step: left.step, leftWidth: left.width }] : []),
    ...(opened && opened.way !== "link" ? [{ step: opened, leftWidth: null }] : []),
  ];
}
