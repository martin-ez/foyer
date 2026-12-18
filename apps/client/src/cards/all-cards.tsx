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
import { moveAt, reducingMotion, useReduceMotion } from "../design/motion";
import { PaperDrag } from "../design/paper-drag";
import { clipped, unseen, useLayout } from "../design/styles";
import { cards, colours, type Device, letGoPoints, paces, sizes, spacing } from "../design/tokens";
import { fingerOf } from "../design/touches";
import { type Frame, spread } from "../shell/card-frames";
import type { HeldRow } from "../shell/cards-handle";
import { useHousehold } from "../shell/household";
import { Account, AccountMenu } from "./account";
import { Card } from "./card";
import type { Place } from "./card-contents";
import { cardPlaces, placeName, samePlace, spacesWithCards } from "./card-order";
import { ArchivedSheet, NewSpaceSheet } from "./space-sheets";
import { usePointUnderFinger, useSlideUnderFinger } from "./use-row-under-finger";

const swipeAfterPoints = 8;
const spreadToOpenPoints = 40;

type Sheet = "account" | "new-space" | "archived";

/** Every card in the row's order, opened from `from`'s: swiped along on a phone, and overlapping
 *  in one row on a wide screen. Above them are the member's chip, which opens their account's menu,
 *  the sync status, New space, the archived spaces and Close, which calls `onClose`. */
export function AllCards({
  from,
  hidden = null,
  arrival = null,
  settled = true,
  heldRow = null,
  onFromCard,
  onOpen,
  onOpenArchived,
  onClose,
}: {
  from: Place;
  /** Where the frame finds the row while a finger holds it. */
  heldRow?: HeldRow | null;
  /** The place whose card is left out while it travels on its own. */
  hidden?: Place | null;
  /** How far the cards have come in, from 0 to 1, the others sliding in beside the first. */
  arrival?: Animated.AnimatedInterpolation<number> | null;
  /** Whether the row has settled, so that on a phone the names under it print. */
  settled?: boolean;
  /** Says where `from`'s card lies once laid out, or null when it has none. */
  onFromCard?: (card: Frame | null) => void;
  /** Opens a card, tapped or spread with two fingers, given where it lies. */
  onOpen: (place: Place, card: Frame | null) => void;
  /** Opens an archived space, read-only, from the list of them. */
  onOpenArchived: (spaceId: string) => void;
  onClose: () => void;
}) {
  const { member, state, sync } = useHousehold();
  const layout = useLayout();
  const insets = useSafeAreaInsets();
  const { spaces, budget } = state;
  const withCards = useMemo(() => spacesWithCards({ spaces, budget }), [spaces, budget]);
  const places = useMemo(() => cardPlaces(member.id, withCards), [member.id, withCards]);
  const names = places.map((place) => placeName(place, withCards));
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
          hidden={hidden}
          arrival={arrival}
          toFront={toFront}
          device={layout.device}
          margin={layout.margin}
          heldRow={heldRow}
          measure={measure}
          onFromCard={onFromCard}
          onOpen={open}
        />
      ) : (
        <Carousel
          places={places}
          names={names}
          from={from}
          hidden={hidden}
          arrival={arrival}
          settled={settled}
          heldRow={heldRow}
          toFront={toFront}
          margin={layout.margin}
          archived={archived.length > 0 ? sheet === "archived" : null}
          measure={measure}
          onFromCard={onFromCard}
          onOpen={open}
          onArchived={() => toggle("archived")}
          underNames={
            <View style={[styles.under, { paddingHorizontal: layout.margin }]}>{newSpace}</View>
          }
        />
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
  hidden,
  arrival,
  settled,
  heldRow,
  toFront,
  margin,
  archived,
  measure,
  onFromCard,
  onOpen,
  onArchived,
  underNames,
}: {
  places: Place[];
  names: string[];
  from: Place;
  hidden: Place | null;
  arrival: Animated.AnimatedInterpolation<number> | null;
  settled: boolean;
  heldRow: HeldRow | null;
  toFront: Place | null;
  margin: number;
  archived: boolean | null;
  measure: (view: HostInstance | null, then: (card: Frame | null) => void) => void;
  onFromCard?: (card: Frame | null) => void;
  onOpen: (place: Place, view: HostInstance | null) => void;
  onArchived: () => void;
  underNames?: ReactNode;
}) {
  const width = cards.front.phone;
  const step = (width * (1 + cards.beside.scale)) / 2 + cards.beside.gap;
  const last = places.length - 1;
  const [inFront, setInFront] = useState(from);
  const found = places.findIndex((place) => samePlace(place, inFront));
  const shownAt = useRef(Math.max(0, found));
  const front = found >= 0 ? found : Math.min(shownAt.current, last);
  shownAt.current = front;
  const latestLast = useRef(last);
  latestLast.current = last;
  const [drag] = useState(
    () =>
      new PaperDrag(front, {
        rests: () => Array.from({ length: latestLast.current + 1 }, (_, index) => index),
        letGoAt: letGoPoints.turn,
        ends: "slow",
        carries: true,
        pointsPerUnit: step,
      }),
  );
  const position = drag.value;
  const heading = useRef(front);
  const ignoreTheClickAfterASwipe = useRef(false);
  const [across, setAcross] = useState(0);
  const views = useRef(new Map<string, HostInstance>());

  useEffect(
    function keepTheCardInFrontWhenCardsComeAndGo() {
      if (heading.current === front) return;
      heading.current = front;
      drag.restAt(front);
    },
    [drag, front],
  );

  const bring = useCallback(
    (index: number) => {
      const place = places[index];
      if (!place) return;
      heading.current = index;
      setInFront(place);
      if (reducingMotion()) drag.restAt(index);
      else drag.moveTo(index);
    },
    [drag, places],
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

  const latestPlaces = useRef(places);
  latestPlaces.current = places;
  const lifted = useSlideUnderFinger({
    heldRow,
    drag,
    step,
    count: places.length,
    from: fromIndex >= 0 ? fromIndex : front,
    bring,
    open: (index) => {
      const place = latestPlaces.current[index];
      if (place) onOpen(place, views.current.get(keyOf(place)) ?? null);
    },
  });
  const responder = useMemo(() => {
    const settle = ({ nativeEvent }: GestureResponderEvent) => {
      setTimeout(() => {
        ignoreTheClickAfterASwipe.current = false;
      });
      const index = drag.letGo(nativeEvent.timestamp);
      const place = latestPlaces.current[index];
      if (!place) return;
      heading.current = index;
      setInFront(place);
    };
    return PanResponder.create({
      onStartShouldSetPanResponderCapture: () => drag.moving,
      onMoveShouldSetPanResponderCapture: (_, { dx, dy, numberActiveTouches }) =>
        numberActiveTouches < 2 && Math.abs(dx) > swipeAfterPoints && Math.abs(dx) > Math.abs(dy),
      onPanResponderGrant: (event) => {
        ignoreTheClickAfterASwipe.current = true;
        const { dx, since } = fingerOf(event);
        drag.hold(-step, dx, event.nativeEvent.timestamp, since);
      },
      onPanResponderMove: (event) => drag.follow(fingerOf(event).dx, event.nativeEvent.timestamp),
      onPanResponderRelease: settle,
      onPanResponderTerminate: settle,
    });
  }, [drag, step]);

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
          const along = Animated.multiply(Animated.subtract(index, position), step);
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
                  opacity:
                    hidden !== null && samePlace(place, hidden) ? 0 : beside(cards.beside.opacity),
                  transform: [
                    {
                      translateX: comingIn(along, arrival, Math.sign(index - front) * across),
                    },
                    { scale: beside(cards.beside.scale) },
                  ],
                },
              ]}
            >
              <SpreadToOpen onSpread={opened}>
                <Card
                  place={place}
                  width={width}
                  state={lifted === index ? "lifted" : "front"}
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
      <PrintedOnceSettled shown={settled}>
        <Names
          names={names}
          keys={places.map(keyOf)}
          position={position}
          front={front}
          margin={margin}
          archived={archived}
          onChoose={bring}
          onArchived={onArchived}
        />
        {underNames}
      </PrintedOnceSettled>
    </View>
  );
}

function comingIn(
  along: ReturnType<typeof Animated.multiply>,
  arrival: Animated.AnimatedInterpolation<number> | null,
  off: number,
) {
  if (!arrival || off === 0) return along;
  return Animated.add(along, Animated.multiply(Animated.subtract(1, arrival), off));
}

function useRestNearest(position: Animated.Value, at: number, last: number): number {
  const [nearest, setNearest] = useState(at);
  useEffect(() => {
    const listening = position.addListener(({ value }) =>
      setNearest(Math.min(Math.max(Math.round(value), 0), last)),
    );
    return () => position.removeListener(listening);
  }, [position, last]);
  return Math.min(nearest, last);
}

function PrintedOnceSettled({ shown, children }: { shown: boolean; children: ReactNode }) {
  const [printed] = useState(() => new Animated.Value(shown ? 1 : 0));
  useEffect(() => {
    const printing = moveAt(printed, shown ? 1 : 0, paces.touch, false);
    printing.start();
    return () => printing.stop();
  }, [printed, shown]);
  return <Animated.View style={{ opacity: printed }}>{children}</Animated.View>;
}

function Names({
  names,
  keys,
  position,
  front,
  margin,
  archived,
  onChoose,
  onArchived,
}: {
  names: string[];
  keys: string[];
  position: Animated.Value;
  front: number;
  margin: number;
  archived: boolean | null;
  onChoose: (index: number) => void;
  onArchived: () => void;
}) {
  const chosen = useRestNearest(position, front, names.length - 1);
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
  hidden,
  arrival,
  toFront,
  device,
  margin,
  heldRow,
  measure,
  onFromCard,
  onOpen,
}: {
  places: Place[];
  from: Place;
  hidden: Place | null;
  arrival: Animated.AnimatedInterpolation<number> | null;
  toFront: Place | null;
  device: Device;
  margin: number;
  heldRow: HeldRow | null;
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
  const middle = useRef<HostInstance>(null);
  const shown = useRef(false);
  const [across, setAcross] = useState(0);
  const views = useRef(new Map<string, HostInstance>());
  const content = margin * 2 + width + Math.max(places.length - 1, 0) * (width - overlap);
  const scrolled = useRef(0);
  const leftEdge = useRef(0);

  const pointed = usePointUnderFinger({
    heldRow,
    row: () =>
      across === 0
        ? null
        : {
            start:
              leftEdge.current + margin + Math.max(0, (across - content) / 2) - scrolled.current,
            width,
            overlap,
            count: places.length,
            scrolls: content > across,
          },
    scrollBy: (points) => {
      const x = Math.min(Math.max(scrolled.current + points, 0), Math.max(content - across, 0));
      scrolled.current = x;
      scroller.current?.scrollTo({ x, animated: false });
    },
    from: lifted,
    open: (index) => {
      const place = places[index];
      if (place) onOpen(place, views.current.get(keyOf(place)) ?? null);
    },
  });
  const up = pointed ?? lifted;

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
    <View ref={middle} style={styles.middle}>
      <ScrollView
        ref={scroller}
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.rowScroll}
        contentContainerStyle={[
          styles.row,
          { paddingHorizontal: margin, paddingTop: lift + shadowRoom, paddingBottom: shadowRoom },
        ]}
        scrollEventThrottle={16}
        onScroll={(event) => {
          scrolled.current = event.nativeEvent.contentOffset.x;
        }}
        onLayout={(event) => {
          setAcross(event.nativeEvent.layout.width);
          middle.current?.measureInWindow((x) => {
            leftEdge.current = x;
          });
        }}
      >
        {places.map((place, index) => {
          const key = keyOf(place);
          const opened = () => onOpen(place, views.current.get(key) ?? null);
          const off = Math.sign(index - lifted) * across;
          return (
            <Animated.View
              key={key}
              style={{
                marginLeft: index === 0 ? 0 : -overlap,
                zIndex: index === up ? places.length : index,
                opacity: hidden !== null && samePlace(place, hidden) ? 0 : 1,
                transform: [
                  {
                    translateX:
                      arrival && off !== 0
                        ? Animated.multiply(Animated.subtract(1, arrival), off)
                        : 0,
                  },
                ],
              }}
            >
              <UpInRow
                up={index === up}
                tilt={tilts[index % tilts.length] ?? 0}
                cardRef={(view) => {
                  if (view) views.current.set(key, view);
                  else views.current.delete(key);
                }}
              >
                <SpreadToOpen onSpread={opened}>
                  <Card place={place} width={width} onOpen={opened} />
                </SpreadToOpen>
              </UpInRow>
            </Animated.View>
          );
        })}
      </ScrollView>
    </View>
  );
}

function UpInRow({
  up,
  tilt,
  cardRef,
  children,
}: {
  up: boolean;
  tilt: number;
  cardRef: (view: HostInstance | null) => void;
  children: ReactNode;
}) {
  const reduce = useReduceMotion();
  const [raised] = useState(() => new Animated.Value(up ? 1 : 0));
  useEffect(() => {
    if (reduce) {
      raised.setValue(up ? 1 : 0);
      return;
    }
    const moving = moveAt(raised, up ? 1 : 0, paces.touch, false);
    moving.start();
    return () => moving.stop();
  }, [raised, up, reduce]);
  return (
    <Animated.View
      ref={cardRef}
      style={{
        transform: [
          {
            translateY: raised.interpolate({
              inputRange: [0, 1],
              outputRange: [0, -cards.row.lift],
            }),
          },
          {
            rotate: raised.interpolate({ inputRange: [0, 1], outputRange: [`${tilt}deg`, "0deg"] }),
          },
        ],
      }}
    >
      {children}
    </Animated.View>
  );
}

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
    ...clipped,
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
