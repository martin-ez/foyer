import { StyleSheet, View, type ViewStyle } from "react-native";
import { useDesign } from "./design";
import { watercolour } from "./tokens";

/** Lets the paint along the top of a page go over into `colour`, which the device draws above the
 *  page, so that no line shows between them. Draws nothing where the page itself goes on under what
 *  the device draws. */
export function MeetsAbove({ colour }: { colour: string }) {
  const { edges, grow } = useDesign();
  if (!edges.isPlainAbove) return null;
  const paler = (share: number) => `color-mix(in srgb, ${colour} ${share}%, transparent)`;
  const image = `linear-gradient(${colour}, ${paler(60)} 35%, ${paler(18)} 70%, ${paler(0)})`;
  const over = { height: grow(watercolour.meets), backgroundImage: image } as ViewStyle;
  return <View aria-hidden style={[styles.over, over]} />;
}

const styles = StyleSheet.create({
  over: { position: "absolute", left: 0, right: 0, top: 0, pointerEvents: "none" },
});
