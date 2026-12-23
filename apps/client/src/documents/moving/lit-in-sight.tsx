import { useLayoutEffect, useRef } from "react";
import { useDesign } from "../design/design";
import { afterMoves } from "../design/stillness";
import { useCovered, useCoveredByMessage } from "../frame/covered";
import type { PageParts } from "../frame/parts";
import { bringIntoSight, isSeenOver } from "./into-sight";

/** Scrolls a page so that the row someone is sorting is never under the bar at the bottom, nor under
 *  a message over it. A message that comes with the row is counted in the same move. */
export function LitInSight({ id, parts }: { id: string | null; parts: PageParts }) {
  const { edges, sizes, grow } = useDesign();
  const under = useCovered();
  const message = useCoveredByMessage();
  const latestMessage = useRef(message);
  latestMessage.current = message;
  const counted = useRef(0);
  useLayoutEffect(() => {
    if (id === null || under === 0) return;
    let isLit = true;
    const look = () => {
      if (!isLit) return;
      counted.current = latestMessage.current;
      bringIntoSight(parts, id, { edges, sizes, grow }, { under: under + counted.current });
    };
    const stop = afterMoves(() => queueMicrotask(look));
    return () => {
      isLit = false;
      stop();
    };
  }, [id, under, parts, edges, sizes, grow]);
  useLayoutEffect(() => {
    if (message === 0) counted.current = 0;
    if (id === null || message === 0) return;
    return afterMoves(() => {
      if (message <= counted.current) return;
      counted.current = message;
      const design = { edges, sizes, grow };
      if (!isSeenOver(parts, id, design, under)) return;
      bringIntoSight(parts, id, design, { under: under + message });
    });
  }, [id, under, message, parts, edges, sizes, grow]);
  return null;
}
