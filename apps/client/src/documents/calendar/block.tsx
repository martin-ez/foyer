import { memo, use, useLayoutEffect, useRef } from "react";
import { type HostInstance, Pressable, StyleSheet, View } from "react-native";
import { stylesFrom, useDesign } from "../design/design";
import { ItemName } from "../design/item-name";
import { BlockRing, OutsideArrow } from "../design/marks";
import { elementOf } from "../design/moved-view";
import { onlyShown } from "../design/only-shown";
import { useTicking } from "../design/ticking";
import { clipped, keepsCaret, opensWithEnter, unseen } from "../design/views";
import { Words } from "../design/words";
import { useFrame } from "../frame/frame-context";
import { PagePartsContext } from "../frame/parts";
import { isSame, useHousehold, useRead } from "../household/household-context";
import type { At } from "../writing/editor";
import { useEditor, useOn } from "../writing/editor-context";
import type { Paper } from "../writing/paper";
import { TypingField } from "../writing/typing-field";
import { type EventHourFacts, type HourFacts, hoursWords } from "./day-facts";
import type { Holding } from "./holding";

const smallUnder = 50;
const shortestBlock = 24;
const edgeTall = 9;
const edgeForFinger = 14;

/** How much of something stays in sight where it was, while someone holds it. */
export const whileHeld = 0.3;

/** How tall a block that lasts this many minutes is, where an hour is `hourTall`. */
export function tallOf(minutes: number, hourTall: number, grow: (size: number) => number): number {
  return Math.max(grow(shortestBlock), (minutes / 60) * hourTall - 3);
}

/** Something at an hour of a day, as tall as it lasts, in its space's colour. A tap opens its page,
 *  and one that's held moves, or ends at another time by its lower edge. What someone just made there
 *  is named in it. */
export const BlockOf = memo(function BlockOf({
  paper,
  block,
  top,
  hourTall,
  holding,
}: {
  paper: Paper;
  block: HourFacts;
  /** Where it starts, in points from the top of the timeline. */
  top: number;
  hourTall: number;
  holding: Holding;
}) {
  const { id, place, name, hue, task, parentId, column, columns, minutes, hours, isToCome } = block;
  const editor = useEditor();
  const household = useHousehold();
  const { open: openPage, prepare } = useFrame();
  const { colours, grow } = useDesign();
  const styles = useStyles();
  const at: At = { paper, id, parentId, isTitle: false };
  const on = useOn(at);
  const isNamed = on !== null && editor.isAtHour(id);
  const parts = useBlockParts(id, place);
  const pen = block.tickedBy === null ? null : household.penOf(block.tickedBy);
  const ticking = useTicking(pen !== null);
  const height = tallOf(minutes, hourTall, grow);
  const small = height < grow(smallUnder) && !isNamed;
  const says = isNamed ? on.text : name;
  const { own, block: fill, blockEdge, toCome } = colours.hues[hue];
  const away = useRead(holding.held, (held) =>
    held?.place === place && held.from === paper.day ? (held.sized ? "sized" : "moved") : null,
  );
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
              const where = { at: block.at, column, columns };
              holding.press(
                event,
                { id, place, occurrence, when, name, hue, minutes, on: where },
                sized,
              );
            },
          }
        : {})}
      style={[
        styles.block,
        clipped,
        small && styles.small,
        {
          top,
          height: isNamed ? undefined : height,
          minHeight: height,
          ...columnOf(column, columns),
          borderColor: blockEdge,
          backgroundColor: isToCome ? toCome : fill,
        },
        isNamed && [styles.named, { outlineColor: own }],
        away === "moved" && styles.moved,
        away === "sized" && unseen,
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
      <View style={[styles.words, !small && styles.wide]}>
        {task ? (
          <Pressable
            role="button"
            aria-label={`${pen ? "Untick" : "Tick"} ${name || "No name"}`}
            {...keepsCaret}
            onPress={() => editor.tick(id, block.occurrence, pen === null)}
            style={styles.tick}
          >
            <BlockRing hue={hue} ticking={ticking.motion} {...(pen ? { tickedBy: pen } : {})} />
          </Pressable>
        ) : null}
        <View style={isNamed ? styles.typed : styles.name}>
          <View aria-hidden style={styles.drawn}>
            <ItemName
              ref={parts.name}
              name={says}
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
        {hours}
      </Words>
      {!isToCome && !isNamed ? <View aria-hidden style={styles.edge} /> : null}
    </View>
  );
}, isSame);

/** An event from another Google calendar at an hour of a day, as tall as it lasts, which Foyer only
 *  shows. A tap opens its card. */
export const EventBlock = memo(function EventBlock({
  block: { place, name, spoken, hours, minutes, column, columns },
  top,
  hourTall,
  isOpen,
  onOpen,
}: {
  block: EventHourFacts;
  /** Where it starts, in points from the top of the timeline. */
  top: number;
  hourTall: number;
  isOpen: boolean;
  onOpen: (place: string) => void;
}) {
  const { grow } = useDesign();
  const styles = useStyles();
  const height = tallOf(minutes, hourTall, grow);
  const small = height < grow(smallUnder);
  return (
    <Pressable
      role="button"
      aria-label={spoken}
      aria-expanded={isOpen}
      onPress={() => onOpen(place)}
      style={[
        styles.block,
        clipped,
        small && styles.small,
        styles.onlyShown,
        { top, height, ...columnOf(column, columns) },
        isOpen && styles.open,
      ]}
    >
      <View style={[styles.words, !small && styles.wide]}>
        <View style={styles.arrow}>
          <OutsideArrow tone="label" />
        </View>
        <Words kind="onlyShown" style={styles.name}>
          {name || "No name"}
        </Words>
      </View>
      <Words kind="hours" numberOfLines={1} style={styles.hours}>
        {hours}
      </Words>
    </Pressable>
  );
}, isSame);

/** What someone holds over the hours of a day, which stays under their finger as the days turn. It's
 *  as wide as the hours once it's anywhere but where it was. */
export function HeldBlock({ holding, hourTall }: { holding: Holding; hourTall: number }) {
  const { colours, grow } = useDesign();
  const styles = useStyles();
  const held = useRead(holding.held, (now) => now);
  if (!held) return null;
  const { at, minutes, hue, name, on, sized } = held;
  const stays = on !== null && at === on.at && held.day === held.from;
  const height = at === null ? grow(shortestBlock) : tallOf(minutes, hourTall, grow);
  const small = height < grow(smallUnder);
  const { block, blockEdge } = colours.hues[hue];
  return (
    <View
      style={[
        styles.block,
        styles.held,
        clipped,
        small && styles.small,
        {
          height,
          ...(stays ? columnOf(on.column, on.columns) : columnOf(0, 1)),
          borderColor: blockEdge,
          backgroundColor: block,
        },
      ]}
    >
      <View style={[styles.words, !small && styles.wide]}>
        <Words kind="atHour" numberOfLines={1} style={styles.name}>
          {name || "No name"}
        </Words>
      </View>
      <Words kind="hours" numberOfLines={1} style={styles.hours}>
        {at !== null ? hoursWords(at, minutes) : on ? "Without a time" : ""}
      </Words>
      {sized ? <View style={styles.edgeShown} /> : null}
    </View>
  );
}

function columnOf(column: number, columns: number) {
  const share = 100 / columns;
  return {
    left: `calc(${column * share}% + ${betweenColumns}px)`,
    width: `calc(${share}% - ${2 * betweenColumns}px)`,
  } as object;
}

const betweenColumns = 2;

function useBlockParts(id: string, place: string) {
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
    });
    return () => {
      rows.delete(place);
    };
  }, [rows, id, place]);
  return { row, opens, name };
}

const outlined = { outlineStyle: "solid", outlineOffset: -1 } as const;

const useStyles = stylesFrom(({ colours, grow, lines, radii, spacing }) => ({
  block: {
    position: "absolute",
    flexDirection: "column",
    flexWrap: "wrap",
    alignContent: "flex-start",
    columnGap: spacing.beside,
    paddingVertical: grow(5) - lines.hair,
    paddingHorizontal: spacing.beside - lines.hair,
    borderWidth: lines.hair,
    borderRadius: radii.block,
    userSelect: "none",
  },
  small: {
    flexDirection: "row",
    paddingVertical: grow(2) - lines.hair,
    columnGap: spacing.close,
  },
  named: {
    zIndex: 1,
    userSelect: "auto",
    outlineWidth: lines.naming,
    ...outlined,
  },
  onlyShown: onlyShown({ colours, grow, lines, radii }),
  open: { outlineWidth: lines.naming, outlineColor: colours.faint, ...outlined },
  arrow: { marginTop: grow(5) },
  moved: { opacity: whileHeld },
  held: {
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
