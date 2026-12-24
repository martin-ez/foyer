import type { TextRun } from "@foyer/shared/documents";
import type { TextStyle } from "react-native";
import { lines } from "./tokens";

/** How words look in their style. Bold and italic letters take the room of plain ones, so the field
 *  over them has its caret where they are. */
export function styleOfRun({ bold, italic }: Pick<TextRun, "bold" | "italic">): TextStyle {
  return {
    ...(bold ? { WebkitTextStroke: `${lines.bold}px currentColor` } : {}),
    ...(italic ? { fontStyle: "oblique 10deg", fontSynthesis: "style" } : {}),
  } as TextStyle;
}

/** How the name of something that's linked looks in the space whose colour `colour` is. */
export function underlined(colour: string): TextStyle {
  return {
    textDecorationLine: "underline",
    textDecorationColor: colour,
    textDecorationThickness: `${lines.link}px`,
    textUnderlineOffset: "4px",
  } as TextStyle;
}
