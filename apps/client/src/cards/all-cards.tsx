import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  PanResponder,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { PictureButton, Tab } from "../design/buttons";
import { unseen, useLayout } from "../design/styles";
import { cards, colours, type Device, sizes, spacing } from "../design/tokens";
import { useHousehold } from "../shell/household";
import { Card } from "./card";
import type { Place } from "./card-contents";
import { cardPlaces, placeName, samePlace } from "./card-order";

const swipeAfterPoints = 8;
const flickPointsPerMillisecond = 0.2;
const shareOfASwipePastTheEnds = 0.3;
const spring = { speed: 16, bounciness: 4 };

/** Every card in the row's order, opened from `from`'s: swiped along with their names under
 *  them on a phone, and overlapping in one row with `from`'s lifted on a wide screen. Opening a
 *  card calls `onOpen` with its place, and Close calls `onClose`. */
export function AllCards({
  from,
  onOpen,
  onClose,
}: {
  from: Place;
  onOpen: (place: Place) => void;
  onClose: () => void;
}) {
  const { member, state } = useHousehold();
  const layout = useLayout();
  const insets = useSafeAreaInsets();
  const places = useMemo(() => cardPlaces(member.id, state.spaces), [member.id, state.spaces]);
  const names = places.map((place) => placeName(place, state.spaces));
  return (
    <View
      style={[
        styles.view,
        {
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        },
      ]}
    >
      <View style={[styles.header, { paddingHorizontal: layout.margin }]}>
        <Text accessibilityRole="header" style={styles.heading}>
          All the cards
        </Text>
        <View style={styles.close}>
          <PictureButton label="Close" picture="cross" onPress={onClose} />
        </View>
      </View>
      {layout.wide ? (
        <Row
          places={places}
          from={from}
          device={layout.device}
          margin={layout.margin}
          onOpen={onOpen}
        />
      ) : (
        <Carousel
          places={places}
          names={names}
          from={from}
          margin={layout.margin}
          onOpen={onOpen}
        />
      )}
    </View>
  );
}

function Carousel({
  places,
  names,
  from,
  margin,
  onOpen,
}: {
  places: Place[];
  names: string[];
  from: Place;
  margin: number;
  onOpen: (place: Place) => void;
}) {
  const width = cards.front.phone;
  const step = (width * (1 + cards.beside.scale)) / 2 + cards.beside.gap;
  const last = places.length - 1;
  const [inFront, setInFront] = useState(from);
  const found = places.findIndex((place) => samePlace(place, inFront));
  const shownAt = useRef(Math.max(0, found));
  const front = found >= 0 ? found : Math.min(shownAt.current, last);
  shownAt.current = front;
  const [position] = useState(() => new Animated.Value(front));
  const heading = useRef(front);
  const held = useRef(front);
  const ignoreTheClickAfterASwipe = useRef(false);
  const [across, setAcross] = useState(0);

  useEffect(
    function keepTheCardInFrontWhenCardsComeAndGo() {
      if (heading.current === front) return;
      heading.current = front;
      position.stopAnimation();
      position.setValue(front);
    },
    [position, front],
  );

  const bring = useCallback(
    (index: number) => {
      const place = places[index];
      if (!place) return;
      heading.current = index;
      setInFront(place);
      Animated.spring(position, { toValue: index, useNativeDriver: false, ...spring }).start();
    },
    [places, position],
  );

  const responder = useMemo(() => {
    const swiped = (dx: number) => held.current - dx / step;
    const settle = (dx: number, vx: number) => {
      setTimeout(() => {
        ignoreTheClickAfterASwipe.current = false;
      });
      const at = swiped(dx);
      const to =
        vx < -flickPointsPerMillisecond
          ? Math.ceil(at)
          : vx > flickPointsPerMillisecond
            ? Math.floor(at)
            : Math.round(at);
      bring(Math.min(Math.max(to, 0), last));
    };
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, { dx, dy }) =>
        Math.abs(dx) > swipeAfterPoints && Math.abs(dx) > Math.abs(dy),
      onPanResponderGrant: () => {
        ignoreTheClickAfterASwipe.current = true;
        position.stopAnimation((value) => {
          held.current = value;
        });
      },
      onPanResponderMove: (_, { dx }) => position.setValue(slowedPastTheEnds(swiped(dx), last)),
      onPanResponderRelease: (_, { dx, vx }) => settle(dx, vx),
      onPanResponderTerminate: (_, { dx, vx }) => settle(dx, vx),
    });
  }, [bring, last, position, step]);

  return (
    <View style={styles.middle}>
      <View
        style={[styles.carousel, { height: width * cards.tallness }]}
        onLayout={(event) => setAcross(event.nativeEvent.layout.width)}
        {...responder.panHandlers}
      >
        {places.map((place, index) => {
          const near = [index - 1, index, index + 1];
          const beside = (value: number) =>
            position.interpolate({
              inputRange: near,
              outputRange: [value, 1, value],
              extrapolate: "clamp",
            });
          return (
            <Animated.View
              key={keyOf(place)}
              style={[
                styles.inRow,
                {
                  left: (across - width) / 2,
                  zIndex: places.length - Math.abs(index - front),
                  opacity: beside(cards.beside.opacity),
                  transform: [
                    { translateX: Animated.multiply(Animated.subtract(index, position), step) },
                    { scale: beside(cards.beside.scale) },
                  ],
                },
              ]}
            >
              <Card
                place={place}
                width={width}
                onOpen={() => {
                  if (ignoreTheClickAfterASwipe.current) return;
                  if (index === front) onOpen(place);
                  else bring(index);
                }}
              />
            </Animated.View>
          );
        })}
      </View>
      <Names
        names={names}
        keys={places.map(keyOf)}
        chosen={front}
        margin={margin}
        onChoose={bring}
      />
    </View>
  );
}

function slowedPastTheEnds(at: number, last: number): number {
  if (at < 0) return at * shareOfASwipePastTheEnds;
  if (at > last) return last + (at - last) * shareOfASwipePastTheEnds;
  return at;
}

function Names({
  names,
  keys,
  chosen,
  margin,
  onChoose,
}: {
  names: string[];
  keys: string[];
  chosen: number;
  margin: number;
  onChoose: (index: number) => void;
}) {
  const scroller = useRef<ScrollViewInstance>(null);
  const spots = useRef<{ x: number; width: number }[]>([]);
  const across = useRef(0);
  const showChosen = useCallback(
    (animated: boolean) => {
      const spot = spots.current[chosen];
      if (!spot || across.current === 0) return;
      const x = Math.max(0, spot.x + spot.width / 2 - across.current / 2);
      scroller.current?.scrollTo({ x, animated });
    },
    [chosen],
  );
  useEffect(() => showChosen(true), [showChosen]);
  return (
    <ScrollView
      ref={scroller}
      horizontal
      showsHorizontalScrollIndicator={false}
      accessibilityRole="tablist"
      aria-label="The cards"
      style={styles.names}
      contentContainerStyle={[styles.nameRow, { paddingHorizontal: margin }]}
      onLayout={(event) => {
        across.current = event.nativeEvent.layout.width;
        showChosen(false);
      }}
    >
      {names.map((name, index) => (
        <View
          key={keys[index]}
          onLayout={(event) => {
            spots.current[index] = event.nativeEvent.layout;
            if (index === chosen) showChosen(false);
          }}
        >
          <Tab title={name} selected={index === chosen} onPress={() => onChoose(index)} />
        </View>
      ))}
    </ScrollView>
  );
}

function Row({
  places,
  from,
  device,
  margin,
  onOpen,
}: {
  places: Place[];
  from: Place;
  device: Device;
  margin: number;
  onOpen: (place: Place) => void;
}) {
  const width = cards.front[device];
  const { overlap, lift, tilts } = cards.row;
  const [surface] = cards.shadow;
  const shadowRoom = (surface?.y ?? 0) + (surface?.blur ?? 0);
  const lifted = places.findIndex((place) => samePlace(place, from));
  const scroller = useRef<ScrollViewInstance>(null);
  const shown = useRef(false);
  const content = margin * 2 + width + Math.max(places.length - 1, 0) * (width - overlap);

  const showLifted = (across: number) => {
    if (shown.current || across === 0 || lifted < 0) return;
    shown.current = true;
    if (content <= across) return;
    const middle = margin + lifted * (width - overlap) + width / 2;
    const x = Math.min(Math.max(middle - across / 2, 0), content - across);
    scroller.current?.scrollTo({ x, animated: false });
  };

  return (
    <View style={styles.middle}>
      <ScrollView
        ref={scroller}
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.rowScroll}
        contentContainerStyle={[
          styles.row,
          { paddingHorizontal: margin, paddingTop: lift + shadowRoom, paddingBottom: shadowRoom },
        ]}
        onLayout={(event) => showLifted(event.nativeEvent.layout.width)}
      >
        {places.map((place, index) => {
          const up = index === lifted;
          const tilt = up ? 0 : (tilts[index % tilts.length] ?? 0);
          return (
            <View
              key={keyOf(place)}
              style={{
                marginLeft: index === 0 ? 0 : -overlap,
                zIndex: up ? places.length : index,
                transform: [{ translateY: up ? -lift : 0 }, { rotate: `${tilt}deg` }],
              }}
            >
              <Card place={place} width={width} onOpen={() => onOpen(place)} />
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

function keyOf(place: Place): string {
  return place.kind === "space" ? place.spaceId : place.kind;
}

const styles = StyleSheet.create({
  view: {
    ...StyleSheet.absoluteFill,
    zIndex: 1,
    overflow: "hidden",
    backgroundColor: colours.surface,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    minHeight: sizes.touchTarget + spacing.extraSmall,
    paddingVertical: spacing.small,
  },
  heading: { ...unseen, position: "absolute" },
  close: { marginRight: -(sizes.touchTarget - sizes.icon.large) / 2 },
  middle: { flex: 1, justifyContent: "center" },
  carousel: { alignSelf: "stretch" },
  inRow: { position: "absolute", top: 0 },
  names: { flexGrow: 0, marginTop: cards.namesGap },
  nameRow: { gap: spacing.small },
  rowScroll: { flexGrow: 0 },
  row: { flexGrow: 1, justifyContent: "center", alignItems: "flex-start" },
});
