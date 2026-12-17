import { useEffect, useMemo, useRef, useState } from "react";
import { Animated, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { moveAt, useReduceMotion } from "../design/motion";
import { clipped, useLayout } from "../design/styles";
import { cardShadow, cards, cardTextStyle, type Pace, paces } from "../design/tokens";
import { useHousehold } from "../shell/household";
import { useToday } from "../shell/today";
import { type CardContents, cardContents, cardLabel, type Place } from "./card-contents";
import { CardFace, paperOf } from "./card-faces";

/** Where a card is: in front, in the middle of the row; beside it, smaller and faded; lifted a
 *  little under a finger tapping it; in the tray, small, while a task is dragged; or risen there
 *  to meet the task over it. */
export type CardState = "front" | "beside" | "lifted" | "tray" | "risen";

const useNativeDriver = Platform.OS !== "web";

/** The card of `place`, showing what's there now, `width` points wide: by default as wide as a
 *  card in the row on this device, or in the tray. Tapping it calls `onOpen`, lifting it as it's
 *  pressed; without it, it's only a picture of the place. Moving between states is animated. */
export function Card({
  place,
  state = "front",
  width,
  onOpen,
}: {
  place: Place;
  state?: CardState;
  width?: number;
  onOpen?: () => void;
}) {
  const { member, state: household } = useHousehold();
  const { device } = useLayout();
  const { members, spaces, items, completions, budget, budgetItems } = household;
  const today = useToday();
  const spaceId = place.kind === "space" ? place.spaceId : "";
  const contents = useMemo(
    () =>
      cardContents(
        place.kind === "space" ? { kind: "space", spaceId } : { kind: place.kind },
        { memberId: member.id, members, spaces, items, completions, budget, budgetItems },
        today,
      ),
    [
      place.kind,
      spaceId,
      member.id,
      members,
      spaces,
      items,
      completions,
      budget,
      budgetItems,
      today,
    ],
  );
  if (!contents) return null;
  const inTray = state === "tray" || state === "risen";
  return (
    <CardView
      contents={contents}
      members={members}
      state={state}
      width={width ?? (inTray ? cards.tray : cards.front[device])}
      onOpen={onOpen}
    />
  );
}

/** A card showing `contents`, `width` points wide, in `state`. */
export function CardView({
  contents,
  members,
  state,
  width,
  onOpen,
}: {
  contents: CardContents;
  members: readonly { id: string; name: string }[];
  state: CardState;
  width: number;
  onOpen?: () => void;
}) {
  const [pressed, setPressed] = useState(false);
  const shownState = pressed && state === "front" ? "lifted" : state;
  const look = lookOf(shownState, useReduceMotion());
  const [motion] = useState(() => ({
    scale: new Animated.Value(look.scale),
    opacity: new Animated.Value(look.opacity),
    raise: new Animated.Value(look.raise),
  }));
  const was = useRef(shownState);
  const pace = useRef<Pace>(paces.settle);
  if (was.current !== shownState) {
    pace.current = lifts(shownState) || lifts(was.current) ? paces.touch : paces.settle;
    was.current = shownState;
  }
  useEffect(() => {
    const moving = Animated.parallel([
      moveAt(motion.scale, look.scale, pace.current, useNativeDriver),
      moveAt(motion.opacity, look.opacity, pace.current, useNativeDriver),
      moveAt(motion.raise, look.raise, pace.current, useNativeDriver),
    ]);
    moving.start();
    return () => moving.stop();
  }, [motion, look.scale, look.opacity, look.raise]);

  const height = width * cards.tallness;
  const inTray = state === "tray" || state === "risen";
  const label = cardLabel(contents);
  const paper = [
    styles.paper,
    cornersOf(contents),
    { backgroundColor: paperOf(contents), boxShadow: cardShadow(sheetsOf(contents)) },
  ];
  const face = (
    <View style={[styles.clip, cornersOf(contents)]}>
      <CardFace contents={contents} members={members} scale={width / cards.width} />
    </View>
  );
  return (
    <View style={[{ width }, state === "risen" ? styles.above : null]}>
      <Animated.View
        style={{
          width,
          height,
          opacity: motion.opacity,
          transform: [{ translateY: Animated.multiply(motion.raise, -1) }, { scale: motion.scale }],
        }}
      >
        {onOpen ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={label}
            onPress={onOpen}
            onPressIn={() => setPressed(true)}
            onPressOut={() => setPressed(false)}
            style={paper}
          >
            {face}
          </Pressable>
        ) : (
          <View role="img" aria-label={label} style={paper}>
            {face}
          </View>
        )}
      </Animated.View>
      {inTray ? (
        <Text
          aria-hidden
          numberOfLines={1}
          style={[
            cardTextStyle(state === "risen" ? cards.text.risenName : cards.text.name, 1),
            styles.name,
          ]}
        >
          {nameOf(contents)}
        </Text>
      ) : null}
    </View>
  );
}

function lookOf(
  state: CardState,
  reduceMotion: boolean,
): { scale: number; opacity: number; raise: number } {
  switch (state) {
    case "beside":
      return { scale: cards.beside.scale, opacity: cards.beside.opacity, raise: 0 };
    case "lifted":
      return { scale: reduceMotion ? 1 : cards.lifted.scale, opacity: 1, raise: 0 };
    case "risen":
      return reduceMotion
        ? { scale: 1, opacity: 1, raise: 0 }
        : { scale: cards.risen.scale, opacity: 1, raise: cards.risen.raise };
    default:
      return { scale: 1, opacity: 1, raise: 0 };
  }
}

function lifts(state: CardState): boolean {
  return state === "lifted" || state === "risen";
}

function sheetsOf(contents: CardContents): number {
  return cards.sheets[contents.kind];
}

function cornersOf(contents: CardContents) {
  const { paper, foot, edge } = cards.corners;
  switch (contents.kind) {
    case "space":
    case "budget":
      return {
        borderTopLeftRadius: paper,
        borderBottomLeftRadius: paper,
        borderTopRightRadius: edge,
        borderBottomRightRadius: edge,
      };
    case "inbox":
      return {
        borderTopLeftRadius: paper,
        borderTopRightRadius: paper,
        borderBottomLeftRadius: foot,
        borderBottomRightRadius: foot,
      };
    default:
      return { borderRadius: paper };
  }
}

function nameOf(contents: CardContents): string {
  switch (contents.kind) {
    case "calendar":
      return "Calendar";
    case "inbox":
      return "Inbox";
    case "space":
    case "budget":
      return contents.space.name;
  }
}

const styles = StyleSheet.create({
  above: { zIndex: 1 },
  paper: { flex: 1 },
  clip: { flex: 1, ...clipped },
  name: { marginTop: cards.nameGap, textAlign: "center" },
});
