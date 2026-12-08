import type { PageGuides } from "@foyer/shared";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { MenuPanel, PictureMenu } from "../design/menu";
import { choice, chosen, joinedChoices, text, textState } from "../design/styles";
import { useHousehold } from "../shell/household";

const choices: { guides: PageGuides; name: string }[] = [
  { guides: "blank", name: "Blank" },
  { guides: "dots", name: "Dotted" },
  { guides: "grid", name: "Grid" },
  { guides: "lines", name: "Lined" },
];

/** The guides of an item's page, as a picture among its tools in its bar: a page with them
 *  printed, which opens `GuidesPicker` under it while `open`, and closes once they're chosen. */
export function GuidesMenu({
  pageId,
  open,
  onToggle,
}: {
  pageId: string;
  open: boolean;
  onToggle: () => void;
}) {
  const { sync } = useHousehold();
  const shown = sync.guidesOf(pageId);
  const name = choices.find(({ guides }) => guides === shown)?.name ?? "";
  return (
    <PictureMenu label={`Guides: ${name}`} picture={shown} open={open} onToggle={onToggle}>
      <MenuPanel heading="Guides">
        <GuidesPicker pageId={pageId} onChosen={onToggle} />
      </MenuPanel>
    </PictureMenu>
  );
}

/** The choice of the guides printed on an item's page, under its ink: blank, dotted, grid or
 *  lined, telling `onChosen` once they're chosen. Changing them moves nothing on the page. */
export function GuidesPicker({ pageId, onChosen }: { pageId: string; onChosen?: () => void }) {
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
              onChosen?.();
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
