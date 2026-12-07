import type { PageGuides } from "@foyer/shared";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { choice, chosen, joinedChoices, text, textState } from "../design/styles";
import { useHousehold } from "../shell/household";

const choices: { guides: PageGuides; name: string }[] = [
  { guides: "blank", name: "Blank" },
  { guides: "dots", name: "Dotted" },
  { guides: "grid", name: "Grid" },
  { guides: "lines", name: "Lined" },
];

/** The choice of the guides printed on an item's page, under its ink: blank, dotted, grid or
 *  lined. Changing them moves nothing on the page. */
export function GuidesPicker({ pageId }: { pageId: string }) {
  const { sync } = useHousehold();
  const shown = sync.guidesOf(pageId);
  return (
    <View style={styles.choices} accessibilityRole="radiogroup" accessibilityLabel="Guides">
      {choices.map(({ guides, name }) => {
        const picked = guides === shown;
        return (
          <Pressable
            key={guides}
            accessibilityRole="radio"
            aria-checked={picked}
            onPress={() => {
              if (!picked) sync.setPageGuides(pageId, guides);
            }}
            style={[styles.choice, picked ? styles.picked : null]}
          >
            <Text style={picked ? styles.pickedName : styles.name}>{name}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  choices: joinedChoices,
  choice,
  picked: chosen,
  name: text.message,
  pickedName: { ...text.message, ...textState.chosen },
});
