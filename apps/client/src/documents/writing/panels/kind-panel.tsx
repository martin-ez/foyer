import type { RowKind } from "@foyer/shared/documents";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { Pressable, View } from "react-native";
import { stylesFrom } from "../../design/design";
import type { TextKind } from "../../design/tokens";
import { keepsCaret } from "../../design/views";
import { Words } from "../../design/words";
import { useEditor } from "../editor-context";
import { lineKinds } from "../slash";

const looks: Partial<Record<RowKind, TextKind>> = {
  [LineKind.HEADING]: "heading",
  [LineKind.SMALL_HEADING]: "smallHeading",
};

/** Every kind of line, each in its own letters, with the one the line is filled. */
export function KindPanel({ kind }: { kind: RowKind | null }) {
  const editor = useEditor();
  const styles = useStyles();
  const onlyWords = editor.on.get()?.paper.onlyWords ?? false;
  const kinds = lineKinds.filter((each) => !onlyWords || each.kind !== "task");
  return (
    <View role="radiogroup" aria-label="Kind of line" style={styles.kinds}>
      {kinds.map((each) => {
        const isChosen = each.kind === kind;
        return (
          <Pressable
            key={each.name}
            role="radio"
            aria-checked={isChosen}
            {...keepsCaret}
            onPress={() => {
              editor.turn(each.kind);
              editor.closePanel();
            }}
            style={[styles.kind, isChosen && styles.chosen]}
          >
            <Words kind={looks[each.kind] ?? "choice"} tone={isChosen ? "onInk" : "ink"}>
              {each.name}
            </Words>
          </Pressable>
        );
      })}
    </View>
  );
}

const useStyles = stylesFrom(({ colours, grow, radii, spacing }) => ({
  kinds: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: grow(8),
    paddingVertical: spacing.heading,
    paddingHorizontal: spacing.edge,
  },
  kind: {
    flexBasis: "40%",
    flexGrow: 1,
    height: grow(50),
    justifyContent: "center",
    paddingHorizontal: spacing.heading,
    borderRadius: radii.tool,
    backgroundColor: colours.card,
  },
  chosen: { backgroundColor: colours.ink },
}));
