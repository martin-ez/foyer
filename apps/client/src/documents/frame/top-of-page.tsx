import { use, useSyncExternalStore } from "react";
import type { Hue } from "../design/colours";
import { useTopColour } from "../design/page-look";
import { useTopOfPaint } from "../design/paint";
import { useColumn } from "./column";
import { PageTrailContext, useFrame } from "./frame-context";
import { lastOf } from "./trail";

/** Carries the watercolour along the top of a page on into a phone's status bar, while that page is
 *  in front. */
export function TopOfPage(paint: { seed: string; hue: Hue }) {
  return useColumn() ? null : <TopOfScreen {...paint} />;
}

function TopOfScreen({ seed, hue }: { seed: string; hue: Hue }) {
  const { places } = useFrame();
  const { id } = lastOf(use(PageTrailContext));
  const isInFront = useSyncExternalStore(
    places.place.follow,
    () => lastOf(places.place.get().trail).id === id,
  );
  const colour = useTopOfPaint(seed, hue);
  useTopColour(isInFront ? colour : null);
  return null;
}
