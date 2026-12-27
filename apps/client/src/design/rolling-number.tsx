import { useLayoutEffect, useRef } from "react";
import { View } from "react-native";
import { useDesign } from "./design";
import { Motion } from "./motion";
import { track } from "./moved-look";
import { MovedView } from "./moved-view";
import { paces, type TextKind } from "./tokens";
import { clipped } from "./views";
import { Words } from "./words";

/** A number that rolls up into its place each time it goes up. */
export function RollingNumber({ number, kind }: { number: number; kind: TextKind }) {
  const { text } = useDesign();
  const rolled = useRef<Motion>(null);
  rolled.current ??= new Motion(1);
  const before = useRef(number);
  useLayoutEffect(() => {
    const isUp = number > before.current;
    before.current = number;
    if (!isUp) return;
    rolled.current?.set(0);
    rolled.current?.to(1, paces.habit);
  }, [number]);
  const look = { translateY: track(Number(text[kind].lineHeight), 0) };
  return (
    <View style={clipped}>
      <MovedView motion={rolled.current} look={look}>
        <Words kind={kind}>{number}</Words>
      </MovedView>
    </View>
  );
}
