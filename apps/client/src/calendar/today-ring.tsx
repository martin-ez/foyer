import { useEffect, useLayoutEffect, useState } from "react";
import { Animated, StyleSheet, View } from "react-native";
import { moveAt } from "../design/motion";
import { HandRing } from "../design/pictures";
import { colours, paces } from "../design/tokens";
import { dayBefore, useToday } from "../shell/today";

const looked = new Set<string>();

/** The day before today while `place`, such as the Calendar's month, has its first look at today,
 *  once it's shown on today, `shownOn`, since Foyer moved on to a new day: there, the day before's
 *  ring fades and today's is drawn, once. Null once it has looked, or when Foyer hasn't moved on. */
export function useFirstLook(place: string, shownOn: string | null): string | null {
  const today = useToday();
  const shown = shownOn === today;
  const before = dayBefore();
  const key = `${today} ${place}`;
  const fresh = before !== null && !looked.has(key);
  const [look, setLook] = useState<{ key: string; before: string } | null>(null);
  useEffect(() => {
    if (!shown || !fresh || before === null) return;
    looked.add(key);
    setLook({ key, before });
  }, [shown, fresh, key, before]);
  if (look?.key === key) return look.before;
  return shown && fresh ? before : null;
}

/** The ring drawn by hand around today's date, `width` by `height` points and `stroke` wide, laid
 *  over the middle of what holds it. With `drawing`, it's drawn as a hand draws it, once the ring
 *  around the day before has faded. */
export function TodayRing({
  width,
  height = width,
  stroke,
  drawing = false,
}: {
  width: number;
  height?: number;
  stroke: number;
  drawing?: boolean;
}) {
  const [drawn] = useState(() => new Animated.Value(drawing ? 0 : 1));
  useLayoutEffect(() => {
    if (!drawing) return;
    drawn.setValue(0);
    const draws = Animated.sequence([
      Animated.delay(paces.fade.duration),
      moveAt(drawn, 1, paces.ink, false),
    ]);
    draws.start();
    return () => draws.stop();
  }, [drawing, drawn]);
  return (
    <View aria-hidden style={styles.middle}>
      <View style={{ width, height }}>
        <HandRing
          width={width}
          height={height}
          stroke={stroke}
          colour={colours.red}
          drawn={drawn}
        />
      </View>
    </View>
  );
}

/** The ring around the day before today, fading away on the first look at a new day, as
 *  `TodayRing` lays it. */
export function FadingRing({
  width,
  height = width,
  stroke,
}: {
  width: number;
  height?: number;
  stroke: number;
}) {
  const [shown] = useState(() => new Animated.Value(1));
  useEffect(() => {
    const fades = moveAt(shown, 0, paces.fade, false);
    fades.start();
    return () => fades.stop();
  }, [shown]);
  return (
    <Animated.View aria-hidden style={[styles.middle, { opacity: shown }]}>
      <View style={{ width, height }}>
        <HandRing width={width} height={height} stroke={stroke} colour={colours.red} />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  middle: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    overflow: "visible",
    pointerEvents: "none",
  },
});
