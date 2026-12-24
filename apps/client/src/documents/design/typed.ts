import type { TextRun } from "@foyer/shared/documents";
import type { TextStyle } from "react-native";

/** How words look in their style. Bold and italic letters take the room of plain ones, so the field
 *  over them has its caret where they are. */
export function styleOfRun({ bold, italic }: Pick<TextRun, "bold" | "italic">): TextStyle {
  return {
    ...(bold ? { fontWeight: 700 } : {}),
    ...(italic ? { fontStyle: "italic" } : {}),
  };
}

/** How the name of something that's linked looks in the space whose colour `colour` is. */
export function underlined(colour: string): TextStyle {
  return { textDecorationLine: "underline", textDecorationColor: colour };
}
