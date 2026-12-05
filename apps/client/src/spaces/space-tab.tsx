import { type Space, SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import type { ReactNode } from "react";
import { type StyleProp, StyleSheet, Text, type TextStyle, View } from "react-native";
import { text } from "../design/styles";
import { radii, sizes } from "../design/tokens";
import { spaceTabColour } from "./space-colours";

/** A space's tab: a small mark in its colour. Screen readers skip it, so the space must be named
 *  beside it. */
export function SpaceTab({ colour }: { colour: string }) {
  return <View aria-hidden style={[styles.tab, { backgroundColor: spaceTabColour(colour) }]} />;
}

/** A space's name beside its tab, where items from several spaces meet, followed by `children`,
 *  such as an item's date, in the same line. The Inbox is named "Inbox". */
export function SpaceName({
  space,
  style = text.detail,
  children,
}: {
  space: Pick<Space, "kind" | "name" | "colour">;
  style?: StyleProp<TextStyle>;
  children?: ReactNode;
}) {
  return (
    <View style={styles.line}>
      <SpaceTab colour={space.colour} />
      <Text style={[style, styles.name]}>
        {space.kind === SpaceKind.INBOX ? "Inbox" : space.name}
        {children}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tab: {
    width: sizes.spaceTab.width,
    height: sizes.spaceTab.height,
    borderTopLeftRadius: radii.tabSpine,
    borderBottomLeftRadius: radii.tabSpine,
    borderTopRightRadius: radii.tabEdge,
    borderBottomRightRadius: radii.tabEdge,
  },
  line: { flexDirection: "row", alignItems: "center", gap: sizes.spaceTab.gap },
  name: { flexShrink: 1 },
});
