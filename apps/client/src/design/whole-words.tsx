import {
  type ReactNode,
  type RefObject,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { type HostInstance, View, type ViewProps } from "react-native";
import { designWithNames, OwnDesign, useDesign } from "./design";
import { cutToFit, type Fit, fitOf, wholeLine, widestWord } from "./fitting";
import { elementOf } from "./moved-view";
import type { TextKind } from "./tokens";
import { CutShortContext, type Tone, Words } from "./words";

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
}: Omit<ViewProps, "children" | "onLayout"> &
  Omit<SetToFitProps, "fit"> & {
    /** How much of the room what's beside the name takes. */
    aside?: number;
  }) {
  const set = useDesign().text[kind];
  const room = useRef<HostInstance>(null);
  const { fit, look } = useFit(room, words, kind, aside);
  const lower = fit ? 1 - fit.size / Number(set.fontSize) : 0;
  const middle = (Number(set.lineHeight) * lower) / 2;
  return (
    <View ref={room} onLayout={look} {...rest} style={[fit && { marginTop: middle }, style]}>
      <SetToFit {...{ words, kind, fit, isTyped, isSaid }}>{children}</SetToFit>
    </View>
  );
}

/** Words that stay on one line: when it's too narrow for them, they're set in smaller letters, and
 *  then cut short. How wide the line is can't depend on what's in it. */
export function WordsOnLine({ words, kind, tone }: { words: string; kind: TextKind; tone?: Tone }) {
  const design = useDesign();
  const line = useRef<HostInstance>(null);
  const { fit, look } = useFitOnLine(line, [words], kind);
  return (
    <View ref={line} onLayout={look}>
      <OwnDesign design={fit ? designWithNames(design, kind, fit.size) : design}>
        <Words kind={kind} {...(tone ? { tone } : {})} numberOfLines={1}>
          {words}
        </Words>
      </OwnDesign>
    </View>
  );
}

/** How `words` are set for the widest of them to fit in `room`, beside what takes `aside` of it, or
 *  null while they do as they are. `look` measures the room again, for when its layout changes. How
 *  wide the room is can't depend on what's in it. */
export function useFit(
  room: RefObject<HostInstance | null>,
  words: string,
  kind: TextKind,
  aside = 0,
): { fit: Fit | null; look: () => void } {
  return useFitOf(room, useWidestWord(words, kind), kind, aside);
}

/** How each of `lines` is set to stay on one line in `room`, beside what takes `aside` of it, all in
 *  letters of one size, or null while they do as they are. */
export function useFitOnLine(
  room: RefObject<HostInstance | null>,
  lines: readonly string[],
  kind: TextKind,
  aside = 0,
): { fit: Fit | null; look: () => void } {
  const set = useDesign().text[kind];
  const all = lines.join("\n");
  const widest = useMemo(
    () => Math.max(...all.split("\n").map((line) => wholeLine(line, set))),
    [all, set],
  );
  return useFitOf(room, widest, kind, aside);
}

function useFitOf(
  room: RefObject<HostInstance | null>,
  widest: number,
  kind: TextKind,
  aside = 0,
): { fit: Fit | null; look: () => void } {
  const size = Number(useDesign().text[kind].fontSize);
  const [fit, setFit] = useState<Fit | null>(null);
  const look = useCallback(() => {
    if (!room.current) return;
    const next = fitOf(widest, size, elementOf(room.current).offsetWidth - aside);
    setFit((before) => (isSame(before, next) ? before : next));
  }, [room, widest, size, aside]);
  useLayoutEffect(look, [look]);
  return { fit, look };
}

type SetToFitProps = {
  words: string;
  kind: TextKind;
  fit: Fit | null;
  /** Whether a field lies over the name, which then is never cut, so the caret is among its letters. */
  isTyped?: boolean;
  /** Whether something else says all of it to screen readers. */
  isSaid?: boolean;
  /** Draws the name as `shown`, with anything beside it. */
  children: (shown: string) => ReactNode;
};

/** Words that are set as `fit` says, which `useFit` gives for the room they're in. */
export function SetToFit({
  words,
  kind,
  fit,
  isTyped = false,
  isSaid = false,
  children,
}: SetToFitProps) {
  const design = useDesign();
  const own = fit ? designWithNames(design, kind, fit.size) : design;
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
    <CutShortContext value={cut}>
      <OwnDesign design={own}>{children(shown)}</OwnDesign>
    </CutShortContext>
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
