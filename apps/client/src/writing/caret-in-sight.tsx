import { useLayoutEffect, useRef } from "react";
import { type Design, useDesign } from "../design/design";
import { afterMoves } from "../design/stillness";
import { useCovered, useCoveredByMessage } from "../frame/covered";
import type { PageParts } from "../frame/parts";
import { useRead } from "../household/household-context";
import type { Coming } from "../pictures/coming-photos";
import { boxAt } from "./caret-place";
import { useEditor } from "./editor-context";
import type { Paper } from "./paper";

const clearance = 10;

/** Scrolls a page so that the caret, and what a row says under its last words, is never under the
 *  keyboard, the toolbar, a message or the bar at the top. Once the place of a photo picked from
 *  that row shows under it, that comes into sight with it. */
export function CaretInSight({ paper, parts }: { paper: Paper; parts: PageParts }) {
  const editor = useEditor();
  const design = useDesign();
  const under = useCovered();
  const message = useCoveredByMessage();
  const latestMessage = useRef(message);
  latestMessage.current = message;
  const on = useRead(editor.on, (now) =>
    now?.paper === paper ? { id: now.id, to: now.to, length: now.text.length } : null,
  );
  useLayoutEffect(() => {
    if (!on || under === 0) return;
    const look = () => {
      const line = lineAt(on, paper, parts);
      if (line) bringOver(under + latestMessage.current, line, design);
    };
    const row = parts.rows.get(on.id)?.row;
    const sizesOfRow = new ResizeObserver(() => afterMoves(look));
    if (row) sizesOfRow.observe(row);
    const stop = afterMoves(look);
    return () => {
      stop();
      sizesOfRow.disconnect();
    };
  }, [on, under, paper, parts, design]);
  const latestOn = useRef(on);
  latestOn.current = on;
  const comingId = useRead(editor.pictures.coming.all, (all) => {
    const isPickedHere = ({ isLate, spot }: Coming) =>
      isLate && spot.paper === paper && (spot.rowId ?? paper.id) === on?.id;
    return all.find(isPickedHere)?.photos[0] ?? null;
  });
  useLayoutEffect(() => {
    if (comingId === null || under === 0) return;
    return afterMoves(() => {
      const line = latestOn.current && lineAt(latestOn.current, paper, parts);
      const place = parts.rows.get(comingId)?.row;
      if (!line || !place) return;
      const end = place.getBoundingClientRect().bottom;
      bringOver(under + latestMessage.current, { ...line, end }, design);
    });
  }, [comingId, under, paper, parts, design]);
  useLayoutEffect(() => {
    if (!on || message === 0) return;
    return afterMoves(() => {
      const line = lineAt(on, paper, parts);
      if (line && isSeenOver(under, line, design)) bringOver(under + message, line, design);
    });
  }, [on, under, message, paper, parts, design]);
  return null;
}

type Line = { scroll: HTMLElement; caret: DOMRect; end: number };

function lineAt(
  on: { id: string; to: number },
  paper: Paper,
  { scroll, rows, title }: PageParts,
): Line | null {
  const row = rows.get(on.id)?.row;
  const name = on.id === paper.id ? title.name : rows.get(on.id)?.name;
  if (!scroll || !name) return null;
  const caret = boxAt(name, on.to);
  const isLastLine = name.getBoundingClientRect().bottom - caret.bottom < caret.height / 2;
  const end = isLastLine && row ? row.getBoundingClientRect().bottom : caret.bottom;
  return { scroll, caret, end };
}

function inSight(under: number, { scroll }: Line, { edges, sizes }: Design) {
  const box = scroll.getBoundingClientRect();
  return { top: box.top + edges.top + sizes.bar, bottom: box.bottom - under };
}

function isSeenOver(under: number, line: Line, design: Design): boolean {
  const { top, bottom } = inSight(under, line, design);
  return line.caret.bottom > top && line.caret.top < bottom;
}

function bringOver(under: number, line: Line, design: Design) {
  const { scroll, caret, end } = line;
  const { top, bottom } = inSight(under, line, design);
  const around = design.grow(clearance);
  const past = Math.max(0, end + around - bottom);
  const spare = caret.top - around - top;
  const by = Math.min(past, spare);
  if (by !== 0) scroll.scrollTop += by;
}
