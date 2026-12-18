import type { ReactNode } from "react";
import { Animated, type StyleProp, type ViewStyle } from "react-native";
import { moveAt } from "./motion";
import type { MovedLook, Track } from "./moved-look";
import { holdMoving } from "./stillness";
import type { Pace } from "./tokens";

/** A value that moves the views bound to it, as `MovedView` binds them. On the iPad, its moves run on
 *  the native driver, off the JavaScript thread. */
export class Motion {
  readonly animated: Animated.Value;

  constructor(value: number) {
    this.animated = new Animated.Value(value);
  }

  /** Puts the value at `value` at once, stopping a move that's running. */
  set(value: number) {
    this.animated.stopAnimation();
    this.animated.setValue(value);
  }

  /** Stops a move that's running where it has got to. Its `then` hears it didn't finish. */
  stop() {
    this.animated.stopAnimation();
  }

  /** Moves the value to `to` at `pace`, then calls `then`, as `Animated`'s moves do. */
  to(to: number, pace: Pace, then?: (result: { finished: boolean }) => void) {
    const moving = holdMoving();
    moveAt(this.animated, to, pace, true).start((result) => {
      moving();
      then?.(result);
    });
  }
}

/** A view that `motion` moves as `look` says. Its own `style` lays it out but never moves it: it
 *  takes no transform or opacity. */
export function MovedView({
  motion,
  look,
  style,
  children,
}: {
  motion: Motion;
  look: MovedLook;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const follow = (track: Track) =>
    motion.animated.interpolate({ inputRange: [...track.at], outputRange: [...track.is] });
  const { translateX, translateY, scale, scaleX, scaleY, opacity } = look;
  const transform = [
    ...(translateX ? [{ translateX: follow(translateX) }] : []),
    ...(translateY ? [{ translateY: follow(translateY) }] : []),
    ...(scale ? [{ scale: follow(scale) }] : []),
    ...(scaleX ? [{ scaleX: follow(scaleX) }] : []),
    ...(scaleY ? [{ scaleY: follow(scaleY) }] : []),
  ];
  return (
    <Animated.View style={[style, { transform, ...(opacity ? { opacity: follow(opacity) } : {}) }]}>
      {children}
    </Animated.View>
  );
}
