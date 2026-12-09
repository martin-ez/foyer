import type { Stroke } from "@foyer/shared/gen/foyer/ink/v1/ink_pb";
import { useEffect, useMemo, useState } from "react";
import type { PageInBox } from "../page/page-in-box";
import type { HouseholdSync } from "../sync/household-sync";
import type { ShownInk } from "./ink-from";

/** Shows a page's ink while the page is shown: the device pulls it, keeps the strokes the
 *  household sends for it, and on the iPad counts it as opened. Unless `follows` is false, the
 *  device is on the page, and pulls its ink before any page shown beside it. */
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

const noBoxes: readonly PageInBox[] = [];

/** The ink on a page, which the device is on unless `follows` is false, and the ink it shows of
 *  other pages in its boxes, `from`, such as a week's days'. The strokes the iPad's eraser passes
 *  over hide until it lifts. Keep `from` the same. */
export function usePageInk(
  pageId: string,
  strokes: ReadonlyMap<string, Stroke>,
  sync: HouseholdSync,
  follows = true,
  from: readonly PageInBox[] = noBoxes,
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

function useShowInk(from: readonly PageInBox[], sync: HouseholdSync): void {
  const pageIds = from.map(({ pageId }) => pageId).join(" ");
  useEffect(() => {
    const shown = pageIds === "" ? [] : pageIds.split(" ");
    for (const pageId of shown) sync.showInk(pageId);
    return () => {
      for (const pageId of shown) sync.hideInk(pageId);
    };
  }, [sync, pageIds]);
}
