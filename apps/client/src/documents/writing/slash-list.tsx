import type { RowKind } from "@foyer/shared/documents";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { Pressable, type Role, View } from "react-native";
import { stylesFrom, useDesign } from "../design/design";
import { Drawing } from "../design/drawing";
import { Picture } from "../design/picture";
import { lines } from "../design/tokens";
import { keepsCaret } from "../design/views";
import { Words } from "../design/words";
import type { Slash } from "./editor";
import { useEditor } from "./editor-context";
import type { SlashChoice } from "./slash";

/** What an empty line can become, above the toolbar, with the one Return takes in the light. */
export function SlashList({ slash: { choices, lit } }: { slash: Slash }) {
  const editor = useEditor();
  const styles = useStyles();
  return (
    <View role={"listbox" as Role} aria-label="What this line becomes" style={styles.list}>
      {choices.map((choice, index) => (
        <Pressable
          key={choice.name}
          role="option"
          aria-selected={index === lit}
          {...keepsCaret}
          onPress={() => editor.take(choice)}
          style={[styles.choice, index === lit && styles.lit]}
        >
          <View style={styles.mark}>
            <KindMark kind={choice.kind} />
          </View>
          <Words kind="choice">{choice.name}</Words>
        </Pressable>
      ))}
    </View>
  );
}

const marks: Record<Exclude<RowKind, "task">, string> = {
  [LineKind.TEXT]: "Aa",
  [LineKind.HEADING]: "H",
  [LineKind.SMALL_HEADING]: "h",
  [LineKind.BULLET]: "•",
  [LineKind.NUMBER]: "1.",
};

function KindMark({ kind }: { kind: SlashChoice["kind"] }) {
  const { colours, grow } = useDesign();
  if (kind === LineKind.PICTURE) return <Picture icon="picture" size={20} line="strong" />;
  if (kind !== "task") return <Words kind="choice">{marks[kind]}</Words>;
  return (
    <Drawing width={grow(18)} height={grow(18)} box={[22, 22]}>
      <circle cx="11" cy="11" r="9.5" stroke={colours.ink} strokeWidth={lines.mark} />
    </Drawing>
  );
}

const useStyles = stylesFrom(({ colours, grow, lines, spacing }) => ({
  list: {
    flexDirection: "row",
    flexWrap: "wrap",
    rowGap: grow(2),
    paddingVertical: spacing.close,
    paddingHorizontal: grow(8),
    borderTopWidth: lines.hair,
    borderTopColor: colours.edge,
    backgroundColor: colours.paper,
  },
  choice: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.beside,
    width: "50%",
    height: grow(46),
    paddingHorizontal: spacing.mark,
    borderRadius: grow(10),
  },
  lit: { backgroundColor: colours.chosen },
  mark: { width: grow(22), alignItems: "center" },
}));
