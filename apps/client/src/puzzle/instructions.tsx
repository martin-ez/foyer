import { View, type ViewProps } from "react-native";
import { Button } from "../design/button";
import { stylesFrom, useDesign } from "../design/design";
import { puzzleHelp } from "../design/tokens";
import { Words } from "../design/words";
import type { Explained } from "./shown-how";
import { SmallBoard } from "./small-board";

/** What the puzzle's page explains, each with a small board that shows it, and the button that goes
 *  on to the puzzle. One alone has a larger board. */
export function Instructions({
  explained,
  isWide,
  goesOn,
  onGoOn,
}: {
  explained: readonly Explained[];
  isWide: boolean;
  goesOn: string;
  onGoOn: () => void;
}) {
  const { grow } = useDesign();
  const styles = useStyles();
  const help = isWide ? puzzleHelp.onWide : puzzleHelp.onPhone;
  const isAlone = explained.length === 1;
  const isMany = explained.length > 3;
  const board = isMany ? help.ofFour : help.board;
  const paddingVertical = grow(isMany ? help.rowOfFour : help.row);
  return (
    <View style={[styles.explains, isWide && styles.onWide]}>
      <View role={"list" as ViewProps["role"]} style={styles.list}>
        {explained.map((each, index) =>
          isAlone ? (
            <View
              key={each.name}
              role={"listitem" as ViewProps["role"]}
              style={{ gap: grow(help.between) }}
            >
              <View style={{ marginLeft: -grow(help.past) }}>
                <SmallBoard shows={each.shows} width={grow(help.alone)} index={index} />
              </View>
              <Says {...each} isLarge />
            </View>
          ) : (
            <View
              key={each.name}
              role={"listitem" as ViewProps["role"]}
              style={[styles.one, { gap: grow(help.between), paddingVertical }]}
            >
              <SmallBoard shows={each.shows} width={grow(board)} index={index} />
              <View style={styles.besideBoard}>
                <Says {...each} isLarge={isWide} />
              </View>
            </View>
          ),
        )}
      </View>
      <View style={styles.goesOn}>
        <Button main wide title={goesOn} onPress={onGoOn} />
      </View>
    </View>
  );
}

function Says({ name, says, isLarge }: Pick<Explained, "name" | "says"> & { isLarge: boolean }) {
  const styles = useStyles();
  return (
    <View style={styles.says}>
      <Words kind={isLarge ? "heading" : "smallHeading"} role="heading" aria-level={2}>
        {name}
      </Words>
      <Words kind="shows">{says}</Words>
    </View>
  );
}

const useStyles = stylesFrom(({ grow, spacing }) => ({
  explains: { paddingTop: spacing.heading, paddingHorizontal: spacing.page },
  onWide: { maxWidth: grow(puzzleHelp.widest), paddingTop: 0, paddingHorizontal: 0 },
  list: { alignItems: "stretch" },
  one: { flexDirection: "row", flexWrap: "wrap", alignItems: "center" },
  besideBoard: { flexGrow: 1, flexShrink: 1, flexBasis: grow(puzzleHelp.words) },
  says: { gap: grow(2) },
  goesOn: {
    alignSelf: "flex-start",
    minWidth: grow(132),
    marginTop: spacing.heading,
    marginBottom: spacing.pageEnd,
  },
}));
