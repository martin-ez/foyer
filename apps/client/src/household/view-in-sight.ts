import { use, useCallback } from "react";
import { PagePartsContext } from "../frame/parts";
import { useHousehold, useRead } from "./household-context";
import type { HouseholdView } from "./view";

/** What `read` gives of the household, as `useView` does, for a view with much to work out and draw.
 *  While its page is all under another, it follows only once nothing has moved for a moment, or as
 *  soon as the page comes into sight. */
export function useViewInSight<Read>(read: (view: HouseholdView) => Read): Read {
  const { view } = useHousehold();
  const { inSight } = use(PagePartsContext);
  const follow = useCallback(
    (changed: () => void) => view.followOnceStill(changed, inSight),
    [view, inSight],
  );
  return useRead(view, read, follow);
}
