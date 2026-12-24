import { useRef, useState } from "react";
import { type GestureResponderEvent, View } from "react-native";
import { stylesFrom, useDesign } from "./design";
import { useFingerOn } from "./finger-on";
import type { Sliding } from "./sliding";

/** A knob in the groove it slides along. */
export function Knob({ name, says, value, least, most, step, onSlide, onSet }: Sliding) {
  const { sizes } = useDesign();
  const styles = useStyles();
  const [width, setWidth] = useState(0);
  const slides = Math.max(1, width - sizes.knob);
  const filled = (value - least) / (most - least);
  const from = useRef({ page: 0, value });
  const latest = useRef(value);
  latest.current = value;
  const finger = useFingerOn();
  const valueAt = (at: number) => {
    const steps = Math.round((Math.min(most, Math.max(least, at)) - least) / step);
    return Number((least + steps * step).toFixed(6));
  };
  const slideTo = (next: number) => {
    if (next === latest.current) return;
    latest.current = next;
    onSlide(next);
  };
  const take = ({ nativeEvent }: GestureResponderEvent) => {
    finger.landed();
    const at = least + ((nativeEvent.locationX - sizes.knob / 2) / slides) * (most - least);
    from.current = { page: nativeEvent.pageX, value: at };
    slideTo(valueAt(at));
  };
  const follow = ({ nativeEvent }: GestureResponderEvent) => {
    const by = ((nativeEvent.pageX - from.current.page) / slides) * (most - least);
    slideTo(valueAt(from.current.value + by));
  };
  const letGo = () => {
    finger.lifted();
    onSet(latest.current);
  };
  const stepBy = (by: number) => {
    slideTo(valueAt(value + by));
    onSet(latest.current);
  };
  return (
    <View
      accessible
      accessibilityRole="adjustable"
      aria-label={name}
      aria-valuetext={says}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={({ nativeEvent }) =>
        stepBy(nativeEvent.actionName === "increment" ? step : -step)
      }
      onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={take}
      onResponderMove={follow}
      onResponderRelease={letGo}
      onResponderTerminate={letGo}
      style={styles.sliding}
    >
      <View style={styles.inside}>
        <View style={styles.groove}>
          <View style={[styles.filled, { width: sizes.knob / 2 + slides * filled }]} />
        </View>
        <View style={[styles.knob, { left: slides * filled }]} />
      </View>
    </View>
  );
}

const height = 30;

const useStyles = stylesFrom(({ colours, sizes }) => ({
  sliding: { height },
  inside: { flex: 1, justifyContent: "center", pointerEvents: "none" },
  groove: {
    height: sizes.groove,
    borderRadius: sizes.groove,
    overflow: "hidden",
    backgroundColor: colours.groove,
  },
  filled: { height: sizes.groove, backgroundColor: colours.ink },
  knob: {
    position: "absolute",
    top: (height - sizes.knob) / 2,
    width: sizes.knob,
    height: sizes.knob,
    borderRadius: sizes.knob / 2,
    backgroundColor: colours.ink,
  },
}));
