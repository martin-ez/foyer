import { StyleSheet, Text, View } from "react-native";
import { initialStyle } from "../design/styles";
import { radii, sizes } from "../design/tokens";
import { initialOf, memberColour } from "./members";

/** A member's chip, where they're named: their initial on a round mark in their colour. Screen
 *  readers skip it, so their name must be said beside it. */
export function Chip({
  memberId,
  members,
}: {
  memberId: string;
  members: readonly { id: string; name: string }[];
}) {
  const name = members.find(({ id }) => id === memberId)?.name ?? "";
  return (
    <View aria-hidden style={[styles.chip, { backgroundColor: memberColour(memberId, members) }]}>
      <Text style={initialStyle("chip")}>{initialOf(name)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    width: sizes.person.chip.width,
    height: sizes.person.chip.width,
    borderRadius: radii.round,
    alignItems: "center",
    justifyContent: "center",
  },
});
