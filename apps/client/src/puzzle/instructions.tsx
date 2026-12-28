import { View, type ViewProps } from "react-native";
import { Button } from "../design/button";
import { stylesFrom, useDesign } from "../design/design";
import { puzzleHelp, puzzleWords } from "../design/tokens";
import { Words } from "../design/words";
import type { Explained, Explanation } from "./game";

/** What a game's page explains, each beside what shows it or all under one example, and the button
 *  that goes on to the puzzle. What shows one alone is larger. */
export function Instructions({
  explained: { says, Example },
  isWide,
  goesOn,
  onGoOn,
}: {
  explained: Explanation;
  isWide: boolean;
  goesOn: string;
  onGoOn: () => void;
}) {
  const { grow } = useDesign();
  const styles = useStyles();
  const help = isWide ? puzzleHelp.onWide : puzzleHelp.onPhone;
  const isAlone = says.length === 1;
  const isMany = says.length > 3;
  const board = isMany ? help.ofFour : help.board;
  const paddingVertical = grow(isMany ? help.rowOfFour : help.row);
  return (
    <View style={[styles.explains, isWide && styles.onWide]}>
      {Example ? (
        <View style={[styles.example, isWide && styles.exampleOnWide]}>
          <Example isWide={isWide} />
        </View>
      ) : null}
      <View role={"list" as ViewProps["role"]} style={styles.list}>
        {says.map((each, index) =>
          Example ? (
            <View key={each.name} role={"listitem" as ViewProps["role"]} style={styles.under}>
              <Says {...each} isLarge={isWide} />
            </View>
          ) : isAlone ? (
            <View
              key={each.name}
              role={"listitem" as ViewProps["role"]}
              style={{ gap: grow(help.between) }}
            >
              <View style={{ marginLeft: -grow(help.past) }}>
                {each.shows?.({ width: grow(help.alone), index })}
              </View>
              <Says {...each} isLarge />
            </View>
          ) : (
            <View
              key={each.name}
              role={"listitem" as ViewProps["role"]}
              style={[styles.one, { gap: grow(help.between), paddingVertical }]}
            >
              {each.shows?.({ width: grow(board), index })}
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
  example: {
    alignItems: "center",
    paddingTop: grow(puzzleWords.example.above),
    paddingBottom: grow(puzzleWords.example.under),
  },
  exampleOnWide: { alignItems: "flex-start" },
  under: { paddingVertical: grow(puzzleWords.example.row) },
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
