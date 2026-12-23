import { type ReactNode, useLayoutEffect, useRef } from "react";
import {
  type HostInstance,
  Pressable,
  type Role,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native";
import { Card } from "../design/card";
import { useDesign } from "../design/design";
import { Entering } from "../design/entering";
import { useFocusWhile } from "../design/focus";
import { track } from "../design/moved-look";
import { paces } from "../design/tokens";
import { useOpenThing } from "./open-things";
import { Store, useStore } from "./store";

type CardProps = {
  role: Role;
  label: string;
  /** Opens it at the foot of the screen instead of under the bar. */
  atFoot?: boolean;
  style: StyleProp<ViewStyle>;
  onClose: () => void;
  children: ReactNode;
};

const open = new Store<ReactNode>(null);

/** A card that opens under the bar or at the foot of the screen, over the page and the button that
 *  adds, where `style` puts it to the sides. It closes with a tap beside it, with Back and with
 *  Escape. */
export function PageCard(props: CardProps) {
  useLayoutEffect(() => open.set(<OpenCard {...props} />));
  useLayoutEffect(() => () => open.set(null), []);
  return null;
}

/** Where cards open. */
export function PageCards() {
  return useStore(open);
}

const overBar = 4;
const shown = { opacity: track(0, 1) };

function OpenCard({ role, label, atFoot = false, style, onClose, children }: CardProps) {
  const { edges, sizes, spacing } = useDesign();
  const card = useRef<HostInstance>(null);
  useFocusWhile(card);
  useOpenThing("layer", true, onClose);
  const place = atFoot
    ? { bottom: edges.bottom - spacing.close }
    : { top: edges.top + sizes.bar - overBar };
  return (
    <Entering look={shown} pace={paces.small} style={StyleSheet.absoluteFill}>
      <View style={StyleSheet.absoluteFill}>
        <Pressable aria-hidden tabIndex={-1} onPress={onClose} style={styles.beside} />
        <Card
          ref={card}
          role={role}
          aria-label={label}
          tabIndex={-1}
          style={[styles.card, place, style]}
        >
          {children}
        </Card>
      </View>
    </Entering>
  );
}

const styles = StyleSheet.create({
  beside: { ...StyleSheet.absoluteFill, cursor: "auto" },
  card: { position: "absolute" },
});
