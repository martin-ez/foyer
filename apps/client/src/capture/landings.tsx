import {
  createContext,
  type ReactNode,
  type RefObject,
  use,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  Animated,
  type HostInstance,
  Platform,
  StyleSheet,
  Text,
  View,
  type ViewProps,
} from "react-native";
import { moveAt, useLift, useReduceMotion } from "../design/motion";
import { text } from "../design/styles";
import {
  boxShadow,
  colours,
  depth,
  liftedHold,
  lines,
  type Pace,
  paces,
  radii,
  sending,
  sizes,
  spacing,
} from "../design/tokens";
import type { Box } from "../page/beside-list";
import type { Size } from "../page/sheet-camera";
import { useCovered, useInFront } from "../shell/in-front";
import type { Point } from "../tasks/row-gestures";
import { type Flight, Landings } from "./landing-flights";
import { stickerGap, stickerIntoChip, stickerOverLine, stickerOverRow } from "./sending";

export type { Landing, Sent, SpaceChip } from "./landing-flights";

const useNativeDriver = Platform.OS !== "web";
const sent = sizes.captureSheet.sent;
const tick = sizes.sticker.oneLine.tick;

type ComingBack = "parting" | "dropping";

const LandingsContext = createContext<Landings | null>(null);
const OutOfSightContext = createContext(false);

/** Where the capture sends the tasks it adds, or null outside `CaptureLandings`. */
export function useLandings(): Landings | null {
  return use(LandingsContext);
}

/** Lets the capture inside it send each task it adds where it lives, flying it as a sticker to its
 *  row in a list in sight, or into the capture's space chip, and draws the sticker over
 *  everything. Lay it around the whole frame, sheets included. */
export function CaptureLandings({ children }: { children: ReactNode }) {
  const [landings] = useState(() => new Landings());
  return (
    <LandingsContext value={landings}>
      {children}
      <LandingLayer landings={landings} />
    </LandingsContext>
  );
}

/** Says the lists inside it are out of sight `when` it's true, such as under a paper laid over
 *  them, so that what the capture sends them goes into its chip. */
export function OutOfSight({ when, children }: { when: boolean; children: ReactNode }) {
  const outer = use(OutOfSightContext);
  return <OutOfSightContext value={outer || when}>{children}</OutOfSightContext>;
}

const noLandings = () => () => {};

/** Holds a list's row of `itemId`, among rows `gap` apart: sent, it waits unseen for its sticker,
 *  then lands with a wash of `wash`, or drops in when added quickly; undone, it sinks away; put
 *  back by Undo, the rows part and it drops in from above. `above` lays it over the rows beside it. */
export function LandsHere({
  itemId,
  wash,
  gap,
  above = false,
  onLayout,
  children,
}: {
  itemId: string;
  wash: string;
  gap: number;
  above?: boolean;
  onLayout?: ViewProps["onLayout"];
  children: ReactNode;
}) {
  const landings = use(LandingsContext);
  const landing = useSyncExternalStore(
    landings?.subscribe ?? noLandings,
    () => landings?.landingOf(itemId) ?? null,
    () => null,
  );
  const covered = useCovered();
  const inSightNow = useInFront() && !covered && !use(OutOfSightContext);
  const reduce = useReduceMotion();
  const outer = useRef<HostInstance>(null);
  const [back, setBack] = useState<ComingBack | null>(() =>
    landings?.comesBack(itemId) ? (reduce ? "dropping" : "parting") : null,
  );
  const lift = useLift(back === "parting", { rest: "printed" });
  const [natural, setNatural] = useState<number | null>(null);
  const [clipped, setClipped] = useState(landing === "away" || back === "parting");
  const [washing, setWashing] = useState(false);
  const [motion] = useState(() => ({
    open: new Animated.Value(landing === "away" || back === "parting" ? 0 : 1),
    show: new Animated.Value(landing === "away" || landing === "dropping" || back !== null ? 0 : 1),
    raise: new Animated.Value(landing === "dropping" ? 1 : 0),
    wash: new Animated.Value(0),
  }));

  useEffect(() => {
    if (!landings || !inSightNow) return;
    return landings.shown(itemId, (then) => {
      const row = outer.current;
      if (!row) {
        then(null);
        return;
      }
      row.measureInWindow((left, top, width, height) => then({ left, top, width, height }));
    });
  }, [landings, inSightNow, itemId]);

  useEffect(() => {
    if (back === null) return;
    const moving =
      back === "parting"
        ? moveAt(motion.open, 1, paces.settle, false)
        : moveAt(motion.show, 1, reduce ? paces.dissolve : paces.settle, false);
    if (back === "dropping") {
      motion.open.setValue(1);
      setClipped(false);
    }
    moving.start(({ finished }) => {
      if (finished) setBack(back === "parting" ? "dropping" : null);
    });
    return () => moving.stop();
  }, [back, motion, reduce]);

  useEffect(() => {
    if (!landings || back !== null) return;
    let running: Animated.CompositeAnimation | null = null;
    let stopped = false;
    const run = (animation: Animated.CompositeAnimation, then: () => void) => {
      running = animation;
      animation.start(({ finished }) => {
        if (finished && !stopped) then();
      });
    };
    const move = (value: Animated.Value, to: number, pace: Pace) => moveAt(value, to, pace, false);
    const washAway = () =>
      run(
        Animated.sequence([
          Animated.delay(paces.settle.duration),
          move(motion.wash, 0, paces.settle),
        ]),
        () => {
          setWashing(false);
          landings.settled(itemId);
        },
      );
    switch (landing) {
      case null:
        motion.open.setValue(1);
        motion.show.setValue(1);
        motion.raise.setValue(0);
        motion.wash.setValue(0);
        setClipped(false);
        setWashing(false);
        break;
      case "away":
        motion.open.setValue(0);
        motion.show.setValue(0);
        setClipped(true);
        break;
      case "landing":
        setWashing(true);
        motion.wash.setValue(1);
        if (reduce) {
          motion.open.setValue(1);
          setClipped(false);
          run(move(motion.show, 1, paces.dissolve), washAway);
        } else {
          run(
            Animated.parallel([
              move(motion.open, 1, paces.settle),
              move(motion.show, 1, paces.settle),
            ]),
            () => {
              setClipped(false);
              washAway();
            },
          );
        }
        break;
      case "dropping":
        motion.open.setValue(1);
        setClipped(false);
        if (reduce) {
          motion.show.setValue(1);
          motion.raise.setValue(0);
          landings.settled(itemId);
        } else {
          run(
            Animated.parallel([
              move(motion.show, 1, paces.drop),
              move(motion.raise, 0, paces.drop),
            ]),
            () => landings.settled(itemId),
          );
        }
        break;
      case "lingering":
        setWashing(true);
        run(
          Animated.sequence([
            move(motion.wash, 1, paces.touch),
            Animated.delay(sending.lingers),
            move(motion.wash, 0, paces.settle),
          ]),
          () => {
            setWashing(false);
            landings.settled(itemId);
          },
        );
        break;
      case "sinking":
        if (reduce) {
          run(move(motion.show, 0, paces.dissolve), () => landings.sunk(itemId));
        } else {
          run(move(motion.raise, 1, paces.touch), () => {
            setClipped(true);
            run(
              Animated.parallel([
                move(motion.show, 0, paces.travelOut),
                move(motion.open, 0, paces.travelOut),
              ]),
              () => landings.sunk(itemId),
            );
          });
        }
        break;
    }
    return () => {
      stopped = true;
      running?.stop();
    };
  }, [landings, landing, back, itemId, motion, reduce]);

  const wait = (height: number) => {
    if (!landings || (landing !== "away" && landing !== "dropping") || !inSightNow) return;
    outer.current?.measureInWindow((x, y, width) =>
      landings.waiting(itemId, {
        left: x + spacing.small,
        top: y + gap,
        width: width - spacing.small * 2,
        height,
      }),
    );
  };
  const resting = landing === null && back === null && !clipped && !washing;
  const landingBack = back === null ? null : lift;

  return (
    <Animated.View
      ref={outer}
      onLayout={onLayout}
      style={[
        styles.bleed,
        above || back !== null ? styles.above : null,
        clipped ? styles.clipped : null,
        resting
          ? null
          : {
              height:
                natural === null
                  ? landing === "away" || back === "parting"
                    ? 0
                    : undefined
                  : motion.open.interpolate({ inputRange: [0, 1], outputRange: [0, natural] }),
              marginTop: motion.open.interpolate({ inputRange: [0, 1], outputRange: [-gap, 0] }),
            },
      ]}
    >
      {washing ? (
        <Animated.View
          aria-hidden
          style={[
            styles.wash,
            { backgroundColor: wash, opacity: Animated.multiply(motion.wash, sending.wash) },
          ]}
        />
      ) : null}
      <Animated.View
        aria-hidden={landing === "away" || landing === "sinking" || back === "parting"}
        onLayout={({ nativeEvent }) => {
          setNatural(nativeEvent.layout.height);
          wait(nativeEvent.layout.height);
        }}
        style={[
          landing === "sinking" ? styles.lifted : null,
          landingBack ? [styles.held, { boxShadow: landingBack.boxShadow }] : null,
          resting
            ? null
            : {
                opacity: motion.show,
                transform: landingBack?.transform ?? [
                  {
                    translateY: motion.raise.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0, -liftedHold.raise],
                    }),
                  },
                  {
                    rotate: motion.raise.interpolate({
                      inputRange: [0, 1],
                      outputRange: ["0deg", `${liftedHold.turn}deg`],
                    }),
                  },
                  {
                    scale: motion.raise.interpolate({
                      inputRange: [0, 1],
                      outputRange: [1, liftedHold.scale],
                    }),
                  },
                ],
              },
        ]}
      >
        {children}
      </Animated.View>
    </Animated.View>
  );
}

function LandingLayer({ landings }: { landings: Landings }) {
  const flights = useSyncExternalStore(landings.subscribe, landings.stickers, landings.stickers);
  const layer = useRef<HostInstance>(null);
  const origin = useRef<Point>({ x: 0, y: 0 });
  const [width, setWidth] = useState(0);
  return (
    <View
      ref={layer}
      style={styles.layer}
      onLayout={({ nativeEvent }) => {
        setWidth(nativeEvent.layout.width);
        layer.current?.measureInWindow((x, y, across, down) => {
          origin.current = { x, y };
          landings.framed({ left: x, top: y, width: across, height: down });
        });
      }}
    >
      {flights.map((flight) =>
        flight.from ? (
          <FlyingSticker
            key={flight.itemId}
            flight={flight}
            from={flight.from}
            origin={origin}
            maxWidth={Math.max(0, width - spacing.large * 2)}
            landings={landings}
          />
        ) : null,
      )}
    </View>
  );
}

function FlyingSticker({
  flight,
  from,
  origin,
  maxWidth,
  landings,
}: {
  flight: Flight;
  from: Box;
  origin: RefObject<Point>;
  maxWidth: number;
  landings: Landings;
}) {
  const inLayer = ({ x, y }: Point): Point => ({
    x: x - origin.current.x,
    y: y - origin.current.y,
  });
  const [motion] = useState(() => ({
    at: new Animated.ValueXY(inLayer(stickerOverLine(from))),
    lift: new Animated.Value(0),
    shrink: new Animated.Value(0),
    fade: new Animated.Value(1),
  }));
  const size = useRef<Size>({ width: 0, height: sent.height });
  const { itemId, chip } = flight;

  useEffect(() => {
    let running: Animated.CompositeAnimation | null = null;
    let stopped = false;
    const run = (animation: Animated.CompositeAnimation, then: () => void) => {
      running = animation;
      animation.start(({ finished }) => {
        if (finished && !stopped) then();
      });
    };
    const toPoint = (point: Point) => {
      const { x, y } = point;
      return { x: x - origin.current.x, y: y - origin.current.y };
    };
    run(moveAt(motion.lift, 1, paces.touch, useNativeDriver), () => {
      const row = landings.lifted(itemId);
      if (row) {
        run(
          Animated.parallel([
            moveAt(motion.at, toPoint(stickerOverRow(row)), paces.travelIn, useNativeDriver),
            moveAt(motion.lift, 0, paces.travelIn, useNativeDriver),
          ]),
          () => {
            landings.arrived(itemId);
            run(moveAt(motion.fade, 0, paces.settle, useNativeDriver), () =>
              landings.stickerDone(itemId),
            );
          },
        );
        return;
      }
      chip.measure((box) => {
        if (stopped) return;
        const moves = [moveAt(motion.shrink, 1, paces.travelOut, useNativeDriver)];
        if (box) {
          const target = toPoint(stickerIntoChip(box, size.current));
          moves.push(moveAt(motion.at, target, paces.travelOut, useNativeDriver));
        }
        run(Animated.parallel(moves), () => {
          landings.inChip(itemId);
          landings.stickerDone(itemId);
        });
      });
    });
    return () => {
      stopped = true;
      running?.stop();
    };
  }, [motion, landings, itemId, chip, origin]);

  return (
    <Animated.View
      aria-hidden
      onLayout={({ nativeEvent }) => {
        size.current = { width: nativeEvent.layout.width, height: nativeEvent.layout.height };
      }}
      style={[
        styles.sticker,
        {
          maxWidth,
          opacity: Animated.multiply(
            motion.fade,
            motion.shrink.interpolate({ inputRange: [0, 0.7, 1], outputRange: [1, 0.8, 0] }),
          ),
          transform: [
            { translateX: motion.at.x },
            { translateY: motion.at.y },
            {
              translateY: motion.lift.interpolate({
                inputRange: [0, 1],
                outputRange: [0, -liftedHold.raise],
              }),
            },
            {
              rotate: motion.lift.interpolate({
                inputRange: [0, 1],
                outputRange: ["0deg", `${liftedHold.turn}deg`],
              }),
            },
            {
              scale: Animated.multiply(
                motion.lift.interpolate({ inputRange: [0, 1], outputRange: [1, liftedHold.scale] }),
                motion.shrink.interpolate({ inputRange: [0, 1], outputRange: [1, sent.shrunk] }),
              ),
            },
          ],
        },
      ]}
    >
      <View style={styles.tick} />
      <Text style={[text.entry, styles.title]} numberOfLines={1}>
        {flight.title}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  layer: { ...StyleSheet.absoluteFill, overflow: "hidden", pointerEvents: "none" },
  bleed: { marginHorizontal: -spacing.small, paddingHorizontal: spacing.small },
  above: { zIndex: 1 },
  clipped: { overflow: "hidden" },
  wash: { ...StyleSheet.absoluteFill, borderRadius: radii.held },
  held: { backgroundColor: colours.surface, borderRadius: radii.held },
  lifted: {
    backgroundColor: colours.surface,
    borderRadius: radii.held,
    boxShadow: boxShadow(depth.lifted),
  },
  sticker: {
    position: "absolute",
    left: 0,
    top: 0,
    height: sent.height,
    flexDirection: "row",
    alignItems: "center",
    gap: stickerGap,
    paddingLeft: (sent.height - tick) / 2,
    paddingRight: sent.end,
    borderRadius: radii.round,
    backgroundColor: colours.sticker,
    boxShadow: boxShadow(depth.lifted),
  },
  tick: {
    width: tick,
    height: tick,
    borderRadius: radii.round,
    borderWidth: lines.stroke,
    borderColor: colours.faint,
  },
  title: { flexShrink: 1 },
});
