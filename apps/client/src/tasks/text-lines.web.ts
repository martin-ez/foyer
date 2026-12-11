import { useCallback, useLayoutEffect, useState } from "react";
import type { Text, TextProps } from "react-native";
import { linesOfBoxes, type TextLine } from "./struck-lines";

/** Where each line of a text lies within it, as the browser lays them out, while `measuring`:
 *  spread `props` on the text. Measured again when `text` changes or the text is laid out again. */
export function useTextLines(
  measuring: boolean,
  text: string,
): {
  lines: readonly TextLine[];
  props: Pick<TextProps, "onLayout"> & { ref: (text: Text | null) => void };
} {
  const [element, setElement] = useState<HTMLElement | null>(null);
  const ref = useCallback((text: Text | null) => setElement(text as unknown as HTMLElement), []);
  const [lines, setLines] = useState<readonly TextLine[]>([]);
  const measure = useCallback(() => {
    if (!element) return;
    const box = element.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(element);
    const scale = element.offsetWidth > 0 ? box.width / element.offsetWidth : 1;
    setLines(linesOfBoxes([...range.getClientRects()], box, scale));
  }, [element]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new text is measured again.
  useLayoutEffect(() => {
    if (measuring) measure();
  }, [measuring, measure, text]);
  return {
    lines: measuring ? lines : [],
    props: { ref, onLayout: measuring ? measure : undefined },
  };
}
