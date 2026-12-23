import { View } from "react-native";
import { Button } from "../design/button";
import { stylesFrom } from "../design/design";
import { useClock } from "../household/clock";
import { useRead, useView } from "../household/household-context";
import { toSort } from "../household/to-sort";
import { useEditor } from "../writing/editor-context";
import type { Paper } from "../writing/paper";
import { useSorting } from "./sorting-context";

/** Starts sorting the Inbox, while something waits in it and nobody writes or sorts there. */
export function SortAll({ paper }: { paper: Paper }) {
  const sorting = useSorting();
  const editor = useEditor();
  const clock = useClock();
  const styles = useStyles();
  const count = useView((view) => toSort(view, clock).length);
  const isWriting = useRead(editor.on, (on) => on !== null);
  const isSorting = useRead(sorting.lit, (lit) => lit !== null);
  if (count === 0 || isWriting || isSorting) return null;
  return (
    <View style={styles.place}>
      <Button
        title={count === 1 ? "Sort it" : `Sort all ${count}`}
        onPress={() => sorting.start(paper)}
      />
    </View>
  );
}

const useStyles = stylesFrom(({ spacing }) => ({
  place: {
    alignItems: "flex-start",
    paddingHorizontal: spacing.page,
    paddingBottom: spacing.edge,
  },
}));
