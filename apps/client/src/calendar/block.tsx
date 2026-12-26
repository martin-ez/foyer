import { memo, use, useLayoutEffect, useRef } from "react";
import { type HostInstance, Pressable, StyleSheet, View } from "react-native";
import type { Hue } from "../design/colours";
import { type Design, stylesFrom, useDesign } from "../design/design";
import { ItemName } from "../design/item-name";
import { BlockRing, OutsideArrow, outsideArrow } from "../design/marks";
import { elementOf } from "../design/moved-view";
import { Hatching, onlyShown } from "../design/only-shown";
import { useTicking } from "../design/ticking";
import { clipped, clippedWhole, keepsCaret, opensWithEnter, unseen } from "../design/views";
import { WholeWords } from "../design/whole-words";
import { Words } from "../design/words";
import { useFrame } from "../frame/frame-context";
import { PagePartsContext, useIsOpened } from "../frame/parts";
import { isSame, useHousehold } from "../household/household-context";
import type { At } from "../writing/editor";
import { useEditor, useOn } from "../writing/editor-context";
import type { Paper } from "../writing/paper";
import { TypingField } from "../writing/typing-field";
import { type EventHourFacts, type HourFacts, hoursWords } from "./day-facts";
import type { Lies } from "./holdable";
import type { Holds } from "./holding";

const shortestBlock = 24;
const edgeTall = 9;
const edgeForFinger = 14;
const tickWide = 16;

/** How much of something stays in sight where it was, while someone holds it. */
export const whileHeld = 0.3;

/** Where a block lies across its day: at a share of its width, and as wide as another, but for the
 *  space between two. The day keeps so many points clear at its end. */
export function liesOn(left: number, width: number, clear = 0): Lies {
  const end = left + width;
  return {
    left: `${left * 100}%`,
    right: `${(1 - end) * 100}%`,
    marginLeft: betweenColumns - clear * left,
    marginRight: betweenColumns + clear * end,
  };
}

/** Something at an hour of a day, as tall as it lasts, in its space's colour. A tap opens its page,
 *  and one that's held moves, or ends at another time by its lower edge. What someone just made there
 *  is named in it. */
export const BlockOf = memo(function BlockOf({
  paper,
  block,
  top,
  lies,
  overlaps = false,
  look = "whole",
  holds,
}: {
  paper: Paper;
  block: HourFacts;
  /** Where it starts, in points from the top of the timeline. */
  top: number;
  lies: Lies;
  /** Whether it lies over another. */
  overlaps?: boolean;
  /** How it looks while someone holds it somewhere else. */
  look?: "whole" | "pale" | "gone";
  holds: Holds;
}) {
  const { id, place, name, hue, task, parentId, minutes, isToCome } = block;
  const editor = useEditor();
  const household = useHousehold();
  const { open: openPage, prepare } = useFrame();
  const design = useDesign();
  const { colours, grow, sizes, spacing } = design;
  const styles = useStyles();
  const isOpened = useIsOpened(id, place);
  const at: At = { paper, id, parentId, isTitle: false };
  const on = useOn(at);
  const isNamed = on !== null && editor.isAtHour(id);
  const parts = useBlockParts(id, place);
  const pen = block.tickedBy === null ? null : household.penOf(block.tickedBy);
  const ticking = useTicking(pen !== null);
  const height = useTall(minutes);
  const small = height < sizes.shortBlock && !isNamed;
  const says = isNamed ? on.text : name;
  const { own, block: fill, blockEdge, toCome } = colours.hues[hue];
  const open = () => openPage(id, "listed", place);
  return (
    <View
      ref={parts.row}
      {...(!isNamed
        ? {
            onPointerDown: ({ nativeEvent }: { nativeEvent: unknown }) => {
              const event = nativeEvent as PointerEvent;
              const box = parts.row.current && elementOf(parts.row.current).getBoundingClientRect();
              const edge = event.pointerType === "mouse" ? edgeTall : edgeForFinger;
              const sized = box !== null && !isToCome && event.clientY > box.bottom - grow(edge);
              const { occurrence, when } = block;
              if (!when) return;
              const where = { at: block.at, lies };
              holds.press(
                event,
                { id, place, occurrence, when, name, hue, minutes, on: where },
                sized,
              );
            },
          }
        : {})}
      style={[
        styles.block,
        clippedWhole,
        {
          top,
          height: isNamed ? undefined : height,
          minHeight: height,
          ...lies,
          borderColor: blockEdge,
          backgroundColor: isToCome ? toCome : fill,
        },
        overlaps && styles.over,
        isOpened && [styles.open, { outlineColor: own }],
        isNamed && [styles.named, { outlineColor: own }],
        look === "pale" && styles.moved,
        look === "gone" && unseen,
      ]}
    >
      {isNamed ? null : (
        <Pressable
          ref={parts.opens}
          role="link"
          aria-label={block.spoken}
          onPressIn={() => prepare(id, "listed")}
          onPress={open}
          {...opensWithEnter(open)}
          style={StyleSheet.absoluteFill}
        />
      )}
      <WholeWords
        words={says}
        kind="atHour"
        isTyped={isNamed}
        isSaid
        aside={2 * besideWords(design) + (task ? grow(tickWide) + spacing.close : 0)}
        style={[styles.flow, small ? styles.smallFlow : clippedWhole]}
      >
        {(shown) => (
          <>
            <View style={[styles.words, !small && styles.wide]}>
              {task ? (
                <Pressable
                  role="button"
                  aria-label={`${pen ? "Untick" : "Tick"} ${name || "No name"}`}
                  {...keepsCaret}
                  onPress={() => editor.tick(id, block.occurrence, pen === null)}
                  style={styles.tick}
                >
                  <BlockRing
                    hue={hue}
                    ticking={ticking.motion}
                    {...(pen ? { tickedBy: pen } : {})}
                  />
                </Pressable>
              ) : null}
              <View style={isNamed ? styles.typed : styles.name}>
                <View aria-hidden style={styles.drawn}>
                  <ItemName
                    ref={parts.name}
                    name={shown}
                    kind="atHour"
                    ticking={ticking}
                    pale={isToCome}
                    {...(isNamed ? { nameless: "What is it?" } : {})}
                    {...(pen ? { tickedBy: pen } : {})}
                  />
                </View>
                {isNamed ? (
                  <TypingField at={at} shown={says} kind="atHour" label={task ? "Task" : "Name"} />
                ) : null}
              </View>
            </View>
            <Words kind="hours" aria-hidden numberOfLines={1} style={styles.hours}>
              {isNamed ? hoursWords(block.at, minutes) : block.hours}
            </Words>
          </>
        )}
      </WholeWords>
      {!isToCome && !isNamed ? <View aria-hidden style={styles.edge} /> : null}
    </View>
  );
}, isSame);

/** An event from another Google calendar at an hour of a day, as tall as it lasts, which Foyer only
 *  shows. A tap opens its card. */
export const EventBlock = memo(function EventBlock({
  block: { place, name, spoken, hours, minutes },
  top,
  lies,
  overlaps = false,
  from,
  isOpen,
  onOpen,
}: {
  block: EventHourFacts;
  /** Where it starts, in points from the top of the timeline. */
  top: number;
  lies: Lies;
  /** Whether it lies over another. */
  overlaps?: boolean;
  /** The calendar it's from, for one that's tall enough to say it. */
  from?: string;
  isOpen: boolean;
  onOpen: (place: string) => void;
}) {
  const design = useDesign();
  const { grow, sizes, spacing } = design;
  const styles = useStyles();
  const height = useTall(minutes);
  const small = height < sizes.shortBlock;
  return (
    <Pressable
      role="button"
      aria-label={spoken}
      aria-expanded={isOpen}
      onPress={() => onOpen(place)}
      style={[
        styles.block,
        clippedWhole,
        styles.onlyShown,
        { top, height, ...lies },
        overlaps && styles.over,
        isOpen && [styles.open, styles.openElsewhere],
      ]}
    >
      <Hatching />
      <WholeWords
        words={name || "No name"}
        kind="onlyShown"
        isSaid
        aside={2 * besideWords(design) + grow(outsideArrow) + spacing.close}
        style={[styles.flow, small ? styles.smallFlow : clippedWhole]}
      >
        {(shown) => (
          <>
            <View style={[styles.words, !small && styles.wide]}>
              <View style={styles.arrow}>
                <OutsideArrow tone="label" />
              </View>
              <Words kind="onlyShown" style={styles.name}>
                {shown}
              </Words>
            </View>
            <Words kind="hours" numberOfLines={1} style={styles.hours}>
              {from && !small ? `${hours} · ${from}` : hours}
            </Words>
          </>
        )}
      </WholeWords>
    </Pressable>
  );
}, isSame);

/** Something someone holds over the hours of a day, or draws there. It's `sized` while they only
 *  change when it ends. */
export function HeldBlock({
  name,
  hue,
  minutes,
  hours,
  lies = liesOn(0, 1),
  top = 0,
  sized = false,
}: {
  name: string;
  hue: Hue;
  minutes: number;
  hours: string;
  lies?: Lies;
  /** Where it starts, in points from the top of what it's in. */
  top?: number;
  sized?: boolean;
}) {
  const { colours, sizes } = useDesign();
  const styles = useStyles();
  const height = useTall(minutes);
  const small = height < sizes.shortBlock;
  const { block, blockEdge } = colours.hues[hue];
  return (
    <View
      aria-hidden
      style={[
        styles.block,
        styles.flow,
        small && styles.smallFlow,
        styles.held,
        clipped,
        { top, height, ...lies, borderColor: blockEdge, backgroundColor: block },
      ]}
    >
      <View style={[styles.words, !small && styles.wide]}>
        <Words kind="atHour" numberOfLines={1} style={styles.name}>
          {name}
        </Words>
      </View>
      <Words kind="hours" numberOfLines={1} style={styles.hours}>
        {hours}
      </Words>
      {sized ? <View style={styles.edgeShown} /> : null}
    </View>
  );
}

const betweenColumns = 2;

function useTall(minutes: number): number {
  const { grow, sizes } = useDesign();
  return Math.max(grow(shortestBlock), (minutes / 60) * sizes.hour - 3);
}

/** Notes something the calendar shows as a row of its page, which its own page opens from. What it
 *  gives is for its views. */
export function useBlockParts(id: string, place: string) {
  const { rows } = use(PagePartsContext);
  const row = useRef<HostInstance>(null);
  const opens = useRef<HostInstance>(null);
  const name = useRef<HostInstance>(null);
  useLayoutEffect(() => {
    const element = (view: HostInstance | null) => view && elementOf(view);
    rows.set(place, {
      id,
      get row() {
        return element(row.current);
      },
      get opens() {
        return element(opens.current);
      },
      get name() {
        return element(name.current);
      },
      mark: null,
      standsApart: true,
    });
    return () => {
      rows.delete(place);
    };
  }, [rows, id, place]);
  return { row, opens, name };
}

function besideWords({ spacing, lines }: Pick<Design, "spacing" | "lines">): number {
  return spacing.besideBlock - lines.hair;
}

const outlined = { outlineStyle: "solid", outlineOffset: -1 } as const;

const useStyles = stylesFrom(({ colours, grow, lines, radii, spacing }) => ({
  block: {
    position: "absolute",
    borderWidth: lines.hair,
    borderRadius: radii.block,
    userSelect: "none",
  },
  flow: {
    height: "100%",
    paddingVertical: spacing.aboveBlock - lines.hair,
    paddingHorizontal: besideWords({ spacing, lines }),
    flexDirection: "column",
    flexWrap: "wrap",
    alignContent: "flex-start",
    columnGap: spacing.beside,
    pointerEvents: "box-none",
  },
  smallFlow: {
    height: "auto",
    flexDirection: "row",
    columnGap: spacing.close,
    paddingVertical: spacing.aboveShortBlock - lines.hair,
  },
  named: {
    zIndex: 1,
    userSelect: "auto",
    outlineWidth: lines.naming,
    ...outlined,
  },
  onlyShown: onlyShown({ colours, grow, lines, radii }),
  open: { outlineWidth: lines.naming, ...outlined },
  openElsewhere: { outlineColor: colours.faint },
  over: { boxShadow: `0 0 0 ${betweenColumns}px ${colours.paper}` },
  arrow: { marginTop: spacing.aboveBlock - 1 },
  moved: { opacity: whileHeld },
  held: {
    zIndex: 1,
    pointerEvents: "none",
    boxShadow: `0 ${grow(12)}px ${grow(24)}px ${grow(-8)}px ${colours.heldShadow}, 0 2px 5px ${colours.closeShadow}`,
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
  drawn: { zIndex: 1, pointerEvents: "none" },
  hours: { pointerEvents: "none" },
  tick: {
    width: grow(24),
    height: grow(24),
    marginVertical: grow(-2),
    marginLeft: grow(-5),
    marginRight: grow(-3),
    alignItems: "center",
    justifyContent: "center",
  },
  edge: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: grow(edgeTall),
    cursor: "ns-resize",
    pointerEvents: "none",
  } as object,
  edgeShown: {
    position: "absolute",
    alignSelf: "center",
    bottom: grow(3),
    width: grow(22),
    height: grow(3),
    borderRadius: grow(2),
    backgroundColor: colours.heldShadow,
  },
}));
