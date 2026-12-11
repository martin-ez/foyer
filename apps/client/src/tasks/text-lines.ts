import { useState } from "react";
import type { TextLayoutEvent, TextProps } from "react-native";
import type { TextLine } from "./struck-lines";

/** Where each line of a text lies within it, as iOS lays them out, while `measuring`: spread
 *  `props` on the text. `text` is what it says, which the web needs to measure it again. */
export function useTextLines(
  measuring: boolean,
  _text: string,
): { lines: readonly TextLine[]; props: Pick<TextProps, "onTextLayout"> } {
  const [lines, setLines] = useState<readonly TextLine[]>([]);
  const onTextLayout = ({ nativeEvent }: TextLayoutEvent) => {
    const laid = nativeEvent.lines.map(({ x, y, width, height }) => ({ x, y, width, height }));
    setLines((were) => (sameLines(were, laid) ? were : laid));
  };
  return { lines: measuring ? lines : [], props: { onTextLayout } };
}

function sameLines(a: readonly TextLine[], b: readonly TextLine[]): boolean {
  return (
    a.length === b.length &&
    a.every((line, index) => {
      const other = b[index];
      return (
        other !== undefined &&
        line.x === other.x &&
        line.y === other.y &&
        line.width === other.width &&
        line.height === other.height
      );
    })
  );
}
