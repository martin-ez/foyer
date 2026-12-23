import type { Ref } from "react";
import { type HostInstance, Text, type TextProps } from "react-native";
import type { Colours } from "./colours";
import { useDesign } from "./design";
import type { TextKind } from "./tokens";

/** The colours words can take in place of their kind's own. */
export type Tone = Extract<
  keyof Colours,
  "ink" | "onInk" | "strong" | "label" | "faint" | "past" | "red" | "pencil"
>;

/** Words set as their `kind` says, in `tone` in place of its colour when given one. They grow with
 *  the design, so the system never grows them again. */
export function Words({
  kind,
  tone,
  style,
  ...rest
}: TextProps & { kind: TextKind; tone?: Tone; ref?: Ref<HostInstance> }) {
  const { text, colours } = useDesign();
  return (
    <Text
      allowFontScaling={false}
      {...rest}
      style={[text[kind], tone && { color: colours[tone] }, style]}
    />
  );
}
