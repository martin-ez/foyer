import { type Space, SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { MenuItem, MenuItems, MenuPanel, TitleMenu } from "../design/menu";
import { sizes } from "../design/tokens";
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
    <TitleMenu
      label="This space: rename or archive"
      open={menu !== "closed"}
      onToggle={() => setMenu(menu === "closed" ? "open" : "closed")}
    >
      {menu === "open" ? (
        <MenuItems>
          <MenuItem title="Rename" onPress={() => setMenu("renaming")} />
          <MenuItem
            title="Archive"
            onPress={() => {
              setMenu("closed");
              sync.archiveSpace(space.id);
            }}
          />
        </MenuItems>
      ) : (
        <MenuPanel>
          <RenameSpace
            name={space.name}
            problemWith={(name) => sync.nameProblem(name, space.id)}
            onRename={(name) => sync.renameSpace(space.id, name)}
            onDone={() => setMenu("closed")}
          />
        </MenuPanel>
      )}
    </TitleMenu>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: "row" },
  over: { marginLeft: -sizes.person.titleChip.overlap },
});
