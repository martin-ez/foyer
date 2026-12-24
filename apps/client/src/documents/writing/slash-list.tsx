import type { RowKind } from "@foyer/shared/documents";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { type Role, View } from "react-native";
import { stylesFrom, useDesign } from "../design/design";
import { Circle, Drawing } from "../design/drawing";
import { Picture } from "../design/picture";
import { lines } from "../design/tokens";
import { Words } from "../design/words";
import type { Slash } from "./editor";
import { useEditor } from "./editor-context";
import { Offered } from "./offered";
import type { SlashChoice } from "./slash";

/** What an empty line can become, above the toolbar, with the one Return takes in the light. */
export function SlashList({ slash: { choices, lit } }: { slash: Slash }) {
  const editor = useEditor();
  const styles = useStyles();
  return (
    <View role={"listbox" as Role} aria-label="What this line becomes" style={styles.list}>
      {choices.map((choice, index) => (
        <Offered
          key={choice.name}
          isLit={index === lit}
          onPress={() => editor.take(choice)}
          style={styles.choice}
        >
          <View style={styles.mark}>
            <KindMark kind={choice.kind} />
          </View>
          <Words kind="choice">{choice.name}</Words>
        </Offered>
      ))}
    </View>
  );
}

const marks: Record<Exclude<RowKind, "task"> | "link", string> = {
  [LineKind.TEXT]: "Aa",
  [LineKind.HEADING]: "H",
  [LineKind.SMALL_HEADING]: "h",
  [LineKind.BULLET]: "•",
  [LineKind.NUMBER]: "1.",
  link: "@",
};

function KindMark({ kind }: { kind: SlashChoice["kind"] }) {
  const { colours, grow } = useDesign();
  if (kind === LineKind.PICTURE) return <Picture icon="picture" size={20} line="strong" />;
  if (kind !== "task") return <Words kind="choice">{marks[kind]}</Words>;
  return (
    <Drawing width={grow(18)} height={grow(18)} box={[22, 22]}>
      <Circle cx="11" cy="11" r="9.5" stroke={colours.ink} strokeWidth={lines.mark} />
    </Drawing>
  );
}

const useStyles = stylesFrom(({ grow, spacing }) => ({
  list: {
    flexDirection: "row",
    flexWrap: "wrap",
    rowGap: grow(2),
    paddingVertical: spacing.close,
    paddingHorizontal: grow(8),
  },
  choice: { gap: spacing.beside, width: "50%" },
  mark: { width: grow(22), alignItems: "center" },
}));
