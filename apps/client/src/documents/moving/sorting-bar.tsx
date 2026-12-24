import { dayOf, lastDayOf, shownIn } from "@foyer/shared/documents";
import { useEffect, useEffectEvent } from "react";
import { View } from "react-native";
import { stylesFrom, useDesign } from "../design/design";
import { useStore } from "../frame/store";
import { wholePage } from "../frame/whole-page";
import { useClock } from "../household/clock";
import { shortWhenWords } from "../household/date-words";
import { useView } from "../household/household-context";
import { toSort } from "../household/to-sort";
import { MonthPicker } from "../writing/panels/month-picker";
import { BarAction, BottomBar } from "./bottom-bar";
import type { Lit } from "./sorting";
import { useSorting } from "./sorting-context";
import { placeOfSpace, SpaceTile, SpaceTiles } from "./spaces-row";

const hue = "inbox";

/** What can be done with the line someone is sorting: send it to one of their spaces, put it on a
 *  day, leave it, or delete it. */
export function SortingBar({ lit: { id } }: { lit: Lit }) {
  const sorting = useSorting();
  const clock = useClock();
  const { colours } = useDesign();
  const styles = useStyles();
  const isDating = useStore(sorting.dating);
  const left = useView((view) => toSort(view, clock).length);
  const spaces = useView((view) => view.spaces.map((space) => placeOfSpace(view, space.id)));
  const line = useView((view) => {
    const item = view.item(id);
    return { isItem: item !== undefined, when: item ? view.currentOf(item, clock)?.when : null };
  });
  useNumberKeys((number) => {
    const space = spaces[number - 1];
    if (space && !isDating) sorting.send(space.id);
  });
  const shown = line.when && shownIn(line.when, clock.timeZone);
  const first = shown ? dayOf(shown.starts) : null;
  return (
    <BottomBar label="Sort this line" hue={hue} says={`${left} left`} onDone={() => sorting.stop()}>
      {isDating ? (
        <View style={styles.month}>
          <MonthPicker
            first={first}
            last={shown ? lastDayOf(shown) : null}
            today={clock.today}
            hue={hue}
            beside={[
              {
                title: "Today",
                isSo: first === clock.today,
                onPress: () => sorting.putOn(clock.today),
              },
              { title: "No date", isSo: first === null, onPress: () => sorting.putOn(null) },
            ]}
            onPick={(day) => sorting.putOn(day)}
          />
        </View>
      ) : (
        <SpaceTiles>
          {spaces.map(({ id: spaceId, name, hue: its }) => (
            <SpaceTile
              key={spaceId}
              name={name}
              hue={its}
              says={`Move to ${name}`}
              onPress={() => sorting.send(spaceId)}
            />
          ))}
        </SpaceTiles>
      )}
      <View style={[styles.actions, { borderColor: colours.hues[hue].panelEdge }]}>
        {line.isItem ? (
          <BarAction
            name={line.when ? shortWhenWords(line.when, clock) : "Date"}
            icon="calendar"
            isOpen={isDating}
            onPress={() => sorting.dating.set(!isDating)}
          />
        ) : null}
        <BarAction name="Skip" icon="open" onPress={() => sorting.skip()} />
        <BarAction name="Delete" icon="delete" onPress={() => sorting.delete()} />
      </View>
    </BottomBar>
  );
}

function useNumberKeys(pressed: (number: number) => void) {
  const press = useEffectEvent(pressed);
  useEffect(() => {
    const down = ({ key, metaKey, ctrlKey, altKey, repeat, defaultPrevented }: KeyboardEvent) => {
      if (metaKey || ctrlKey || altKey || repeat || defaultPrevented) return;
      if (/^[1-9]$/.test(key)) press(Number(key));
    };
    const page = wholePage();
    page?.addEventListener("keydown", down);
    return () => page?.removeEventListener("keydown", down);
  }, []);
}

const useStyles = stylesFrom(({ grow, lines, spacing }) => ({
  month: { paddingHorizontal: grow(4), paddingBottom: spacing.close },
  actions: {
    flexDirection: "row",
    marginTop: grow(4),
    paddingTop: grow(4),
    borderTopWidth: lines.hair,
  },
}));
