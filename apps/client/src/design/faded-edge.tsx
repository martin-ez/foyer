import { StyleSheet, View } from "react-native";

/** Fades what scrolls to the sides under it into `colour`, as `#RRGGBB`, along the left edge of the
 *  view it's in. */
export function FadedEdge({ colour, width }: { colour: string; width: number }) {
  const backgroundImage = `linear-gradient(90deg, ${colour}, ${colour}00)`;
  return <View aria-hidden style={[styles.over, { width, backgroundImage }]} />;
}

const styles = StyleSheet.create({
  over: { position: "absolute", left: 0, top: 0, bottom: 0, pointerEvents: "none" },
});
