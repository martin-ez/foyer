import type { ReactNode } from "react";
import { View } from "react-native";
import { type Design, stylesFrom } from "../design/design";
import { widthOf } from "../design/measure";
import { useFading } from "./parts";

/** The words of a place's title: its name, and what's beside that. */
export type TitleWords = { name: string; beside?: string };

/** A choice that stays by the title of a place while its sheets turn: beside it, or `isUnder` it
 *  when there's no room there. */
export function ByTitle({ isUnder, children }: { isUnder: boolean; children: ReactNode }) {
  const fading = useFading();
  const styles = useStyles();
  return (
    <View ref={fading} style={isUnder ? styles.under : styles.beside}>
      {children}
    </View>
  );
}

/** How much room a choice under the title takes there, in points. */
export function roomUnderTitle({ grow, spacing }: Design): number {
  return grow(choiceTall) + spacing.beside;
}

/** Whether text is so large that a choice goes under the title. */
export function isLargeText({ scale }: Design): boolean {
  return scale >= largeText;
}

/** Whether a title is on one line of a page this `width`, beside a choice this `wide` at the usual
 *  size of text, or alone for 0. */
export function fitsByTitle(
  { name, beside }: TitleWords,
  wide: number,
  design: Design,
  width: number,
) {
  const { grow, spacing, text } = design;
  const choice = wide === 0 ? 0 : grow(wide) + spacing.beside;
  const besideIt = beside ? spacing.beside + wideIn(beside, text.besideTitle) : 0;
  return wideIn(name, text.placeTitle) + besideIt <= width - 2 * spacing.page - choice;
}

const largeText = 1.2;
const choiceInset = 3;
const choiceTall = 44;

function wideIn(words: string, { fontFamily, fontSize, fontWeight }: Design["text"]["placeTitle"]) {
  return widthOf(words, {
    family: String(fontFamily),
    size: Number(fontSize),
    weight: Number(fontWeight),
  });
}

const useStyles = stylesFrom(({ grow, spacing, text }) => ({
  beside: { position: "absolute", top: grow(-1), right: spacing.edge },
  under: {
    position: "absolute",
    top: Number(text.placeTitle.lineHeight) + spacing.close,
    left: spacing.page - grow(choiceInset),
  },
}));
