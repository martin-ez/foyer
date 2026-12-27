import type { PaintValue } from "@foyer/shared";
import type { Store } from "../frame/store";

/** Nothing on the web, whose painter isn't on trial. */
export function PaintTrial(_: { trying: Store<PaintValue | null> }) {
  return null;
}
