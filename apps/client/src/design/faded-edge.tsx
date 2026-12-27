import { StyleSheet, View } from "react-native";

/** Fades what's under it into `colour`, as `#RRGGBB`, along a `side` of the view it's in. */
export function FadedEdge({
  colour,
  width,
  side = "left",
}: {
  colour: string;
  width: number;
  side?: "left" | "right";
}) {
  const backgroundImage = `linear-gradient(${side === "left" ? 90 : 270}deg, ${colour}, ${colour}00)`;
  return <View aria-hidden style={[styles.over, { [side]: 0, width, backgroundImage }]} />;
}

const styles = StyleSheet.create({
  over: { position: "absolute", top: 0, bottom: 0, pointerEvents: "none" },
});
