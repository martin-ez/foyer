import { type ReactNode, useLayoutEffect, useMemo, useRef, useState } from "react";
import { type HostInstance, View, type ViewProps } from "react-native";
import { designWithNames, OwnDesign, useDesign } from "./design";
import { cutToFit, type Fit, fitOf, widestWord } from "./fitting";
import { elementOf } from "./moved-view";
import type { TextKind } from "./tokens";
import { CutShortContext } from "./words";

/** The room of a name that breaks only between words: when its widest word doesn't fit, `children`
 *  draws it in smaller letters, and then cut short, while screen readers still say all of it. How
 *  wide the room is can't depend on what's in it. */
export function WholeWords({
  words,
  kind,
  isTyped = false,
  isSaid = false,
  aside = 0,
  style,
  children,
  ...rest
}: Omit<ViewProps, "children" | "onLayout"> & {
  words: string;
  kind: TextKind;
  /** Whether a field lies over the name, which then is never cut, so the caret is among its letters. */
  isTyped?: boolean;
  /** Whether something else says all of it to screen readers. */
  isSaid?: boolean;
  /** How much of the room what's beside the name takes. */
  aside?: number;
  /** Draws the name as `shown`, with anything beside it. */
  children: (shown: string) => ReactNode;
}) {
  const design = useDesign();
  const set = design.text[kind];
  const size = Number(set.fontSize);
  const widest = useWidestWord(words, kind);
  const view = useRef<HostInstance>(null);
  const [fit, setFit] = useState<Fit | null>(null);
  const look = () => {
    if (!view.current) return;
    const next = fitOf(widest, size, elementOf(view.current).offsetWidth - aside);
    setFit((before) => (isSame(before, next) ? before : next));
  };
  useLayoutEffect(look, [widest, size, aside]);
  const own = fit ? designWithNames(design, kind, fit.size) : design;
  const middle = (Number(set.lineHeight) - Number(own.text[kind].lineHeight)) / 2;
  const within = isTyped ? null : (fit?.within ?? null);
  const shown = useMemo(
    () => (within === null ? words : cutToFit(words, own.text[kind], within)),
    [words, own, kind, within],
  );
  const cut = useMemo(
    () => (shown === words || isSaid ? null : { kind, whole: words }),
    [shown, words, isSaid, kind],
  );
  return (
    <View ref={view} onLayout={look} {...rest} style={[fit && { marginTop: middle }, style]}>
      <CutShortContext value={cut}>
        <OwnDesign design={own}>{children(shown)}</OwnDesign>
      </CutShortContext>
    </View>
  );
}

/** How much room the widest word of `words` needs in letters of `kind`, for what's beside a name to
 *  leave it that much. */
export function useWidestWord(words: string, kind: TextKind): number {
  const set = useDesign().text[kind];
  return useMemo(() => widestWord(words, set), [words, set]);
}

function isSame(one: Fit | null, other: Fit | null): boolean {
  return one?.size === other?.size && one?.within === other?.within;
}
