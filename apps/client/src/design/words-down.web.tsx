import type { TextStyle } from "react-native";
import type { TextKind } from "./tokens";
import { Words } from "./words";

/** Words written down the page instead of across it, on one line that takes the height left. */
export function WordsDown({ kind, words }: { kind: TextKind; words: string }) {
  return (
    <Words kind={kind} numberOfLines={1} style={down}>
      {words}
    </Words>
  );
}

const down = { flex: 1, minHeight: 0, writingMode: "vertical-rl" } as TextStyle;
