import { AccessibilityInfo } from "react-native";

const settled = 250;

/** Has VoiceOver say `words` after whatever it's saying, unless the function it gives is called first:
 *  words that change quickly are then only said where they stop. */
export function sayOnceSettled(words: string): () => void {
  const saying = setTimeout(() => {
    AccessibilityInfo.announceForAccessibilityWithOptions(words, { queue: true });
  }, settled);
  return () => clearTimeout(saying);
}
