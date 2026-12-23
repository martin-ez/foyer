import { type CSSProperties, useEffect, useRef } from "react";
import { View } from "react-native";
import { stylesFrom, useDesign } from "./design";
import { Words } from "./words";

/** Something set by sliding a knob from `least` to `most`, in steps, with what it's called beside
 *  it and what each end means under it. `onSlide` follows the knob, and `onSet` is told once it's
 *  let go, or moved with a key. */
export function Slider({
  name,
  ends,
  value,
  least,
  most,
  step,
  onSlide,
  onSet,
}: {
  name: string;
  ends: readonly [least: string, most: string];
  value: number;
  least: number;
  most: number;
  step: number;
  onSlide: (value: number) => void;
  onSet: (value: number) => void;
}) {
  const { colours, sizes } = useDesign();
  const styles = useStyles();
  const input = useRef<HTMLInputElement>(null);
  const told = useRef(onSet);
  told.current = onSet;
  useEffect(() => {
    const slider = input.current;
    const set = () => slider && told.current(Number(slider.value));
    slider?.addEventListener("change", set);
    return () => slider?.removeEventListener("change", set);
  }, []);
  const look = {
    "--knob": `${sizes.knob}px`,
    "--groove": `${sizes.groove}px`,
    "--filled": (value - least) / (most - least),
    "--fill": colours.ink,
    "--empty": colours.groove,
  } as CSSProperties;
  return (
    <View style={styles.slider}>
      <Words kind="item" aria-hidden style={styles.name}>
        {name}
      </Words>
      <View style={styles.sliding}>
        <input
          ref={input}
          type="range"
          aria-label={name}
          aria-valuetext={`${Math.round(((value - least) / (most - least)) * 100)}%, from ${ends[0]} to ${ends[1]}`}
          min={least}
          max={most}
          step={step}
          value={value}
          onChange={(event) => onSlide(Number(event.target.value))}
          style={look}
        />
        <View aria-hidden style={styles.ends}>
          <Words kind="detail">{ends[0]}</Words>
          <Words kind="detail">{ends[1]}</Words>
        </View>
      </View>
    </View>
  );
}

const useStyles = stylesFrom(({ grow, sizes, spacing }) => ({
  slider: { flexDirection: "row", gap: spacing.mark },
  name: { width: grow(76), lineHeight: sizes.person },
  sliding: { flex: 1, minWidth: 0 },
  ends: { flexDirection: "row", justifyContent: "space-between", marginTop: -spacing.close },
}));
