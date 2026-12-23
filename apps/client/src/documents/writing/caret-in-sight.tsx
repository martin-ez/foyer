import { useLayoutEffect } from "react";
import { useDesign } from "../design/design";
import { afterMoves } from "../design/stillness";
import { covered } from "../frame/covered";
import type { PageParts } from "../frame/parts";
import { useStore } from "../frame/store";
import { useRead } from "../household/household-context";
import { useEditor } from "./editor-context";
import type { Paper } from "./paper";

const clearance = 10;

/** Scrolls a page so that the caret, and what a row says under its last words, is never under the
 *  keyboard, the toolbar or the bar at the top. */
export function CaretInSight({ paper, parts }: { paper: Paper; parts: PageParts }) {
  const editor = useEditor();
  const { edges, sizes, grow } = useDesign();
  const under = useStore(covered);
  const on = useRead(editor.on, (now) =>
    now?.paper === paper ? { id: now.id, to: now.to, length: now.text.length } : null,
  );
  useLayoutEffect(() => {
    if (!on || under === 0) return;
    const look = () => {
      const { scroll, rows, title } = parts;
      const row = rows.get(on.id)?.row;
      const name = on.id === paper.id ? title.name : rows.get(on.id)?.name;
      if (!scroll || !name) return;
      const box = scroll.getBoundingClientRect();
      const caret = caretIn(name, on.to);
      const isLastLine = name.getBoundingClientRect().bottom - caret.bottom < caret.height / 2;
      const end = isLastLine && row ? row.getBoundingClientRect().bottom : caret.bottom;
      const [top, bottom] = [box.top + edges.top + sizes.bar, box.bottom - under];
      const past = end + grow(clearance) - bottom;
      const short = top + grow(clearance) - caret.top;
      if (past > 0) scroll.scrollTop += past;
      else if (short > 0) scroll.scrollTop -= short;
    };
    const row = parts.rows.get(on.id)?.row;
    const sizesOfRow = new ResizeObserver(() => afterMoves(look));
    if (row) sizesOfRow.observe(row);
    const stop = afterMoves(look);
    return () => {
      stop();
      sizesOfRow.disconnect();
    };
  }, [on, under, paper, parts, edges, sizes, grow]);
  return null;
}

function caretIn(words: HTMLElement, at: number): DOMRect {
  const walker = document.createTreeWalker(words, NodeFilter.SHOW_TEXT);
  let left = at;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const length = node.textContent?.length ?? 0;
    if (left > length) {
      left -= length;
      continue;
    }
    const range = document.createRange();
    range.setStart(node, left);
    const box = range.getClientRects()[0];
    return box ?? words.getBoundingClientRect();
  }
  return words.getBoundingClientRect();
}
