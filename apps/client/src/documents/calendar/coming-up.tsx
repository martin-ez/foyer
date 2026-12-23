import { comingUp } from "@foyer/shared/documents";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { stylesFrom } from "../design/design";
import { MoreInside, UnfoldMark } from "../design/marks";
import { keepsCaret } from "../design/views";
import { Words } from "../design/words";
import { ItemRow } from "../frame/item-row";
import { useClock } from "../household/clock";
import { useHousehold, useView } from "../household/household-context";
import { itemFacts } from "../household/item-facts";
import { SortedRow } from "../moving/lit-row";
import { useEditor } from "../writing/editor-context";
import type { Paper } from "../writing/paper";

/** What was made on the calendar for the space a page is about, above its lines: what's next, and
 *  the rest once it's unfolded. In the Inbox, all of it waits `asRows` like any other, to be
 *  sorted. */
export function ComingUp({ paper, asRows = false }: { paper: Paper; asRows?: boolean }) {
  const clock = useClock();
  const editor = useEditor();
  const household = useHousehold();
  const styles = useStyles();
  const [unfolded, setUnfolded] = useState(false);
  const coming = useView((view) =>
    comingUp(view, clock, paper.id).map(({ item }) =>
      itemFacts(view, item, { clock, since: paper.since }),
    ),
  );
  if (coming.length === 0) return null;
  const rows = (asRows || unfolded ? coming : coming.slice(0, 1)).map((item) => (
    <SortedRow key={item.id} paper={paper} id={item.id}>
      <ItemRow
        id={item.id}
        name={item.name}
        hue={item.hue}
        mark={item.mark}
        details={item.details}
        aside={item.inside === "nothing" ? null : <MoreInside />}
        {...(item.tickedBy === null ? {} : { tickedBy: household.penOf(item.tickedBy) })}
        {...(item.task ? { onTick: () => editor.tick(item.id, item.occurrence, true) } : {})}
      />
    </SortedRow>
  ));
  if (asRows) return <View>{rows}</View>;
  return (
    <View style={styles.coming}>
      <View style={styles.header}>
        <Words kind="fieldName" role="heading" aria-level={2} style={styles.title}>
          Coming up
        </Words>
        {coming.length > 1 ? (
          <Pressable
            role="button"
            aria-expanded={unfolded}
            aria-label={`${unfolded ? "Hide" : "Show"} everything coming up`}
            {...keepsCaret}
            onPress={() => setUnfolded(!unfolded)}
            style={styles.fold}
          >
            <UnfoldMark unfolded={unfolded} />
          </Pressable>
        ) : null}
      </View>
      {rows}
    </View>
  );
}

const useStyles = stylesFrom(({ grow, sizes, spacing }) => ({
  coming: { paddingBottom: spacing.beside },
  header: {
    height: grow(28),
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.page,
  },
  title: { flex: 1 },
  fold: {
    width: sizes.touch,
    height: sizes.touch,
    marginRight: grow(-13),
    alignItems: "center",
    justifyContent: "center",
  },
}));
