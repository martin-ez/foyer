import type { ReactNode } from "react";
import { Text, View } from "react-native";

/** Keeps a few words of a sentence, and what's between them, on one line, when they're
 *  `unbroken`. */
export function Together({ children }: { children: ReactNode }) {
  return <Text>{children}</Text>;
}

/** Something small drawn before a word of a sentence, `room` points from it. */
export function BeforeWord({ room, children }: { room: number; children: ReactNode }) {
  return <View style={{ marginRight: room, transform: [{ translateY: 1 }] }}>{children}</View>;
}

/** Words that `Together` keeps on one line: their spaces are ones no line breaks at. */
export function unbroken(words: string): string {
  return words.replaceAll(" ", "\u00A0");
}
