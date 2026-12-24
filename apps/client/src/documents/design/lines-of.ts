import { useCallback, useState } from "react";
import type { TextProps } from "react-native";

/** A line of words, by where it lies among them all. */
export type Line = { left: number; middle: number; width: number };

const none: Line[] = [];

/** The lines `name` takes on the page while `on`, in the words that take the props `words`. */
export function useLinesOf(
  _name: string,
  on: boolean,
): { lines: Line[]; words: Pick<TextProps, "onTextLayout"> } {
  const [found, setFound] = useState(none);
  const onTextLayout = useCallback<NonNullable<TextProps["onTextLayout"]>>(({ nativeEvent }) => {
    const lines = nativeEvent.lines.map(({ x, y, width, height }) => ({
      left: x,
      middle: y + height / 2,
      width,
    }));
    setFound((before) => (JSON.stringify(before) === JSON.stringify(lines) ? before : lines));
  }, []);
  return { lines: on ? found : none, words: { onTextLayout } };
}
