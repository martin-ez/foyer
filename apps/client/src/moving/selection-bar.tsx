import { View } from "react-native";
import type { Hue } from "../design/colours";
import { stylesFrom } from "../design/design";
import { SpaceTab } from "../design/marks";
import { useStore } from "../frame/store";
import { useClock } from "../household/clock";
import { useView } from "../household/household-context";
import { hueOf } from "../household/item-facts";
import { MonthPicker } from "../writing/panels/month-picker";
import { BarAction, BottomBar } from "./bottom-bar";
import type { Chosen } from "./holding";
import { useHolding } from "./holding-context";

/** What can be done with the rows someone chose, along the bottom of the screen. What can't be done
 *  is pale. A list of what's on a day has an order of its own, so there they go to another day in
 *  place of up, down or inside something. */
export function SelectionBar({ chosen }: { chosen: Chosen }) {
  const holding = useHolding();
  const styles = useStyles();
  const { ids, paper } = chosen;
  const can = useView(() => holding.can);
  const hue = useView((view) => hueOf(view, view.item(paper.id)?.spaceId ?? ""));
  const isDating = useStore(holding.dating);
  const isOfDay = paper.day !== null;
  const send = () => {
    holding.dating.set(false);
    holding.sending.set(true);
  };
  return (
    <BottomBar
      label="Chosen lines"
      hue={hue}
      says={`${ids.length} selected`}
      onDone={() => holding.stop()}
    >
      {isDating ? <OtherDays hue={hue} /> : null}
      <View style={styles.actions}>
        {isOfDay ? null : <InOrder can={can} />}
        <BarAction name="Move to" can={can.send} onPress={send}>
          <SpaceTab hue="inbox" size="tall" />
        </BarAction>
        {isOfDay ? (
          <BarAction
            name="Another day"
            icon="calendar"
            isOpen={isDating}
            onPress={() => holding.dating.set(!isDating)}
          />
        ) : null}
        <BarAction name="Delete" icon="delete" onPress={() => holding.delete()} />
      </View>
    </BottomBar>
  );
}

function InOrder({ can }: { can: { up: boolean; down: boolean; inside: boolean; out: boolean } }) {
  const holding = useHolding();
  return (
    <>
      <BarAction name="Up" icon="up" can={can.up} onPress={() => holding.step("up")} />
      <BarAction name="Down" icon="down" can={can.down} onPress={() => holding.step("down")} />
      {can.out ? (
        <BarAction name="Out" icon="takeOut" onPress={() => holding.takeOut()} />
      ) : (
        <BarAction
          name="Inside"
          icon="putInside"
          can={can.inside}
          onPress={() => holding.putInside()}
        />
      )}
    </>
  );
}

function OtherDays({ hue }: { hue: Hue }) {
  const holding = useHolding();
  const { today } = useClock();
  const styles = useStyles();
  const days = useView(() => holding.days);
  const isToday = days?.first === today;
  return (
    <View style={styles.month}>
      <MonthPicker
        first={days?.first ?? null}
        last={days?.last ?? null}
        today={today}
        hue={hue}
        beside={[{ title: "Today", isSo: isToday, onPress: () => holding.putOn(today) }]}
        onPick={(day) => holding.putOn(day)}
      />
    </View>
  );
}

const useStyles = stylesFrom(({ grow, spacing }) => ({
  actions: { flexDirection: "row" },
  month: { paddingHorizontal: grow(4), paddingBottom: spacing.close },
}));
