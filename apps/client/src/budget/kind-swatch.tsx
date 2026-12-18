import type { BudgetKindName } from "@foyer/shared";
import { StyleSheet, View } from "react-native";
import { Hatching } from "../design/pictures";
import { clipped } from "../design/styles";
import { budgetKindColours, budgetText, lines, seeThrough } from "../design/tokens";

/** A small square of a kind of budget item's shading, in its colour, as the list's headings and
 *  the breakdown show it, `size` points square, faint and outlined in dashes for what a draft takes
 *  `out`. Screen readers skip it. */
export function KindSwatch({
  kind,
  out = false,
  size = budgetText.kind.swatch,
}: {
  kind: BudgetKindName;
  out?: boolean;
  size?: number;
}) {
  const { corner, apart } = budgetText.kind;
  const { shading, outline } = out ? budgetText.kind.out : budgetText.kind;
  const swatch = size;
  const colour = budgetKindColours[kind];
  const pencil = seeThrough(colour, shading);
  return (
    <View
      aria-hidden
      style={[styles.swatch, { width: swatch, height: swatch, borderRadius: corner }]}
    >
      <Hatching
        width={swatch}
        height={swatch}
        apart={apart}
        stroke={lines.hairline}
        colour={pencil}
        faded={pencil}
        seed={kind}
      />
      <View
        style={[
          styles.outline,
          {
            borderRadius: corner,
            borderWidth: lines.hairline,
            borderColor: seeThrough(colour, outline),
            borderStyle: out ? "dashed" : "solid",
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  swatch: { ...clipped },
  outline: { ...StyleSheet.absoluteFill },
});
