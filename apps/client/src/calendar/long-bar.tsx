import { usualLength } from "@foyer/shared";
import { memo, type Ref } from "react";
import { type HostInstance, Pressable, StyleSheet, View } from "react-native";
import type { Hue } from "../design/colours";
import { stylesFrom, useDesign } from "../design/design";
import { OutsideArrow } from "../design/marks";
import { elementOf } from "../design/moved-view";
import { Hatching, onlyShown } from "../design/only-shown";
import { clipped, opensWithEnter } from "../design/views";
import { Words } from "../design/words";
import { useFrame } from "../frame/frame-context";
import { useIsOpened } from "../frame/parts";
import { dayInWeek } from "../household/date-words";
import { isSame, useHousehold, useRead } from "../household/household-context";
import { useIsOver } from "../household/use-is-over";
import { useEditor, useOn } from "../writing/editor-context";
import type { Paper } from "../writing/paper";
import { TypingField } from "../writing/typing-field";
import { useBlockParts } from "./block";
import type { Carrying } from "./carrying";
import type { EventLongFacts, LongFacts } from "./day-facts";
import { heldOnDays, isOverDays } from "./held-on-days";
import type { Lane } from "./month-layout";
import { useToneUntilOver } from "./tone-until-over";
import { holdableOf } from "./use-carrying";

/** Something new that someone draws over several days. */
export type NewLong = { place: "new"; hue: Hue; first: string; last: string };

/** What lasts several days, as the calendar draws it. */
export type Long = LongFacts | EventLongFacts | NewLong;

type BarProps = {
  /** Where it lies among the days, how many of those there are, and how far down it is. */
  lane: Lane;
  count: number;
  top: number;
  height: number;
  /** Whether the day it starts is in sight, for it to say when. */
  showsStart?: boolean;
  /** The `ref` of what it says. */
  words?: Ref<HostInstance>;
};

/** Something that lasts several days, as a bar across them. A tap opens its page, or for an event
 *  from another Google calendar, its card. One that's held moves, or ends on another day by its
 *  right end. */
export const LongBar = memo(function LongBar({
  long,
  paper,
  carrying,
  openEvent,
  onOpenEvent,
  ...at
}: BarProps & {
  long: Long;
  paper: Paper;
  carrying: Carrying;
  openEvent: string | null;
  onOpenEvent: (place: string) => void;
}) {
  if ("calendar" in long) {
    const isOpen = long.place === openEvent;
    return <EventBar long={long} {...at} isOpen={isOpen} onOpen={onOpenEvent} />;
  }
  if (!("id" in long)) return <NewBar long={long} {...at} />;
  return <OwnBar long={long} {...at} paper={paper} carrying={carrying} />;
}, isSame);

function OwnBar({
  long,
  paper,
  carrying,
  ...at
}: BarProps & { long: LongFacts; paper: Paper; carrying: Carrying }) {
  const { id, place, name, hue, parentId, starts, isToCome, overAt, tickedBy, spoken } = long;
  const editor = useEditor();
  const household = useHousehold();
  const { open: openPage, prepare } = useFrame();
  const { colours, grow } = useDesign();
  const styles = useStyles();
  const parts = useBlockParts(id, place);
  const isOpened = useIsOpened(id, place);
  const on = useOn({ paper, id, isTitle: false });
  const isNamed = on !== null && editor.isAtHour(id);
  const isHeld = useRead(heldOnDays, (held) => held?.thing?.place === place && isOverDays(held));
  const { lane, showsStart = !lane.goesOn.before } = at;
  const { own, block, blockEdge, paleBlock } = colours.hues[hue];
  const hasEnd = !isToCome && !lane.goesOn.after && !isNamed;
  const open = () => openPage(id, "listed", place);
  const press = (event: PointerEvent) => {
    const box = parts.row.current && elementOf(parts.row.current).getBoundingClientRect();
    const thing = holdableOf(household, long, { minutes: usualLength });
    const edge = event.pointerType === "mouse" ? endWide : endForFinger;
    const isEnd = hasEnd && box !== null && event.clientX > box.right - grow(edge);
    if (thing) carrying.press(event, thing, isEnd);
  };
  const says = isNamed ? on.text : name;
  const isOver = useIsOver(overAt) && !isNamed;
  const tone = isOver ? "past" : isToCome || tickedBy !== null ? "label" : "ink";
  const startsTone = isOver ? "past" : tickedBy !== null ? "label" : "strong";
  return (
    <View
      ref={parts.row}
      {...(isNamed
        ? {}
        : {
            onPointerDown: ({ nativeEvent }: { nativeEvent: unknown }) =>
              press(nativeEvent as PointerEvent),
          })}
      style={[
        useBarStyle(at),
        { borderColor: blockEdge, backgroundColor: isToCome || isOver ? paleBlock : block },
        (isOpened || isNamed) && [styles.open, { outlineColor: own }],
        isHeld && styles.held,
      ]}
    >
      {isNamed ? null : (
        <Pressable
          ref={parts.opens}
          role="link"
          aria-label={spoken}
          onPressIn={() => prepare(id, "listed")}
          onPress={open}
          {...opensWithEnter(open)}
          style={StyleSheet.absoluteFill}
        />
      )}
      <View ref={at.words ?? null} style={styles.inside}>
        <View style={[styles.words, isNamed && styles.typed]}>
          <Words
            ref={parts.name}
            kind="overDays"
            tone={says === "" ? "faint" : tone}
            numberOfLines={1}
            style={tickedBy !== null && styles.done}
          >
            {says || (isNamed ? "What is it?" : "No name")}
          </Words>
          {isNamed ? (
            <TypingField
              at={{ paper, id, parentId, isTitle: false }}
              shown={says}
              kind="overDays"
              label="Name"
            />
          ) : null}
        </View>
        {isHeld ? (
          <Words kind="hours" numberOfLines={1} style={styles.starts}>
            {dayInWeek(long.last)}
          </Words>
        ) : starts && showsStart && !isNamed ? (
          <Words kind="hours" tone={startsTone} numberOfLines={1} style={styles.starts}>
            {starts}
          </Words>
        ) : null}
      </View>
      {hasEnd ? <View aria-hidden style={styles.end} /> : null}
    </View>
  );
}

function EventBar({
  long: { place, name, spoken, starts, from, overAt },
  isOpen,
  onOpen,
  ...at
}: BarProps & { long: EventLongFacts; isOpen: boolean; onOpen: (place: string) => void }) {
  const { showsStart = !at.lane.goesOn.before } = at;
  const styles = useStyles();
  const tone = useToneUntilOver(overAt, "label");
  return (
    <Pressable
      role="button"
      aria-label={spoken}
      aria-expanded={isOpen}
      onPress={() => onOpen(place)}
      style={[useBarStyle(at, true), isOpen && [styles.open, styles.openElsewhere]]}
    >
      <Hatching />
      <View ref={at.words ?? null} style={styles.inside}>
        <OutsideArrow tone="label" />
        <Words kind="onlyShown" tone={tone} numberOfLines={1} style={styles.elsewhere}>
          {name || "No name"}
        </Words>
        <Words kind="hours" tone="label" numberOfLines={1} style={styles.starts}>
          {[showsStart ? starts : "", from].filter(Boolean).join(" · ")}
        </Words>
      </View>
    </Pressable>
  );
}

function NewBar({ long: { hue, last }, ...at }: BarProps & { long: NewLong }) {
  const { colours } = useDesign();
  const styles = useStyles();
  const { block, blockEdge } = colours.hues[hue];
  return (
    <View
      aria-hidden
      style={[
        useBarStyle(at),
        styles.held,
        { borderColor: blockEdge, backgroundColor: block, pointerEvents: "none" },
      ]}
    >
      <Words kind="overDays" numberOfLines={1}>
        New
      </Words>
      <Words kind="hours" numberOfLines={1} style={styles.starts}>
        {dayInWeek(last)}
      </Words>
    </View>
  );
}

/** How far a bar starts and ends from the edges of its days, in points at the usual size of text. */
export const fromEnds = 3;
const endWide = 11;
const endForFinger = 18;

function useBarStyle({ lane, count, top, height }: BarProps, isElsewhere = false) {
  const { grow } = useDesign();
  const styles = useStyles();
  const { before, after } = lane.goesOn;
  const [left, right] = [before ? 0 : grow(fromEnds), after ? 0 : grow(fromEnds)];
  return [
    styles.bar,
    clipped,
    isElsewhere && styles.barElsewhere,
    {
      left: `${(lane.from / count) * 100}%`,
      right: `${((count - 1 - lane.to) / count) * 100}%`,
      marginLeft: left,
      marginRight: right,
      top,
      height,
    } as const,
    before && styles.goesOnBefore,
    after && styles.goesOnAfter,
  ];
}

const outlined = { outlineStyle: "solid", outlineOffset: -1 } as const;

const useStyles = stylesFrom(({ colours, grow, lines, radii, spacing }) => ({
  bar: {
    position: "absolute",
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.close,
    paddingHorizontal: spacing.besideBlock,
    borderWidth: lines.hair,
    borderRadius: grow(7),
    userSelect: "none",
    pointerEvents: "auto",
  },
  barElsewhere: onlyShown({ colours, grow, lines, radii }),
  goesOnBefore: { borderLeftWidth: 0, borderTopLeftRadius: 0, borderBottomLeftRadius: 0 },
  goesOnAfter: { borderRightWidth: 0, borderTopRightRadius: 0, borderBottomRightRadius: 0 },
  open: { zIndex: 1, outlineWidth: lines.naming, ...outlined },
  openElsewhere: { outlineColor: colours.faint },
  held: {
    zIndex: 1,
    boxShadow: `0 ${grow(8)}px ${grow(16)}px ${grow(-6)}px ${colours.heldShadow}`,
  },
  inside: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.close,
    pointerEvents: "box-none",
  },
  words: { flexShrink: 1, minWidth: 0, pointerEvents: "none" },
  typed: { flex: 1, userSelect: "auto", pointerEvents: "auto" },
  done: { textDecorationLine: "line-through" },
  elsewhere: { flexShrink: 1 },
  starts: { flexShrink: 2, pointerEvents: "none" },
  end: {
    position: "absolute",
    right: 0,
    top: 0,
    bottom: 0,
    width: grow(endWide),
    cursor: "ew-resize",
  } as object,
}));
