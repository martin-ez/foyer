import { type Space, SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { stuck, text, textState } from "../design/styles";
import { colours, lines, radii, sizes, spacing } from "../design/tokens";
import { localToday } from "../page/calendar-date";
import { SecondLine } from "../tasks/list-row";
import { rowDetails } from "../tasks/row-details";
import type { TodayEvent } from "./today-event";

/** The one event Today shows, as a ticket with notched sides: its title, its space and times, and
 *  whether it's on now or next. Tapping it opens the event. */
export function TodayEventTicket({
  shown: { event, when },
  space,
  onOpen,
}: {
  shown: TodayEvent;
  space: Pick<Space, "kind" | "name" | "colour"> | undefined;
  onOpen: () => void;
}) {
  const today = localToday();
  const details = rowDetails(event, { today, day: today });
  const label = [
    `Event: ${event.title}`,
    ...(when === "all day" ? [] : [when]),
    ...(space ? [space.kind === SpaceKind.INBOX ? "Inbox" : space.name] : []),
    ...details.map(({ text: said }) => said),
  ].join(", ");
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onOpen}>
      <View style={styles.ticket}>
        <View style={styles.lines}>
          <Text style={text.entry} numberOfLines={1}>
            {event.title}
          </Text>
          <SecondLine space={space} details={details} />
        </View>
        {when === "all day" ? null : (
          <View style={[styles.tag, when === "now" ? styles.now : styles.next]}>
            <Text style={[text.tag, when === "now" ? textState.reversed : null]}>
              {when === "now" ? "Now" : "Next"}
            </Text>
          </View>
        )}
        <View style={[styles.notch, styles.left]} />
        <View style={[styles.notch, styles.right]} />
      </View>
    </Pressable>
  );
}

const notch = sizes.mark.small;

const styles = StyleSheet.create({
  ticket: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.medium,
    paddingHorizontal: spacing.extraLarge,
    paddingVertical: spacing.medium,
    backgroundColor: colours.sticker,
    borderRadius: radii.sticker,
    ...stuck,
  },
  lines: { flex: 1 },
  tag: {
    borderRadius: radii.round,
    paddingHorizontal: spacing.small,
    paddingVertical: spacing.extraSmall / 2,
  },
  now: { backgroundColor: colours.strong },
  next: { borderColor: colours.outline, borderWidth: lines.hairline },
  notch: {
    position: "absolute",
    top: "50%",
    width: notch,
    height: notch,
    marginTop: -notch / 2,
    borderRadius: radii.round,
    backgroundColor: colours.surface,
  },
  left: { left: -notch / 2 },
  right: { right: -notch / 2 },
});
