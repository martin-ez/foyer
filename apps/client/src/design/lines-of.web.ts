import { type Ref, useLayoutEffect, useRef, useState } from "react";
import type { HostInstance } from "react-native";
import { elementOf } from "./moved-view";

/** A line of words, by where it lies among them all. */
export type Line = { left: number; middle: number; width: number };

/** The lines `name` takes on the page while `on`, in the words that take the props `words`. */
export function useLinesOf(
  name: string,
  on: boolean,
): { lines: Line[]; words: { ref: Ref<HostInstance> } } {
  const words = useRef<HostInstance>(null);
  const [found, setFound] = useState<Line[]>([]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another name takes other lines.
  useLayoutEffect(() => {
    if (!on || !words.current) return;
    const element = elementOf(words.current);
    const look = () => setFound((before) => unlessSame(before, unscaledLinesOf(element)));
    look();
    const sizes = new ResizeObserver(look);
    sizes.observe(element);
    return () => sizes.disconnect();
  }, [name, on]);
  return { lines: found, words: { ref: words } };
}

function unscaledLinesOf(element: HTMLElement): Line[] {
  const box = element.getBoundingClientRect();
  const scale = box.width / element.offsetWidth || 1;
  const range = document.createRange();
  range.selectNodeContents(element);
  const lines: Line[] = [];
  for (const rect of range.getClientRects()) {
    const left = (rect.left - box.left) / scale;
    const middle = ((rect.top + rect.bottom) / 2 - box.top) / scale;
    const width = rect.width / scale;
    const line = lines.at(-1);
    if (line && Math.abs(line.middle - middle) < rect.height / scale / 2) {
      line.width = left + width - line.left;
    } else lines.push({ left, middle, width });
  }
  return lines;
}

function unlessSame(before: Line[], after: Line[]): Line[] {
  return JSON.stringify(before) === JSON.stringify(after) ? before : after;
}
