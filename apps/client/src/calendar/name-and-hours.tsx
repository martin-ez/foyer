import { type ReactNode, useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { type HostInstance, View } from "react-native";
import { designWithNames, OwnDesign, stylesFrom, useDesign } from "../design/design";
import { widthLaidOut } from "../design/laid-out";
import { elementOf } from "../design/moved-view";
import { type Tone, Words } from "../design/words";
import { isSame } from "../household/household-context";
import { type InBlock, shownInBlock } from "./block-room";

/** What's in front of the name of something at an hour, and how wide and tall it is, in points. */
export type BlockMark = { drawn: ReactNode; wide: number; tall: number };

/** The name and the hours of something at an hour, on the whole lines its block has room for: a name
 *  with more of them ends in "…", and hours without room are left out. Something else says all of it
 *  to screen readers. */
export function NameAndHours({
  name,
  kind,
  hours,
  hoursTone,
  height,
  mark = null,
  most = Number.POSITIVE_INFINITY,
  children,
}: {
  name: string;
  kind: "atHour" | "onlyShown";
  hours: string;
  hoursTone?: Tone;
  /** How tall the block is, or null while it grows with a name someone types. */
  height: number | null;
  mark?: BlockMark | null;
  /** The most lines the name takes, however tall the block is. */
  most?: number;
  /** Draws the name as `shown`, on `most` lines at most. */
  children: (shown: string, most: number | undefined) => ReactNode;
}) {
  const design = useDesign();
  const { lines, sizes, spacing, text } = design;
  const styles = useStyles();
  const view = useRef<HostInstance>(null);
  const [room, setRoom] = useState(Number.POSITIVE_INFINITY);
  const isShort = height !== null && height < sizes.shortBlock;
  const above = (isShort ? spacing.aboveShortBlock : spacing.aboveBlock) - lines.hair;
  const between = spacing.close;
  const markTall = mark?.tall ?? 0;
  const block = useMemo<InBlock>(
    () => ({
      name,
      hours,
      set: { name: text[kind], hours: text.hours },
      tall: height === null ? null : height - 2 * lines.hair,
      above,
      isShort,
      between,
      mark: markTall,
      most,
    }),
    [name, hours, text, kind, height, lines, above, isShort, between, markTall, most],
  );
  const aside = 2 * (spacing.besideBlock - lines.hair) + (mark ? mark.wide + between : 0);
  const inAnyRoom = useMemo(() => shownInBlock(block, Number.POSITIVE_INFINITY), [block]);
  const look = useCallback(() => {
    if (!view.current) return;
    const next = widthLaidOut(elementOf(view.current)) - aside;
    const showsAll = next <= 0 || isSame(shownInBlock(block, next), inAnyRoom);
    setRoom(showsAll ? Number.POSITIVE_INFINITY : next);
  }, [block, inAnyRoom, aside]);
  useLayoutEffect(look, [look]);
  const shown = useMemo(
    () => (room === Number.POSITIVE_INFINITY ? inAnyRoom : shownInBlock(block, room)),
    [block, inAnyRoom, room],
  );
  const isUsual = shown.size === Number(text[kind].fontSize);
  return (
    <View
      ref={view}
      onLayout={look}
      style={[styles.flow, isShort && styles.short, { paddingTop: shown.above }]}
    >
      <View style={[styles.words, !isShort && styles.wide]}>
        {mark?.drawn}
        <View style={[height === null ? styles.typed : styles.name, { marginTop: shown.lower }]}>
          <OwnDesign design={isUsual ? design : designWithNames(design, kind, shown.size)}>
            {children(shown.name, shown.most ?? undefined)}
          </OwnDesign>
        </View>
      </View>
      {shown.hasHours ? (
        <Words
          kind="hours"
          aria-hidden
          numberOfLines={1}
          {...(hoursTone ? { tone: hoursTone } : {})}
          style={styles.hours}
        >
          {hours}
        </Words>
      ) : null}
    </View>
  );
}

const useStyles = stylesFrom(({ lines, spacing }) => ({
  flow: {
    paddingHorizontal: spacing.besideBlock - lines.hair,
    paddingBottom: spacing.aboveBlock - lines.hair,
    pointerEvents: "box-none",
  },
  short: {
    flexDirection: "row",
    flexWrap: "wrap",
    columnGap: spacing.close,
    paddingBottom: 0,
  },
  words: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.close,
    maxWidth: "100%",
    minWidth: 0,
    pointerEvents: "box-none",
  },
  wide: { width: "100%" },
  name: { flexShrink: 1, minWidth: 0, pointerEvents: "none" },
  typed: { flex: 1, minWidth: 0 },
  hours: { pointerEvents: "none" },
}));
