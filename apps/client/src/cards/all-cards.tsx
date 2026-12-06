import type { SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  type GestureResponderEvent,
  type GestureResponderHandlers,
  type HostInstance,
  PanResponder,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, PictureButton, Tab } from "../design/buttons";
import { unseen, useLayout } from "../design/styles";
import { cards, colours, type Device, sizes, spacing } from "../design/tokens";
import { type Frame, spread } from "../shell/card-frames";
import { useHousehold } from "../shell/household";
import { Account, AccountMenu } from "./account";
import { Card } from "./card";
import type { Place } from "./card-contents";
import { cardPlaces, placeName, samePlace } from "./card-order";
import { ArchivedSheet, NewSpaceSheet } from "./space-sheets";

const swipeAfterPoints = 8;
const flickPointsPerMillisecond = 0.2;
const shareOfASwipePastTheEnds = 0.3;
const spreadToOpenPoints = 40;
const spring = { speed: 16, bounciness: 4 };

type Sheet = "account" | "new-space" | "archived";

/** Every card in the row's order, opened from `from`'s: swiped along with their names under
 *  them on a phone, and overlapping in one row with `from`'s lifted on a wide screen. It says
 *  where `from`'s card lies with `onFromCard`, once laid out, or null when it has none. Opening a
 *  card, by tapping it or spreading two fingers on it, calls `onOpen` with its place and where it
 *  lies, and Close calls `onClose`. Above the row, the member's chip opens their account's menu,
 *  beside how this device stands with the household; New space makes a space, and the archived
 *  spaces are listed to open, read-only, with `onOpenArchived`, or to restore. */
export function AllCards({
  from,
  onFromCard,
  onOpen,
  onOpenArchived,
  onClose,
}: {
  from: Place;
  onFromCard?: (card: Frame | null) => void;
  onOpen: (place: Place, card: Frame | null) => void;
  onOpenArchived: (spaceId: string) => void;
  onClose: () => void;
}) {
  const { member, state, sync } = useHousehold();
  const layout = useLayout();
  const insets = useSafeAreaInsets();
  const places = useMemo(() => cardPlaces(member.id, state.spaces), [member.id, state.spaces]);
  const names = places.map((place) => placeName(place, state.spaces));
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [toFront, setToFront] = useState<Place | null>(null);
  const [underHeader, setUnderHeader] = useState(0);
  const root = useRef<HostInstance>(null);
  const toggle = (which: Sheet) => setSheet(sheet === which ? null : which);
  const archived = state.archivedSpaces;

  const measure = useCallback((view: HostInstance | null, then: (card: Frame | null) => void) => {
    const frame = root.current;
    if (!frame || !view) {
      then(null);
      return;
    }
    frame.measureInWindow((left, top) =>
      view.measureInWindow((x, y, width, height) =>
        then({ x: x - left, y: y - top, width, height }),
      ),
    );
  }, []);
  const open = (place: Place, view: HostInstance | null) => {
    setSheet(null);
    measure(view, (card) => onOpen(place, card));
  };

  const newSpace = <Button title="New space" picture="add" onPress={() => toggle("new-space")} />;
  return (
    <View
      ref={root}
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
      <View
        style={[styles.header, { paddingHorizontal: layout.margin }]}
        onLayout={({ nativeEvent: { layout: header } }) => setUnderHeader(header.y + header.height)}
      >
        <Text accessibilityRole="header" style={styles.heading}>
          All the cards
        </Text>
        <Account open={sheet === "account"} onToggle={() => toggle("account")} />
        <View style={styles.ends}>
          {layout.wide ? (
            <>
              {archived.length > 0 ? (
                <Button
                  title={sheet === "archived" ? "Hide archived" : "Archived"}
                  onPress={() => toggle("archived")}
                />
              ) : null}
              {newSpace}
            </>
          ) : null}
          <View style={styles.close}>
            <PictureButton label="Close" picture="cross" onPress={onClose} />
          </View>
        </View>
      </View>
      {layout.wide ? (
        <Row
          places={places}
          from={from}
          toFront={toFront}
          device={layout.device}
          margin={layout.margin}
          measure={measure}
          onFromCard={onFromCard}
          onOpen={open}
        />
      ) : (
        <Carousel
          places={places}
          names={names}
          from={from}
          toFront={toFront}
          margin={layout.margin}
          archived={archived.length > 0 ? sheet === "archived" : null}
          measure={measure}
          onFromCard={onFromCard}
          onOpen={open}
          onArchived={() => toggle("archived")}
        >
          <View style={[styles.under, { paddingHorizontal: layout.margin }]}>{newSpace}</View>
        </Carousel>
      )}
      {sheet ? (
        <View
          style={[
            styles.sheets,
            {
              top: underHeader,
              left: insets.left + layout.margin,
              right: insets.right + layout.margin,
              bottom: insets.bottom + layout.margin,
              alignItems: sheet === "account" || !layout.wide ? "flex-start" : "flex-end",
            },
          ]}
          pointerEvents="box-none"
        >
          {sheet === "account" ? (
            <AccountMenu />
          ) : sheet === "new-space" ? (
            <NewSpaceSheet
              problemWith={(name) => sync.nameProblem(name)}
              onCreate={(kind: SpaceKind.PERSONAL | SpaceKind.SHARED, name) => {
                const spaceId = sync.createSpace(kind, name);
                setSheet(null);
                setToFront({ kind: "space", spaceId });
              }}
              onCancel={() => setSheet(null)}
            />
          ) : (
            <ArchivedSheet
              spaces={archived}
              onOpen={(spaceId) => {
                setSheet(null);
                onOpenArchived(spaceId);
              }}
              onRestore={(spaceId) => {
                sync.restoreSpace(spaceId);
                setToFront({ kind: "space", spaceId });
                if (archived.length <= 1) setSheet(null);
              }}
            />
          )}
        </View>
      ) : null}
    </View>
  );
}

function Carousel({
  places,
  names,
  from,
  toFront,
  margin,
  archived,
  measure,
  onFromCard,
  onOpen,
  onArchived,
  children,
}: {
  places: Place[];
  names: string[];
  from: Place;
  toFront: Place | null;
  margin: number;
  archived: boolean | null;
  measure: (view: HostInstance | null, then: (card: Frame | null) => void) => void;
  onFromCard?: (card: Frame | null) => void;
  onOpen: (place: Place, view: HostInstance | null) => void;
  onArchived: () => void;
  /** What goes under the cards' names. */
  children?: ReactNode;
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
  const views = useRef(new Map<string, HostInstance>());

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

  const comingToFront = toFront ? places.findIndex((place) => samePlace(place, toFront)) : -1;
  useEffect(() => {
    if (comingToFront >= 0) bring(comingToFront);
  }, [bring, comingToFront]);

  const fromIndex = places.findIndex((place) => samePlace(place, from));
  const fromKey = fromIndex >= 0 ? keyOf(from) : null;
  useEffect(
    function sayWhereTheCardCameFromLies() {
      if (across === 0) return;
      const frame = requestAnimationFrame(() =>
        measure(fromKey ? (views.current.get(fromKey) ?? null) : null, (card) =>
          onFromCard?.(card),
        ),
      );
      return () => cancelAnimationFrame(frame);
    },
    [across, fromKey, measure, onFromCard],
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
      onMoveShouldSetPanResponderCapture: (_, { dx, dy, numberActiveTouches }) =>
        numberActiveTouches < 2 && Math.abs(dx) > swipeAfterPoints && Math.abs(dx) > Math.abs(dy),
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
          const key = keyOf(place);
          const opened = () => onOpen(place, views.current.get(key) ?? null);
          return (
            <Animated.View
              key={key}
              ref={(view: HostInstance | null) => {
                if (view) views.current.set(key, view);
                else views.current.delete(key);
              }}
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
              <SpreadToOpen onSpread={opened}>
                <Card
                  place={place}
                  width={width}
                  onOpen={() => {
                    if (ignoreTheClickAfterASwipe.current) return;
                    if (index === front) opened();
                    else bring(index);
                  }}
                />
              </SpreadToOpen>
            </Animated.View>
          );
        })}
      </View>
      <Names
        names={names}
        keys={places.map(keyOf)}
        chosen={front}
        margin={margin}
        archived={archived}
        onChoose={bring}
        onArchived={onArchived}
      />
      {children}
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
  archived,
  onChoose,
  onArchived,
}: {
  names: string[];
  keys: string[];
  chosen: number;
  margin: number;
  /** Whether the archived spaces are listed, or null when there are none. */
  archived: boolean | null;
  onChoose: (index: number) => void;
  onArchived: () => void;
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
      {archived === null ? null : <Tab title="Archived" selected={archived} onPress={onArchived} />}
    </ScrollView>
  );
}

function Row({
  places,
  from,
  toFront,
  device,
  margin,
  measure,
  onFromCard,
  onOpen,
}: {
  places: Place[];
  from: Place;
  toFront: Place | null;
  device: Device;
  margin: number;
  measure: (view: HostInstance | null, then: (card: Frame | null) => void) => void;
  onFromCard?: (card: Frame | null) => void;
  onOpen: (place: Place, view: HostInstance | null) => void;
}) {
  const width = cards.front[device];
  const { overlap, lift, tilts } = cards.row;
  const [surface] = cards.shadow;
  const shadowRoom = (surface?.y ?? 0) + (surface?.blur ?? 0);
  const lifted = places.findIndex((place) => samePlace(place, from));
  const scroller = useRef<ScrollViewInstance>(null);
  const shown = useRef(false);
  const [across, setAcross] = useState(0);
  const views = useRef(new Map<string, HostInstance>());
  const content = margin * 2 + width + Math.max(places.length - 1, 0) * (width - overlap);

  const scrollToShow = useCallback(
    (index: number, animated: boolean) => {
      if (across === 0 || content <= across) return;
      const middle = margin + index * (width - overlap) + width / 2;
      const x = Math.min(Math.max(middle - across / 2, 0), content - across);
      scroller.current?.scrollTo({ x, animated });
    },
    [across, content, margin, overlap, width],
  );

  const fromKey = lifted >= 0 ? keyOf(from) : null;
  useEffect(
    function showTheCardItCameFromAndSayWhereItLies() {
      if (across === 0 || shown.current) return;
      shown.current = true;
      if (lifted >= 0) scrollToShow(lifted, false);
      const frame = requestAnimationFrame(() =>
        measure(fromKey ? (views.current.get(fromKey) ?? null) : null, (card) =>
          onFromCard?.(card),
        ),
      );
      return () => cancelAnimationFrame(frame);
    },
    [across, fromKey, lifted, measure, onFromCard, scrollToShow],
  );

  const comingToFront = toFront ? places.findIndex((place) => samePlace(place, toFront)) : -1;
  useEffect(() => {
    if (comingToFront >= 0) scrollToShow(comingToFront, true);
  }, [comingToFront, scrollToShow]);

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
        onLayout={(event) => setAcross(event.nativeEvent.layout.width)}
      >
        {places.map((place, index) => {
          const up = index === lifted;
          const tilt = up ? 0 : (tilts[index % tilts.length] ?? 0);
          const key = keyOf(place);
          const opened = () => onOpen(place, views.current.get(key) ?? null);
          return (
            <View
              key={key}
              ref={(view) => {
                if (view) views.current.set(key, view);
                else views.current.delete(key);
              }}
              style={{
                marginLeft: index === 0 ? 0 : -overlap,
                zIndex: up ? places.length : index,
                transform: [{ translateY: up ? -lift : 0 }, { rotate: `${tilt}deg` }],
              }}
            >
              <SpreadToOpen onSpread={opened}>
                <Card place={place} width={width} onOpen={opened} />
              </SpreadToOpen>
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

/** Calls `onSpread` once two fingers on `children` spread apart. */
function SpreadToOpen({ onSpread, children }: { onSpread: () => void; children: ReactNode }) {
  const started = useRef(0);
  const done = useRef(false);
  const latest = useRef(onSpread);
  latest.current = onSpread;
  const handlers = useMemo((): GestureResponderHandlers => {
    const twoFingers = ({ nativeEvent }: GestureResponderEvent) => nativeEvent.touches.length >= 2;
    return {
      onStartShouldSetResponderCapture: twoFingers,
      onMoveShouldSetResponderCapture: twoFingers,
      onResponderGrant: ({ nativeEvent }) => {
        started.current = spread(nativeEvent.touches);
        done.current = false;
      },
      onResponderMove: ({ nativeEvent }) => {
        if (nativeEvent.touches.length < 2) return;
        if (started.current === 0) started.current = spread(nativeEvent.touches);
        if (done.current || spread(nativeEvent.touches) - started.current < spreadToOpenPoints) {
          return;
        }
        done.current = true;
        latest.current();
      },
      onResponderTerminationRequest: () => false,
    };
  }, []);
  return <View {...handlers}>{children}</View>;
}

function keyOf(place: Place): string {
  return place.kind === "space" ? place.spaceId : place.kind;
}

const styles = StyleSheet.create({
  view: {
    ...StyleSheet.absoluteFill,
    overflow: "hidden",
    backgroundColor: colours.surface,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: sizes.touchTarget + spacing.extraSmall,
    paddingVertical: spacing.small,
    gap: spacing.small,
  },
  heading: { ...unseen, position: "absolute" },
  ends: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.small,
    marginLeft: "auto",
  },
  close: { marginRight: -(sizes.touchTarget - sizes.icon.large) / 2 },
  middle: { flex: 1, justifyContent: "center" },
  carousel: { alignSelf: "stretch" },
  inRow: { position: "absolute", top: 0 },
  names: { flexGrow: 0, marginTop: cards.namesGap },
  nameRow: { gap: spacing.small },
  rowScroll: { flexGrow: 0 },
  row: { flexGrow: 1, justifyContent: "center", alignItems: "flex-start" },
  under: { flexDirection: "row", marginTop: spacing.extraLarge },
  sheets: { position: "absolute", zIndex: 2 },
});
