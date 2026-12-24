import { StyleSheet, View } from "react-native";
import { SpaceTab } from "../design/marks";
import { useView } from "../household/household-context";
import { hueOf } from "../household/item-facts";
import { BarAction, BottomBar } from "./bottom-bar";
import type { Chosen } from "./holding";
import { useHolding } from "./holding-context";

/** What can be done with the rows someone chose, along the bottom of the screen. What can't be done
 *  is pale. */
export function SelectionBar({ chosen }: { chosen: Chosen }) {
  const holding = useHolding();
  const { ids, paper } = chosen;
  const can = useView(() => holding.can);
  const hue = useView((view) => hueOf(view, view.item(paper.id)?.spaceId ?? ""));
  return (
    <BottomBar
      label="Chosen lines"
      hue={hue}
      says={`${ids.length} selected`}
      onDone={() => holding.stop()}
    >
      <View style={styles.actions}>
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
        <BarAction name="Move to" can={can.send} onPress={() => holding.sending.set(true)}>
          <SpaceTab hue="inbox" size="tall" />
        </BarAction>
        <BarAction name="Delete" icon="delete" onPress={() => holding.delete()} />
      </View>
    </BottomBar>
  );
}

const styles = StyleSheet.create({ actions: { flexDirection: "row" } });
