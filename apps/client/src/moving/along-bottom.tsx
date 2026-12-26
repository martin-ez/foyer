import { type ReactNode, type Ref, use, useImperativeHandle, useRef } from "react";
import { type HostInstance, type Role, StyleSheet, View } from "react-native";
import type { Hue } from "../design/colours";
import { stylesFrom, useDesign } from "../design/design";
import { Entering } from "../design/entering";
import { track } from "../design/moved-look";
import { paces } from "../design/tokens";
import { useCovers } from "../frame/covered";
import { ColumnsContext, OverPage } from "../frame/over-page";

const rising = { translateY: track(12, 0), opacity: track(0, 1) };

/** Something along the bottom of the screen, or on a wide one, of the page `page`. It rises into
 *  place as it comes. */
export function AlongBottom({ page, children }: { page: string; children: ReactNode }) {
  const isBeside = use(ColumnsContext) !== null;
  const { beside, edges } = useDesign();
  const inset = beside.aroundFoot;
  const place = isBeside
    ? { left: inset, right: inset, top: inset, bottom: inset }
    : { left: 0, right: 0, top: edges.top, bottom: 0 };
  const along = (
    <Entering look={rising} pace={paces.message} style={[styles.along, place]}>
      {children}
    </Entering>
  );
  return isBeside ? <OverPage id={page}>{along}</OverPage> : along;
}

/** What's done with rows of a page, on the colour of the page's space. */
export function Bar({
  ref,
  role,
  label,
  hue,
  children,
}: {
  ref?: Ref<HostInstance>;
  role: Role;
  label: string;
  hue: Hue;
  children: ReactNode;
}) {
  const isBeside = use(ColumnsContext) !== null;
  const { colours, beside, spacing, edges } = useDesign();
  const barStyles = useStyles();
  const bar = useRef<HostInstance>(null);
  useImperativeHandle(ref, () => bar.current as HostInstance);
  useCovers(bar, isBeside ? beside.bottom + beside.aroundFoot : 0);
  const { panel, panelEdge } = colours.hues[hue];
  return (
    <View
      ref={bar}
      role={role}
      aria-label={label}
      style={[
        barStyles.bar,
        isBeside && barStyles.floats,
        { backgroundColor: panel, borderColor: panelEdge },
        { paddingBottom: spacing.close + (isBeside ? 0 : edges.bottom) },
      ]}
    >
      <View style={barStyles.inside}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  along: { position: "absolute", justifyContent: "flex-end", pointerEvents: "box-none" },
});

const useStyles = stylesFrom(({ beside, grow, lines, radii }) => ({
  bar: {
    flexShrink: 1,
    minHeight: 0,
    borderTopWidth: lines.hair,
    borderTopLeftRadius: radii.card,
    borderTopRightRadius: radii.card,
    paddingTop: grow(4),
    paddingHorizontal: grow(8),
  },
  floats: { width: "100%", maxWidth: beside.footBar, alignSelf: "center" },
  inside: {
    flexShrink: 1,
    minHeight: 0,
    width: "100%",
    maxWidth: beside.footBar,
    alignSelf: "center",
  },
}));
