import { type Space, SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { useEffect, useRef, useState } from "react";
import { Animated, Pressable, StyleSheet, Text, View } from "react-native";
import { moveAt } from "../design/motion";
import { stuck, text } from "../design/styles";
import { colours, lines, paces, radii, sizes, spacing } from "../design/tokens";
import { useToday } from "../shell/today";
import { SecondLine } from "../tasks/list-row";
import { rowDetails } from "../tasks/row-details";
import type { TodayEvent } from "./today-event";

/** The event Today shows, `shown`, as it changes, held for a moment once the one on now ends, while
 *  its chip fades: then `ended` is on. */
export function useEventTicket(shown: TodayEvent | null): {
  shown: TodayEvent | null;
  ended: boolean;
} {
  const key = shown ? `${shown.event.id} ${shown.when}` : "";
  const [held, setHeld] = useState<{
    key: string;
    shown: TodayEvent | null;
    ended: TodayEvent | null;
  }>({ key, shown, ended: null });
  if (held.key !== key) {
    const was = held.shown;
    const ended = was?.when === "now" && was.event.id !== shown?.event.id ? was : null;
    setHeld({ key, shown, ended });
  }
  useEffect(() => {
    if (!held.ended) return;
    const timer = setTimeout(
      () => setHeld((held) => ({ ...held, ended: null })),
      paces.fade.duration,
    );
    return () => clearTimeout(timer);
  }, [held.ended]);
  return held.ended ? { shown: held.ended, ended: true } : { shown, ended: false };
}

/** The one event Today shows, as a ticket with notched sides: its title, its space and times, and
 *  whether it's on now or next. As it starts, its Next chip inks into Now, and once it has `ended`,
 *  the chip fades. Tapping it opens the event. */
export function TodayEventTicket({
  shown: { event, when },
  ended = false,
  space,
  onOpen,
}: {
  shown: TodayEvent;
  ended?: boolean;
  space: Pick<Space, "kind" | "name" | "colour"> | undefined;
  onOpen: () => void;
}) {
  const today = useToday();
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
          <NowOrNext key={event.id} now={when === "now"} ended={ended} />
        )}
        <View style={[styles.notch, styles.left]} />
        <View style={[styles.notch, styles.right]} />
      </View>
    </Pressable>
  );
}

/** The chip that says an event is on next or now: as it turns from next to now, the word turns,
 *  then ink fills the outline as the word turns to paper; once `ended`, it fades. */
function NowOrNext({ now, ended }: { now: boolean; ended: boolean }) {
  const [inked] = useState(() => new Animated.Value(now ? 2 : 0));
  const [shown] = useState(() => new Animated.Value(1));
  const wasNow = useRef(now);
  useEffect(() => {
    const started = now && !wasNow.current;
    wasNow.current = now;
    if (!now) inked.setValue(0);
    if (!started) return;
    const inking = Animated.sequence([
      moveAt(inked, 1, paces.fade, false),
      moveAt(inked, 2, paces.fade, false),
    ]);
    inking.start();
    return () => inking.stop();
  }, [now, inked]);
  useEffect(() => {
    if (!ended) return;
    const fading = moveAt(shown, 0, paces.fade, false);
    fading.start();
    return () => fading.stop();
  }, [ended, shown]);
  const words = (word: "Next" | "Now", from: number, to: number) => ({
    opacity: inked.interpolate({
      inputRange: [from, to],
      outputRange: [word === "Next" ? 1 : 0, word === "Next" ? 0 : 1],
      extrapolate: "clamp",
    }),
  });
  return (
    <Animated.View style={[styles.tag, styles.next, { opacity: shown }]}>
      <Animated.View
        style={[
          styles.ink,
          {
            opacity: inked.interpolate({
              inputRange: [1, 2],
              outputRange: [0, 1],
              extrapolate: "clamp",
            }),
          },
        ]}
      />
      <Animated.Text
        style={[
          text.tag,
          now ? words("Now", 0, 1) : null,
          {
            color: inked.interpolate({
              inputRange: [1, 2],
              outputRange: [colours.strong, colours.sticker],
              extrapolate: "clamp",
            }),
          },
        ]}
      >
        {now ? "Now" : "Next"}
      </Animated.Text>
      {now ? (
        <View style={styles.word}>
          <Animated.Text style={[text.tag, words("Next", 0, 1)]}>Next</Animated.Text>
        </View>
      ) : null}
    </Animated.View>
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
  next: { borderColor: colours.outline, borderWidth: lines.hairline },
  ink: {
    ...StyleSheet.absoluteFill,
    margin: -lines.hairline,
    borderRadius: radii.round,
    backgroundColor: colours.strong,
  },
  word: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    pointerEvents: "none",
  },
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
