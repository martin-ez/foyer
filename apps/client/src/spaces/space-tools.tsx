import { type Space, SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Picture } from "../design/pictures";
import { choice, sheet, text } from "../design/styles";
import { colours, radii, sizes, spacing } from "../design/tokens";
import { Chip } from "../people/chip";
import type { HouseholdSync } from "../sync/household-sync";
import { RenameSpace } from "./rename-space";
import { describeChips, whoSees } from "./who-sees";

/** The chips of whoever sees a space, beside its title, laid over each other and named together
 *  for screen readers. The Inbox has none. */
export function SpaceChips({
  space,
  members,
}: {
  space: Space;
  members: readonly { id: string; name: string }[];
}) {
  if (space.kind === SpaceKind.INBOX) return null;
  const seers = whoSees(space, members);
  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={describeChips(seers.map(({ name }) => name))}
      style={styles.chips}
    >
      {seers.map((member, index) => (
        <View key={member.id} style={index > 0 ? styles.over : null}>
          <Chip memberId={member.id} members={members} inTitle />
        </View>
      ))}
    </View>
  );
}

/** A space's menu, at the end of its title row, to rename or archive it. The Inbox has none. */
export function SpaceMenu({
  space,
  sync,
}: {
  space: Space;
  sync: Pick<HouseholdSync, "nameProblem" | "renameSpace" | "archiveSpace">;
}) {
  const [menu, setMenu] = useState<"closed" | "open" | "renaming">("closed");
  if (space.kind === SpaceKind.INBOX) return null;

  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="This space: rename or archive"
        aria-expanded={menu !== "closed"}
        onPress={() => setMenu(menu === "closed" ? "open" : "closed")}
        style={styles.more}
      >
        <Picture picture="more" size={sizes.icon.large} colour={colours.strong} />
      </Pressable>
      {menu === "open" ? (
        <View accessibilityRole="menu" style={[styles.menu, styles.items]}>
          <MenuItem title="Rename" onPress={() => setMenu("renaming")} />
          <MenuItem
            title="Archive"
            onPress={() => {
              setMenu("closed");
              sync.archiveSpace(space.id);
            }}
          />
        </View>
      ) : menu === "renaming" ? (
        <View style={[styles.menu, styles.renaming]}>
          <RenameSpace
            name={space.name}
            problemWith={(name) => sync.nameProblem(name, space.id)}
            onRename={(name) => sync.renameSpace(space.id, name)}
            onDone={() => setMenu("closed")}
          />
        </View>
      ) : null}
    </View>
  );
}

function MenuItem({ title, onPress }: { title: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="menuitem"
      onPress={onPress}
      style={({ pressed }) => [styles.item, pressed ? styles.pressed : null]}
    >
      <Text style={text.message}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: "row" },
  over: { marginLeft: -sizes.person.titleChip.overlap },
  more: {
    width: sizes.touchTarget,
    height: sizes.touchTarget,
    marginRight: -(sizes.touchTarget - sizes.icon.large) / 2,
    alignItems: "center",
    justifyContent: "center",
  },
  menu: { ...sheet, position: "absolute", top: "100%", right: 0 },
  items: { minWidth: sizes.panel / 2, paddingVertical: spacing.extraSmall },
  renaming: { width: sizes.panel, padding: spacing.small },
  item: { ...choice, borderRadius: radii.sticker },
  pressed: { backgroundColor: colours.shade },
});
