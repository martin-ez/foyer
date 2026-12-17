import { useEffect, useState } from "react";
import { Animated, Platform, StyleSheet, Text } from "react-native";
import { moveAt, useReduceMotion } from "../design/motion";
import { initialStyle, stuck } from "../design/styles";
import { boxShadow, depth, type Pace, radii, sizes } from "../design/tokens";
import { pointInterval } from "../sync/live-lane";
import type { Marker } from "./presence";

const useNativeDriver = Platform.OS !== "web";

/** How what follows someone else's pointer, such as their marker, glides to each new position. */
export const glidePace: Pace = { duration: pointInterval, curve: "even" };

/** The others on a page, each as a marker in their colour: pointing, with its tip on their spot,
 *  gliding to each new one, or jumping there with Reduce Motion on; or waiting, round, until they first point. Drawn in the page's own
 *  coordinates, so a `PageSheet` holds them, at `level` among what stacks on the page. */
export function PresenceMarkers({
  markers,
  level = 0,
}: {
  markers: readonly Marker[];
  level?: number;
}) {
  return markers.map((marker) => (
    <PresenceMarker key={marker.memberId} marker={marker} level={level} />
  ));
}

function PresenceMarker({ marker, level }: { marker: Marker; level: number }) {
  const { x, y } = marker.at;
  const [position] = useState(() => new Animated.ValueXY({ x, y }));
  const reduce = useReduceMotion();
  useEffect(() => {
    if (reduce) {
      position.setValue({ x, y });
      return;
    }
    const glide = moveAt(position, { x, y }, glidePace, useNativeDriver);
    glide.start();
    return () => glide.stop();
  }, [position, x, y, reduce]);
  const look = marker.pointing ? "pointing" : "waiting";

  return (
    <Animated.View
      accessible
      accessibilityLabel={`${marker.name || "Someone"} is on this page`}
      style={[
        styles.marker,
        styles[look],
        {
          backgroundColor: marker.colour,
          transform: position.getTranslateTransform(),
          zIndex: level,
        },
      ]}
    >
      <Text style={initialStyle(look)}>{marker.initial}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  marker: {
    position: "absolute",
    left: 0,
    top: 0,
    borderRadius: radii.round,
    alignItems: "center",
    justifyContent: "center",
    pointerEvents: "none",
  },
  pointing: {
    width: sizes.person.pointing.width,
    height: sizes.person.pointing.width,
    borderTopLeftRadius: radii.sticker,
    boxShadow: boxShadow(depth.pointing),
  },
  waiting: {
    width: sizes.person.waiting.width,
    height: sizes.person.waiting.width,
    ...stuck,
  },
});
