import type { Stroke } from "@foyer/shared/gen/foyer/ink/v1/ink_pb";
import { useEffect, useMemo, useState } from "react";
import type { HouseholdSync } from "../sync/household-sync";

/** Follows a page's ink while the page is shown, which on the iPad also counts it as opened, or,
 *  unless it `follows` it, only pulls it, while another page shown beside it is followed. */
export function useFollowInk(pageId: string, sync: HouseholdSync, follows = true): void {
  useEffect(() => {
    if (follows) {
      sync.followInk(pageId);
      return;
    }
    sync.showInk(pageId);
    return () => sync.hideInk(pageId);
  }, [sync, pageId, follows]);
}

/** The ink on a page, which the device follows while the page is shown, unless it `follows`
 *  another page shown beside it. On the iPad, the strokes the eraser is passing over are hidden
 *  until it lifts. */
export function usePageInk(
  pageId: string,
  strokes: ReadonlyMap<string, Stroke>,
  sync: HouseholdSync,
  follows = true,
): {
  onPage: Stroke[];
  shown: Stroke[];
  setErasing: (strokeIds: ReadonlySet<string>) => void;
} {
  useFollowInk(pageId, sync, follows);
  const [erasing, setErasing] = useState<ReadonlySet<string>>(new Set());
  const onPage = useMemo(
    () => [...strokes.values()].filter((stroke) => stroke.pageId === pageId),
    [strokes, pageId],
  );
  const shown = useMemo(() => onPage.filter(({ id }) => !erasing.has(id)), [onPage, erasing]);
  return { onPage, shown, setErasing };
}
