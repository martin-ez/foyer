import { type ReactNode, useEffect, useState } from "react";
import { Animated, Platform, StyleSheet, View } from "react-native";
import { colours } from "../design/tokens";
import { moveEasing, moveMilliseconds } from "./cards-move";
import { KeptWhileHidden } from "./in-front";

const useNativeDriver = Platform.OS !== "web";

type Stage = "down" | "rising" | "up" | "falling";

/** A layer, `children`, such as a space's notebook on a phone, that rises over the view `under` it
 *  while `open` and goes back down when it isn't. Each shows only while it can be seen, keeping
 *  its state while hidden. */
export function RisingLayer({
  open,
  under,
  children,
}: {
  open: boolean;
  under: ReactNode;
  children: ReactNode;
}) {
  const [stage, setStage] = useState<Stage>(open ? "up" : "down");
  const [wasOpen, setWasOpen] = useState(open);
  const [height, setHeight] = useState(0);
  const [progress] = useState(() => new Animated.Value(open ? 1 : 0));
  if (open !== wasOpen) {
    setWasOpen(open);
    setStage(open ? "rising" : "falling");
  }
  useEffect(() => {
    if (stage !== "rising" && stage !== "falling") return;
    const toValue = stage === "rising" ? 1 : 0;
    const move = Animated.timing(progress, {
      toValue,
      duration: moveMilliseconds,
      easing: moveEasing,
      useNativeDriver,
    });
    move.start(({ finished }) => {
      if (finished) setStage(toValue === 1 ? "up" : "down");
    });
    return () => move.stop();
  }, [stage, progress]);
  const rising = stage === "rising" || stage === "up";
  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [height, 0] });

  return (
    <View style={styles.fill} onLayout={({ nativeEvent }) => setHeight(nativeEvent.layout.height)}>
      <KeptWhileHidden shown={stage !== "up"}>
        <View
          style={styles.fill}
          aria-hidden={rising}
          pointerEvents={stage === "down" ? undefined : "none"}
        >
          {under}
        </View>
      </KeptWhileHidden>
      <View style={[styles.over, stage === "down" ? styles.away : null]}>
        <KeptWhileHidden shown={stage !== "down"}>
          <Animated.View
            style={[styles.fill, styles.paper, { transform: [{ translateY }] }]}
            aria-hidden={!rising}
            pointerEvents={stage === "up" ? undefined : "none"}
          >
            {children}
          </Animated.View>
        </KeptWhileHidden>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  over: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
  away: { display: "none" },
  paper: { backgroundColor: colours.surface },
});
