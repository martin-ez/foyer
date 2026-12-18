import { useEffect, useState, useSyncExternalStore } from "react";
import {
  AccessibilityInfo,
  Animated,
  Dimensions,
  Easing,
  type EasingFunction,
  Platform,
  Vibration,
  type ViewStyle,
} from "react-native";
import {
  boxShadow,
  type Curve,
  depth,
  type Felt,
  feltOn,
  glide as gliding,
  layoutFor,
  letGoSpring,
  liftedHold,
  type Pace,
  paces,
  type Shadow,
  taps,
} from "./tokens";

const curves: Record<Curve, EasingFunction> = {
  arrive: Easing.out(Easing.cubic),
  leave: Easing.in(Easing.cubic),
  even: Easing.linear,
};

/** Moves `value` to `toValue` at `pace`. */
export function moveAt(
  value: Animated.Value | Animated.ValueXY,
  toValue: number | { x: number; y: number },
  pace: Pace,
  useNativeDriver: boolean,
): Animated.CompositeAnimation {
  return Animated.timing(value, {
    toValue,
    duration: pace.duration,
    easing: curves[pace.curve],
    useNativeDriver,
  });
}

const restWithinPoints = 0.5;
const restBelowPointsASecond = 10;

/** Carries `value` on to `toValue` once a finger lets it go, starting at the finger's `velocity`,
 *  in the value's units a second, and slowing into place without passing it, to rest within half
 *  a point, where one of its units spans `pointsPerUnit` points. */
export function letGo(
  value: Animated.Value,
  toValue: number,
  velocity: number,
  useNativeDriver: boolean,
  pointsPerUnit = 1,
): Animated.CompositeAnimation {
  const { stiffness, mass } = letGoSpring;
  const points = Math.abs(pointsPerUnit) || 1;
  return Animated.spring(value, {
    toValue,
    velocity,
    stiffness,
    mass,
    damping: 2 * Math.sqrt(stiffness * mass),
    overshootClamping: true,
    restDisplacementThreshold: restWithinPoints / points,
    restSpeedThreshold: restBelowPointsASecond / points,
    useNativeDriver,
  });
}

/** Glides paper let go of at `velocity`, in points a millisecond, to a stop, slowing as a scroll
 *  view does on iOS: `moveBy` moves it on by each frame's points, and says whether it could, so it
 *  stops dead where it can't. Gives a function that stops it, or null when it was too slow to go. */
export function glide(
  velocity: { x: number; y: number },
  moveBy: (by: { x: number; y: number }) => boolean,
): (() => void) | null {
  if (Math.hypot(velocity.x, velocity.y) < gliding.stopsBelow) return null;
  const along = new Animated.ValueXY({ x: 0, y: 0 });
  let last = { x: 0, y: 0 };
  const animation = Animated.decay(along, {
    velocity,
    deceleration: gliding.slowsTo,
    useNativeDriver: false,
  });
  along.addListener((now) => {
    const by = { x: now.x - last.x, y: now.y - last.y };
    if (by.x === 0 && by.y === 0) return;
    last = now;
    if (!moveBy(by)) animation.stop();
  });
  animation.start(() => along.removeAllListeners());
  return () => animation.stop();
}

let reduced = false;
let asked = false;
const listeners = new Set<() => void>();

function hear(now: boolean) {
  if (now === reduced) return;
  reduced = now;
  for (const listener of listeners) listener();
}

function askOnce() {
  if (asked) return;
  asked = true;
  AccessibilityInfo.isReduceMotionEnabled().then(hear, () => {});
  AccessibilityInfo.addEventListener("reduceMotionChanged", hear);
}

function subscribe(listener: () => void) {
  askOnce();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Whether the system's setting to reduce motion is on now, for code outside React. */
export function reducingMotion(): boolean {
  askOnce();
  return reduced;
}

/** Whether the system's setting to reduce motion is on: moves that only travel then dissolve where
 *  they end, and what's lifted changes only its shadow. Moves made with a finger stay. */
export function useReduceMotion(): boolean {
  return useSyncExternalStore(subscribe, reducingMotion, reducingMotion);
}

/** Calls `then` once what was just laid out has been painted, so that a move started then isn't
 *  held up by its first paint. */
export function afterNextPaint(then: () => void): void {
  requestAnimationFrame(() => requestAnimationFrame(then));
}

/** Gives the tap felt for `what` on a phone whose browser can tap, and nothing elsewhere. */
export function feel(what: Felt): void {
  const app = Platform.OS === "web" ? "web" : "iPad";
  if (!feltOn(layoutFor(Dimensions.get("window").width, app).device, app)) return;
  const tap = taps[what];
  Vibration.vibrate(typeof tap === "number" ? tap : [...tap]);
}

const liftWhereShadowHasDropped = 0.35;

const noShadowShapedAsLifted = depth.lifted.map((shadow) => ({
  ...shadow,
  x: 0,
  y: 0,
  blur: 0,
  colour: "rgba(60, 48, 30, 0)",
}));

/** A view's `boxShadow` that a value moves. */
export type MovingShadows = Animated.WithAnimatedValue<ViewStyle["boxShadow"]>;

/** The shadows of `stops`, which each hold as many, moving shadow by shadow from one stop to the
 *  next as `value` goes through `inputRange`. On the web their alphas are in percent, which keeps
 *  Animated from taking all of them for one colour. */
export function shadowsAlong(
  value: Animated.Value,
  inputRange: number[],
  stops: readonly (readonly Shadow[])[],
): MovingShadows {
  if (Platform.OS === "web") {
    const outputRange = stops.map((shadows) => boxShadow(shadows.map(inPercent)));
    return value.interpolate({ inputRange, outputRange });
  }
  const [atStart = []] = stops;
  return atStart.map((first, index) => {
    const along = <T extends number | string>(of: (shadow: Shadow) => T) => {
      const start = of(first);
      const outputRange = stops.map((shadows) => of(shadows[index] ?? first));
      const still = outputRange.every((output) => output === start);
      return still ? start : value.interpolate({ inputRange, outputRange });
    };
    return {
      offsetX: along((shadow) => shadow.x),
      offsetY: along((shadow) => shadow.y),
      blurRadius: along((shadow) => shadow.blur),
      spreadDistance: along((shadow) => shadow.spread ?? 0),
      color: along((shadow) => shadow.colour),
      inset: first.inset,
    };
  });
}

const rgba = /^rgba\((.+),\s*([\d.]+)\)$/;

function inPercent(shadow: Shadow): Shadow {
  const colour = shadow.colour.replace(
    rgba,
    (_, rgb: string, alpha: string) => `rgba(${rgb}, ${Math.round(Number(alpha) * 1000) / 10}%)`,
  );
  return { ...shadow, spread: shadow.spread ?? 0, colour };
}

/** How something lifted lies at a moment: its shadow, and how it's raised, turned and grown. */
export type Lift = {
  boxShadow: MovingShadows;
  transform: (
    | { translateY: Animated.AnimatedInterpolation<number> }
    | { rotate: Animated.AnimatedInterpolation<string> | string }
    | { scale: Animated.AnimatedInterpolation<number> }
  )[];
};

/** How something lies at rest, before it's lifted and once it has landed, and how it's held. */
export type AtRest = {
  /** Its shadow: none, as ink printed on paper, or as a sticker stuck on it. */
  rest?: "printed" | "stuck";
  /** How far it's turned, in degrees. */
  turn?: number;
  /** How it's held once lifted: as `liftedHold`, unless it says otherwise. */
  hold?: { raise: number; turn: number; scale: number };
};

/** How something lifts into the hand while `held`: it rises, turns and grows at Touch as its shadow
 *  drops away, and lands at Settle, its shadow tightening last, or with Reduce Motion on changes
 *  only its shadow. Gives how it lies while it's lifted or landing, and null once it has landed. */
export function useLift(
  held: boolean,
  { rest = "stuck", turn = 0, hold = liftedHold }: AtRest = {},
): Lift | null {
  const reduce = useReduceMotion();
  const [lift] = useState(() => new Animated.Value(held ? 1 : 0));
  const [active, setActive] = useState(held);
  if (held && !active) setActive(true);
  useEffect(() => {
    const moving = moveAt(lift, held ? 1 : 0, held ? paces.touch : paces.settle, false);
    moving.start(({ finished }) => {
      if (finished && !held) setActive(false);
    });
    return () => moving.stop();
  }, [lift, held]);
  if (!active) return null;
  const atRest = rest === "printed" ? noShadowShapedAsLifted : depth.stuck;
  const boxShadowOf = shadowsAlong(
    lift,
    [0, liftWhereShadowHasDropped, 1],
    [atRest, depth.lifted, depth.lifted],
  );
  if (reduce) return { boxShadow: boxShadowOf, transform: [{ rotate: `${turn}deg` }] };
  return {
    boxShadow: boxShadowOf,
    transform: [
      { translateY: lift.interpolate({ inputRange: [0, 1], outputRange: [0, -hold.raise] }) },
      {
        rotate: lift.interpolate({
          inputRange: [0, 1],
          outputRange: [`${turn}deg`, `${hold.turn}deg`],
        }),
      },
      { scale: lift.interpolate({ inputRange: [0, 1], outputRange: [1, hold.scale] }) },
    ],
  };
}
