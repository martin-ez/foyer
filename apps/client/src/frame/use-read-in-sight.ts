import { use, useEffect, useEffectEvent } from "react";
import { followComingBack } from "./coming-back";
import { PagePartsContext } from "./parts";

/** Calls `read` each time the page a view is on comes into sight: as it opens, once the page over it
 *  or opened beside it closes, and as someone comes back from another tab, window or app. */
export function useReadInSight(read: () => void) {
  const { inSight, opened } = use(PagePartsContext);
  const reads = useEffectEvent(read);
  useEffect(() => {
    const look = () => {
      if (inSight.get()) reads();
    };
    const stops = [
      inSight.follow(look),
      opened.follow(() => {
        if (opened.get() === null) look();
      }),
      followComingBack(look),
    ];
    look();
    return () => {
      for (const stop of stops) stop();
    };
  }, [inSight, opened]);
}
