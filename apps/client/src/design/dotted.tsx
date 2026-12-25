import { Children, type ReactNode, type Ref } from "react";
import { type HostInstance, type TextProps, View, type ViewProps } from "react-native";
import { stylesFrom, useDesign } from "./design";
import type { TextKind } from "./tokens";
import { sidesClipped } from "./views";
import { type Tone, Words } from "./words";

/** Pieces of a line with a dot between each two, such as "10:00 · every year", with `room` more
 *  around it than its spaces. One that doesn't fit starts the next line, and the dot before it goes
 *  out of sight there, though screen readers still read it. */
export function Dotted({
  kind,
  tone,
  style,
  room = 0,
  children,
  ...line
}: {
  kind: Extract<TextKind, "detail" | "facts" | "besideHeading" | "underTitle">;
  tone?: Tone;
  style?: TextProps["style"];
  room?: number;
  children: ReactNode;
  ref?: Ref<HostInstance>;
  onLayout?: ViewProps["onLayout"];
}) {
  const { text } = useDesign();
  const styles = useStyles();
  const words = { kind, style, ...(tone ? { tone } : {}) };
  const pieces = Children.toArray(children).filter((piece) => piece !== "");
  return (
    <View
      {...line}
      style={[styles.line, { columnGap: (text[kind].fontSize ?? 0) * dotWidth + room }]}
    >
      {Children.map(pieces, (piece, index) => (
        <View style={styles.piece}>
          {index > 0 ? (
            <Words {...words} style={[style, styles.dot, { marginRight: room / 2 }]}>
              {" · "}
            </Words>
          ) : null}
          {typeof piece === "string" ? <Words {...words}>{piece}</Words> : piece}
        </View>
      ))}
    </View>
  );
}

const inGabarito = { space: 0.26, dot: 0.269 };
const dotWidth = inGabarito.space * 2 + inGabarito.dot;

const useStyles = stylesFrom(() => ({
  line: { flexShrink: 1, flexDirection: "row", flexWrap: "wrap", ...sidesClipped },
  piece: { maxWidth: "100%" },
  dot: { position: "absolute", top: 0, right: "100%", whiteSpace: "pre" } as object,
}));
