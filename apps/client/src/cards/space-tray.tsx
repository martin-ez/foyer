import type { Item } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { createContext, type ReactNode, use, useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  type HostInstance,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLandings } from "../capture/landings";
import { FingerSpeed } from "../design/letting-go";
import { feel, letGo, moveAt, reducingMotion, useLift, useReduceMotion } from "../design/motion";
import { clipped, text, useLayout } from "../design/styles";
import {
  boxShadow,
  colours,
  depth,
  liftedHold,
  type Pace,
  paces,
  radii,
  sizes,
  spacing,
} from "../design/tokens";
import type { Box } from "../page/beside-list";
import type { Size } from "../page/sheet-camera";
import { useHousehold } from "../shell/household";
import { useHeldList } from "../shell/sheets";
import { useOfferUndo } from "../shell/undo-message";
import type { Point } from "../tasks/row-gestures";
import { itemsUnder } from "../tasks/task-lists";
import { Card } from "./card";
import {
  cardUnder,
  inside,
  type TrayCard,
  type TrayRow,
  trayCards,
  trayPlace,
  trayScrolled,
} from "./tray";

/** A row picked up off a list: its item, how the row looks, where it lay in the window, where it
 *  was picked up, and what to call once it has gone where it goes, into a card, back into its
 *  place, or wherever its list lays it, so the list can show its row again. */
export type Carried = {
  item: Item;
  look: ReactNode;
  row: Box;
  from: Point;
  onSettled: () => void;
};

/** Carries rows picked up off lists to the spaces' cards, in a tray that slides up while a row is
 *  held. Points are in the window's points. */
export type Carrying = {
  /** Picks a row up: the tray slides up, and the row follows the finger over everything. */
  lift(carried: Carried): void;
  /** Moves the row to `at`. Returns whether it's over the tray. */
  move(at: Point): boolean;
  /** Lets the row go `at`, and says where it went: into a card that takes it, offering Undo, or else
   *  on at the finger's speed as the tray drops, back to its place from the tray, saying why a card
   *  refused it, and from outside the tray to `inList`, where its list lays it. */
  drop(at: Point, inList: Point): Dropped;
  /** Puts the row back where it was picked up, as when the system takes the touch. */
  cancel(): void;
  /** Where the tray's top lies in the window while it's up to take a row, or null while it's not. */
  top(): number | null;
};

/** Where a row let go went: into a space's card, back to its place, or where its list lays it. */
export type Dropped = "space" | "home" | "list";

type Phase = "carrying" | "settling" | "leaving";

type Shown = { carried: Carried; cards: readonly TrayCard[]; phase: Phase };

type CardLaidOut = { x: number; y: number; width: number; height: number };

const CarryingContext = createContext<Carrying | null>(null);

const useNativeDriver = false;
const shrunkInCard = 0.3;

/** Carries rows picked up off the lists inside it to the spaces' cards, or null outside one. */
export function useCarrying(): Carrying | null {
  return use(CarryingContext);
}

/** Lets the lists in `children` carry their rows to the spaces' cards with `useCarrying`, and
 *  draws over them the tray, which slides up while a row is held, and the row carried. Put it
 *  inside `OffersUndo`, over the whole view. */
export function CarriesToSpaces({ children }: { children: ReactNode }) {
  const { member, state, sync } = useHousehold();
  const offer = useOfferUndo();
  const landings = useLandings();
  const layout = useLayout();
  const insets = useSafeAreaInsets();
  const layerRef = useRef<HostInstance>(null);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const [layer, setLayer] = useState<Size>({ width: 0, height: 0 });
  const [shown, setShown] = useState<Shown | null>(null);
  const [overTray, setOverTray] = useState(false);
  const [under, setUnder] = useState<number | null>(null);
  const [trayHeight, setTrayHeight] = useState(0);
  const [labelHeight, setLabelHeight] = useState(0);
  const [lifts, setLifts] = useState(0);
  const [landing, setLanding] = useState(false);
  const list = useHeldList(layerRef, shown !== null);
  const place = trayPlace({ layer, layout, list: list.box });
  const reduce = useReduceMotion();
  const [motion] = useState(() => ({
    point: new Animated.ValueXY({ x: 0, y: 0 }),
    narrow: new Animated.Value(0),
    into: new Animated.Value(0),
    tray: new Animated.Value(0),
    dim: new Animated.Value(0),
  }));

  const live = useRef({
    origin: { x: 0, y: 0 } as Point,
    shown: null as Shown | null,
    pointer: { x: 0, y: 0 } as Point,
    overTray: false,
    under: null as number | null,
    tray: { left: 0, top: 0, width: 0, height: 0 } as Box,
    cards: [] as CardLaidOut[],
    scrolled: 0,
    content: 0,
    tracked: { x: 0, y: 0 } as Point,
    speed: { x: new FingerSpeed(), y: new FingerSpeed() },
    landed: null as (() => void) | null,
  });
  const fresh = {
    member,
    state,
    sync,
    offer,
    landings,
    wide: layout.wide,
    measureList: list.measure,
  };
  const latest = useRef(fresh);
  latest.current = fresh;
  live.current.shown = shown;
  live.current.tray = {
    left: place.left,
    top: layer.height - trayHeight,
    width: place.width,
    height: trayHeight,
  };

  const carrying = useMemo<Carrying>(() => {
    const now = live.current;
    const animate = (
      value: Animated.Value | Animated.ValueXY,
      toValue: number | Point,
      pace: Pace,
    ) => moveAt(value, toValue, pace, useNativeDriver);
    const travel = (way: "in" | "out") =>
      reducingMotion() ? paces.dissolve : way === "in" ? paces.settle : paces.travelOut;
    const row = (): TrayRow => ({
      inset: 0,
      scrolled: now.scrolled,
      cards: now.cards,
      gap: spacing.extraLarge,
    });
    const follow = (at: Point) => {
      now.pointer = at;
      motion.point.setValue(at);
      const over = inside(at, now.tray);
      const index = cardUnder(at, now.tray, row());
      if (over !== now.overTray) {
        now.overTray = over;
        setOverTray(over);
        animate(motion.narrow, over ? 1 : 0, paces.touch).start();
        animate(motion.dim, over && !latest.current.wide ? 1 : 0, paces.touch).start();
      }
      if (index !== now.under) {
        now.under = index;
        setUnder(index);
      }
      return over;
    };
    const inLayer = ({ x, y }: Point): Point => ({ x: x - now.origin.x, y: y - now.origin.y });
    const track = (at: Point) => {
      if (at.x === now.tracked.x && at.y === now.tracked.y) return;
      now.tracked = at;
      const time = performance.now();
      now.speed.x.move(at.x, time);
      now.speed.y.move(at.y, time);
    };
    const show = (next: (was: Shown | null) => Shown | null) => {
      now.shown = next(now.shown);
      setShown(next);
    };
    const leave = () => {
      show((was) => (was ? { ...was, phase: "leaving" } : was));
      animate(motion.tray, 0, travel("out")).start(({ finished }) => {
        if (finished) show((was) => (was?.phase === "leaving" ? null : was));
      });
    };
    const settled = (carried: Carried, then?: () => void) => {
      carried.onSettled();
      leave();
      then?.();
    };
    const settling = () => {
      show((was) => (was ? { ...was, phase: "settling" } : was));
      motion.dim.stopAnimation();
      animate(motion.dim, 0, paces.travelOut).start();
    };
    const goTo = (carried: Carried, to: Point, then?: () => void) => {
      settling();
      animate(motion.tray, 0, travel("out")).start();
      if (reducingMotion()) {
        carried.onSettled();
        animate(motion.into, 1, paces.dissolve).start(() => {
          leave();
          then?.();
        });
        return;
      }
      const time = performance.now();
      const target = inLayer(to);
      now.landed = () => settled(carried, then);
      Animated.parallel([
        letGo(motion.point.x, target.x, now.speed.x.at(time) * 1000, useNativeDriver),
        letGo(motion.point.y, target.y, now.speed.y.at(time) * 1000, useNativeDriver),
        animate(motion.narrow, 0, paces.settle),
      ]).start(({ finished }) => {
        if (finished) setLanding(true);
      });
    };
    const goInto = (carried: Carried, index: number, then: () => void) => {
      settling();
      const card = now.cards[index];
      const { tray } = now;
      const ghost = ghostOf(carried);
      if (!card) {
        settled(carried, then);
        return;
      }
      const centre = {
        x: tray.left + card.x - now.scrolled + card.width / 2,
        y: tray.top + card.y + card.height / 2,
      };
      const target = {
        x: centre.x + ghost.grab.x * (ghost.narrowed / ghost.width) - ghost.narrowed / 2,
        y: centre.y + ghost.grab.y + liftedHold.raise - ghost.height / 2,
      };
      const pace = reducingMotion() ? paces.dissolve : paces.travelOut;
      const moves = [animate(motion.into, 1, pace)];
      if (pace !== paces.dissolve) moves.push(animate(motion.point, target, pace));
      Animated.parallel(moves).start(() => {
        feel("land");
        settled(carried, then);
      });
    };
    return {
      lift: (carried) => {
        const { member, state } = latest.current;
        const cards = trayCards(carried.item, member.id, state.spaces, state.items);
        layerRef.current?.measureInWindow((x, y) => {
          now.origin = { x, y };
          motion.point.setValue(inLayer(now.pointer));
        });
        latest.current.measureList();
        now.overTray = false;
        now.under = null;
        now.scrolled = 0;
        now.cards.length = Math.min(now.cards.length, cards.length);
        now.pointer = carried.from;
        now.landed = null;
        now.tracked = carried.from;
        const time = performance.now();
        now.speed.x.start(carried.from.x, time);
        now.speed.y.start(carried.from.y, time);
        motion.point.setValue(inLayer(carried.from));
        motion.narrow.setValue(0);
        motion.into.setValue(0);
        motion.dim.setValue(0);
        setOverTray(false);
        setUnder(null);
        setLanding(false);
        setLifts((count) => count + 1);
        scrollRef.current?.scrollTo({ x: 0, animated: false });
        show(() => ({ carried, cards, phase: "carrying" }));
        animate(motion.tray, 1, travel("in")).start();
      },
      move: (at) => {
        if (now.shown?.phase !== "carrying") return false;
        track(at);
        return follow(inLayer(at));
      },
      drop: (at, inList) => {
        const shownNow = now.shown;
        if (shownNow?.phase !== "carrying") return "home";
        track(at);
        const over = follow(inLayer(at));
        const { carried, cards } = shownNow;
        if (!over) {
          goTo(carried, inList);
          return "list";
        }
        const index = now.under;
        const card = index === null ? undefined : cards[index];
        const { sync, offer } = latest.current;
        if (index !== null && card && card.refusal === null) {
          const itemId = carried.item.id;
          const was = sync.moveToSpace(itemId, card.spaceId);
          goInto(carried, index, () => {
            if (!was) return;
            offer({
              message: `${carried.item.title} is in ${card.name}`,
              undo: () => {
                const { state, landings } = latest.current;
                landings?.putBack([itemId, ...itemsUnder(itemId, state.items.values())]);
                sync.putBack(itemId, was);
              },
            });
          });
          return "space";
        }
        const refusal = card?.refusal;
        goTo(carried, carried.from, refusal ? () => offer({ message: refusal }) : undefined);
        return "home";
      },
      cancel: () => {
        const shownNow = now.shown;
        if (shownNow?.phase === "carrying") goTo(shownNow.carried, shownNow.carried.from);
      },
      top: () => (now.shown?.phase === "carrying" ? now.origin.y + now.tray.top : null),
    };
  }, [motion]);

  const carryingNow = shown?.phase === "carrying";
  useEffect(() => {
    if (!carryingNow) return;
    const now = live.current;
    let frame = 0;
    let last = performance.now();
    const step = (time: number) => {
      const scrolled = trayScrolled({
        at: now.pointer,
        tray: now.tray,
        scrolled: now.scrolled,
        content: now.content,
        edge: sizes.touchTarget,
        elapsed: time - last,
      });
      last = time;
      if (scrolled !== now.scrolled) {
        now.scrolled = scrolled;
        scrollRef.current?.scrollTo({ x: scrolled, animated: false });
        carrying.move({ x: now.pointer.x + now.origin.x, y: now.pointer.y + now.origin.y });
      }
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [carryingNow, carrying]);

  const ghost = shown && shown.phase !== "leaving" ? ghostOf(shown.carried) : null;
  const awayBelow = trayHeight > 0 ? trayHeight : layer.height;

  return (
    <CarryingContext value={carrying}>
      {children}
      <View
        ref={layerRef}
        style={styles.layer}
        onLayout={({ nativeEvent }) => {
          setLayer({ width: nativeEvent.layout.width, height: nativeEvent.layout.height });
          layerRef.current?.measureInWindow((x, y) => {
            live.current.origin = { x, y };
          });
          if (shown) list.measure();
        }}
      >
        {shown ? (
          <>
            {layout.wide ? null : (
              <Animated.View
                style={[StyleSheet.absoluteFill, styles.dim, { opacity: motion.dim }]}
              />
            )}
            <Animated.View
              role="group"
              aria-label="Move to a space"
              onLayout={({ nativeEvent }) => setTrayHeight(nativeEvent.layout.height)}
              style={[
                styles.tray,
                {
                  left: place.left,
                  width: place.width,
                  paddingBottom: insets.bottom + spacing.large,
                  opacity: reduce ? motion.tray : 1,
                  transform: [
                    {
                      translateY: reduce
                        ? 0
                        : motion.tray.interpolate({
                            inputRange: [0, 1],
                            outputRange: [awayBelow, 0],
                          }),
                    },
                  ],
                },
              ]}
            >
              <Text
                style={[text.detail, styles.label, { left: layout.margin }]}
                onLayout={({ nativeEvent }) => setLabelHeight(nativeEvent.layout.height)}
              >
                Drop it on a space
              </Text>
              <ScrollView
                ref={scrollRef}
                horizontal
                scrollEnabled={false}
                showsHorizontalScrollIndicator={false}
                onContentSizeChange={(width) => {
                  live.current.content = width;
                }}
                contentContainerStyle={[
                  styles.cards,
                  {
                    paddingHorizontal: layout.margin,
                    paddingTop: spacing.large + labelHeight + spacing.medium,
                  },
                ]}
              >
                {shown.cards.map((card, index) => (
                  <View
                    key={card.spaceId}
                    onLayout={({ nativeEvent: { layout: laidOut } }) => {
                      live.current.cards[index] = laidOut;
                    }}
                  >
                    <Card
                      place={card.place}
                      state={
                        under === index && card.refusal === null && overTray ? "risen" : "tray"
                      }
                    />
                  </View>
                ))}
              </ScrollView>
            </Animated.View>
            {ghost ? (
              <CarriedRow
                key={lifts}
                look={shown.carried.look}
                ghost={ghost}
                motion={motion}
                held={shown.phase === "carrying" || !landing}
                reduce={reduce}
                onLanded={() => live.current.landed?.()}
              />
            ) : null}
          </>
        ) : null}
      </View>
    </CarryingContext>
  );
}

type Ghost = ReturnType<typeof ghostOf>;

function CarriedRow({
  look,
  ghost,
  motion,
  held,
  reduce,
  onLanded,
}: {
  look: ReactNode;
  ghost: Ghost;
  motion: { point: Animated.ValueXY; narrow: Animated.Value; into: Animated.Value };
  held: boolean;
  reduce: boolean;
  onLanded: () => void;
}) {
  const [risen, setRisen] = useState(false);
  const lifted = held && risen;
  const lift = useLift(lifted, { rest: "printed" });
  const [paper] = useState(() => new Animated.Value(0));
  const landed = useRef(onLanded);
  landed.current = onLanded;
  useEffect(() => setRisen(true), []);
  useEffect(() => {
    const moving = moveAt(paper, lifted ? 1 : 0, lifted ? paces.touch : paces.settle, false);
    moving.start(({ finished }) => {
      if (finished && risen && !lifted) landed.current();
    });
    return () => moving.stop();
  }, [paper, lifted, risen]);
  return (
    <Animated.View
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.ghost,
        {
          width: motion.narrow.interpolate({
            inputRange: [0, 1],
            outputRange: [ghost.width, ghost.narrowed],
          }),
          opacity: motion.into.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
          transform: [
            { translateX: motion.point.x },
            { translateY: motion.point.y },
            {
              translateX: motion.narrow.interpolate({
                inputRange: [0, 1],
                outputRange: [-ghost.grab.x, -ghost.grab.x * (ghost.narrowed / ghost.width)],
              }),
            },
            { translateY: -ghost.grab.y },
            ...(lift?.transform ?? []),
            {
              scale: reduce
                ? 1
                : motion.into.interpolate({
                    inputRange: [0, 1],
                    outputRange: [1, shrunkInCard / liftedHold.scale],
                  }),
            },
          ],
        },
      ]}
    >
      <Animated.View
        style={[styles.paper, { opacity: paper }, lift ? { boxShadow: lift.boxShadow } : null]}
      />
      {look}
    </Animated.View>
  );
}

function ghostOf({ row, from }: Carried) {
  const width = row.width + spacing.small * 2;
  return {
    width,
    narrowed: Math.min(width, sizes.carried),
    height: row.height,
    grab: { x: from.x - row.left + spacing.small, y: from.y - row.top },
  };
}

const styles = StyleSheet.create({
  layer: { ...StyleSheet.absoluteFill, ...clipped, pointerEvents: "none" },
  dim: { backgroundColor: colours.underTray },
  tray: {
    position: "absolute",
    bottom: 0,
    backgroundColor: colours.surface,
    borderTopLeftRadius: radii.tray,
    borderTopRightRadius: radii.tray,
    boxShadow: boxShadow(depth.tray),
  },
  label: { position: "absolute", top: spacing.large },
  cards: { flexDirection: "row", alignItems: "flex-start", gap: spacing.extraLarge },
  ghost: { position: "absolute", left: 0, top: 0, paddingHorizontal: spacing.small },
  paper: {
    ...StyleSheet.absoluteFill,
    borderRadius: radii.held,
    backgroundColor: colours.sticker,
  },
});
