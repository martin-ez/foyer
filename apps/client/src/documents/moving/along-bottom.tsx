import type { ReactNode } from "react";
import { StyleSheet } from "react-native";
import { Entering } from "../design/entering";
import { track } from "../design/moved-look";
import { paces } from "../design/tokens";

const rising = { translateY: track(12, 0), opacity: track(0, 1) };

/** Something along the bottom of the screen, which rises into place as it comes. */
export function AlongBottom({ children }: { children: ReactNode }) {
  return (
    <Entering look={rising} pace={paces.message} style={styles.along}>
      {children}
    </Entering>
  );
}

const styles = StyleSheet.create({
  along: { position: "absolute", left: 0, right: 0, bottom: 0 },
});
