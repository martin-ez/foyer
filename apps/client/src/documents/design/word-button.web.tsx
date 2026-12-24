import { useDesign } from "./design";
import { keepsCaret } from "./views";
import type { Tone } from "./words";

/** Underlined words in the middle of a sentence that change what they say, in the letters of the
 *  words around them. They run on to the next line as those do. */
export function WordButton({
  words,
  tone = "label",
  onPress,
}: {
  words: string;
  tone?: Tone;
  onPress: () => void;
}) {
  const { colours, grow } = useDesign();
  return (
    <button
      type="button"
      {...(keepsCaret as object)}
      onClick={onPress}
      style={{
        display: "inline",
        margin: `${-grow(touchesPast)}px 0`,
        padding: `${grow(touchesPast)}px 0`,
        border: 0,
        background: "none",
        color: colours[tone],
        font: "inherit",
        textAlign: "left",
        cursor: "pointer",
        textDecorationLine: "underline",
        textDecorationColor: colours.underline,
        textDecorationThickness: 1,
        textUnderlineOffset: 4,
      }}
    >
      {words}
    </button>
  );
}

const touchesPast = 7;
