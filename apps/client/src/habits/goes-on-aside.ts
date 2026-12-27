import { useDesign } from "../design/design";
import { quilt } from "../design/tokens";
import { useColumn } from "../frame/column";

/** Whether the page goes on to the sides of what's written on it, as on a wide screen alone, so that
 *  what reaches the sides fades there. */
export function useGoesOnAside(): boolean {
  const column = useColumn();
  const { beside, grow } = useDesign();
  return column !== null && column.width > beside.words + 2 * grow(quilt.fades);
}
