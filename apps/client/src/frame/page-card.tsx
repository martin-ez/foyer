import { type ReactNode, use, useLayoutEffect, useRef } from "react";
import {
  type HostInstance,
  Pressable,
  type Role,
  type StyleProp,
  StyleSheet,
  View,
  type ViewProps,
  type ViewStyle,
} from "react-native";
import { Card } from "../design/card";
import { type Design, OwnDesign, useDesign } from "../design/design";
import { Entering } from "../design/entering";
import { useFocusWhile } from "../design/focus";
import { track } from "../design/moved-look";
import { paces } from "../design/tokens";
import { useColumn } from "./column";
import { PageTrailContext } from "./frame-context";
import { useOpenThing } from "./open-things";
import { OverPage } from "./over-page";
import { Store, useStore } from "./store";
import { lastOf } from "./trail";

type CardProps = {
  role: Role;
  label: string;
  /** Opens it at the foot of the screen instead of under the bar. */
  atFoot?: boolean;
  style: StyleProp<ViewStyle>;
  onClose: () => void;
  children: ReactNode;
};

type Open = { card: ReactNode; page: string | null; design: Design; onClose: () => void };

const open = new Store<Open | null>(null);

/** A card that opens under the bar or at the foot of the screen, over the page and the button that
 *  adds, where `style` puts it to the sides. On a wide screen that's over the column it's from. It
 *  closes with a tap beside it, with Back and with Escape. */
export function PageCard(props: CardProps) {
  const design = useDesign();
  const { id } = lastOf(use(PageTrailContext));
  const page = useColumn() ? id : null;
  const { onClose } = props;
  useLayoutEffect(() => open.set({ card: <OpenCard {...props} />, page, design, onClose }));
  useLayoutEffect(() => () => open.set(null), []);
  return null;
}

/** Where cards open: those of a column over it, `onPages`, and the others over the whole screen. */
export function PageCards({ onPages }: { onPages: boolean }) {
  const { card, page, design } = useStore(open) ?? {};
  if (!design || page === undefined || onPages !== (page !== null)) return null;
  const drawn = <OwnDesign design={design}>{card}</OwnDesign>;
  return page === null ? drawn : <OverPage id={page}>{drawn}</OverPage>;
}

/** Props for what stands beside the columns, which close a card over a column as someone presses
 *  there, and leave the press to what's under it. */
export const closesColumnCard: ViewProps = {
  onStartShouldSetResponderCapture: () => {
    const card = open.get();
    if (card && card.page !== null) card.onClose();
    return false;
  },
};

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

const everywhere = -9999;

const styles = StyleSheet.create({
  beside: {
    position: "absolute",
    left: everywhere,
    right: everywhere,
    top: everywhere,
    bottom: everywhere,
    cursor: "auto",
  },
  card: { position: "absolute" },
});
