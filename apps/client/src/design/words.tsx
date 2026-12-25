import { createContext, type Ref, use } from "react";
import { type HostInstance, Text, type TextProps } from "react-native";
import type { Colours } from "./colours";
import { useDesign } from "./design";
import type { TextKind } from "./tokens";
import { onlySpoken } from "./views";

/** The colours words can take in place of their kind's own. */
export type Tone = Extract<
  keyof Colours,
  "ink" | "onInk" | "strong" | "label" | "faint" | "past" | "red" | "pencil"
>;

/** What screen readers say in place of the words of a kind that are drawn cut short. */
export const CutShortContext = createContext<{ kind: TextKind; whole: string } | null>(null);

/** Words set as their `kind` says, in `tone` in place of its colour when given one. They grow with
 *  the design, so the system never grows them again. */
export function Words({
  kind,
  tone,
  style,
  ...rest
}: TextProps & { kind: TextKind; tone?: Tone; ref?: Ref<HostInstance> }) {
  const { text, colours } = useDesign();
  const cut = use(CutShortContext);
  const isCut = cut?.kind === kind;
  return (
    <>
      {isCut ? <Text style={onlySpoken}>{cut.whole}</Text> : null}
      <Text
        allowFontScaling={false}
        {...rest}
        {...(isCut ? { "aria-hidden": true } : {})}
        style={[text[kind], tone && { color: colours[tone] }, style]}
      />
    </>
  );
}
