import type { Stroke } from "@foyer/shared/gen/foyer/ink/v1/ink_pb";
import { useEffect, useMemo, useState } from "react";
import type { HouseholdSync } from "../sync/household-sync";
import type { InkFrom, ShownInk } from "./ink-from";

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

const noInkFrom: readonly InkFrom[] = [];

/** The ink on a page, which the device follows unless it `follows` another page beside it, and
 *  the ink it shows of other pages in its boxes, `from`, which it only pulls, such as a week's
 *  days'. The strokes the iPad's eraser passes over hide until it lifts. Keep `from` the same. */
export function usePageInk(
  pageId: string,
  strokes: ReadonlyMap<string, Stroke>,
  sync: HouseholdSync,
  follows = true,
  from: readonly InkFrom[] = noInkFrom,
): {
  onPage: Stroke[];
  shown: Stroke[];
  from: ShownInk[];
  shownFrom: ShownInk[];
  setErasing: (strokeIds: ReadonlySet<string>) => void;
} {
  useFollowInk(pageId, sync, follows);
  useShowInk(from, sync);
  const [erasing, setErasing] = useState<ReadonlySet<string>>(new Set());
  const onPage = useMemo(
    () => [...strokes.values()].filter((stroke) => stroke.pageId === pageId),
    [strokes, pageId],
  );
  const onOthers = useMemo(() => {
    const byPage = new Map<string, Stroke[]>(from.map(({ pageId }) => [pageId, []]));
    for (const stroke of strokes.values()) byPage.get(stroke.pageId)?.push(stroke);
    return from.map((page) => ({ ...page, strokes: byPage.get(page.pageId) ?? [] }));
  }, [strokes, from]);
  const shown = useMemo(() => onPage.filter(({ id }) => !erasing.has(id)), [onPage, erasing]);
  const shownFrom = useMemo(
    () =>
      erasing.size === 0
        ? onOthers
        : onOthers.map((page) => ({
            ...page,
            strokes: page.strokes.filter(({ id }) => !erasing.has(id)),
          })),
    [onOthers, erasing],
  );
  return { onPage, shown, from: onOthers, shownFrom, setErasing };
}

function useShowInk(from: readonly InkFrom[], sync: HouseholdSync): void {
  const pageIds = from.map(({ pageId }) => pageId).join(" ");
  useEffect(() => {
    const shown = pageIds === "" ? [] : pageIds.split(" ");
    for (const pageId of shown) sync.showInk(pageId);
    return () => {
      for (const pageId of shown) sync.hideInk(pageId);
    };
  }, [sync, pageIds]);
}
