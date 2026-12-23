import { View } from "react-native";
import { stylesFrom } from "./design";
import { Knob } from "./knob";
import type { Sliding } from "./sliding";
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
}: Omit<Sliding, "says"> & { ends: readonly [least: string, most: string] }) {
  const styles = useStyles();
  return (
    <View style={styles.slider}>
      <Words kind="item" aria-hidden style={styles.name}>
        {name}
      </Words>
      <View style={styles.sliding}>
        <Knob
          name={name}
          says={`${Math.round(((value - least) / (most - least)) * 100)}%, from ${ends[0]} to ${ends[1]}`}
          value={value}
          least={least}
          most={most}
          step={step}
          onSlide={onSlide}
          onSet={onSet}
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
