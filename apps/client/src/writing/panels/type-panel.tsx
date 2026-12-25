import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { Pressable, View } from "react-native";
import { stylesFrom, useDesign } from "../../design/design";
import { Circle, Drawing } from "../../design/drawing";
import { ItemOutline } from "../../design/marks";
import { Picture } from "../../design/picture";
import { lines, type TextKind } from "../../design/tokens";
import { keepsCaret, turnsWithSpace } from "../../design/views";
import { Words } from "../../design/words";
import { useView } from "../../household/household-context";
import type { On } from "../editor";
import { useEditor } from "../editor-context";
import { type LineType, typeName, typesFor } from "../line-types";

const looks: Partial<Record<LineType, TextKind>> = {
  [LineKind.HEADING]: "heading",
  [LineKind.SMALL_HEADING]: "smallHeading",
};

const letters: Partial<Record<LineType, string>> = {
  [LineKind.BULLET]: "•",
  [LineKind.NUMBER]: "1.",
};

/** Everything a line can be, or whether an item that can't be a line is a task, with what it is
 *  filled. */
export function TypePanel({ on, type }: { on: On; type: LineType }) {
  const editor = useEditor();
  const styles = useStyles();
  const types = useView((view) => typesFor(view, on));
  return (
    <View role="radiogroup" aria-label="Type" style={styles.types}>
      {types.map((each) => {
        const isChosen = each === type;
        const tone = isChosen ? "onInk" : "ink";
        const choose = () => (isChosen ? editor.closePanel() : editor.turnInto(each));
        return (
          <Pressable
            key={each}
            role="radio"
            aria-checked={isChosen}
            aria-label={typeName(each)}
            {...keepsCaret}
            onPress={choose}
            {...turnsWithSpace(choose)}
            style={[styles.type, styles.card, isChosen && styles.chosen]}
          >
            <Mark type={each} tone={tone} />
            <Words kind={looks[each] ?? "choice"} tone={tone}>
              {typeName(each)}
            </Words>
          </Pressable>
        );
      })}
      {types.length % 2 === 1 ? <View style={styles.type} /> : null}
    </View>
  );
}

function Mark({ type, tone }: { type: LineType; tone: "ink" | "onInk" }) {
  const { colours, grow } = useDesign();
  const styles = useStyles();
  const letter = letters[type];
  if (letter) {
    return (
      <Words kind="choice" tone={tone} style={styles.letter}>
        {letter}
      </Words>
    );
  }
  if (type === "link") return <Picture icon="link" size={18} line="leading" tone={tone} />;
  if (type === "page" || type === "event") return <ItemOutline is={type} colour={colours[tone]} />;
  if (type !== "task") return null;
  return (
    <Drawing width={grow(18)} height={grow(18)} box={[22, 22]}>
      <Circle cx="11" cy="11" r="10" stroke={colours[tone]} strokeWidth={lines.mark} />
    </Drawing>
  );
}

const useStyles = stylesFrom(({ colours, grow, radii, spacing }) => ({
  types: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: grow(8),
    paddingVertical: spacing.heading,
    paddingHorizontal: spacing.edge,
  },
  type: { flexBasis: "40%", flexGrow: 1, minWidth: grow(148) },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: grow(11),
    height: grow(50),
    paddingHorizontal: spacing.heading,
    borderRadius: radii.tool,
    backgroundColor: colours.card,
  },
  chosen: { backgroundColor: colours.ink },
  letter: { width: grow(18) },
}));
