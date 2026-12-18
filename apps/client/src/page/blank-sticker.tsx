import type { PageSize } from "@foyer/shared";
import {
  type ComponentRef,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  Dimensions,
  type HostInstance,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { feel, useReduceMotion } from "../design/motion";
import { Motion, MovedView } from "../design/motion-value";
import type { MovedLook } from "../design/moved-look";
import { Picture } from "../design/pictures";
import { clipped, stuck, text } from "../design/styles";
import { boxShadow, colours, depth, lines, paces, radii, sizes, spacing } from "../design/tokens";
import { titleOf } from "../notebook/notes";
import { useKeyboardHeight } from "../shell/keyboard-height";
import { SpaceName } from "../spaces/space-tab";
import { KindMark } from "../tasks/list-row";
import { useKeepFocus } from "../text/keep-focus";
import { useKeepPointer } from "../text/keep-pointer";
import { type KeyPress, lineKeyOf } from "../text/line-keys";
import { useSheetScale } from "./page-scale";
import type { Point } from "./sheet-camera";
import { type StickChoice, type StickSection, spaceName } from "./sticking";

/** What a blank sticker offers for its words, first what it makes with `makeFirst`. */
export type Choose = (words: string, makeFirst: boolean) => readonly StickSection[];

type StickingState = { readonly words: string; readonly highlight: number; readonly open: boolean };

/** A blank sticker someone is sticking on a page, from when it lands until it becomes an item or
 *  is dropped: its words, which are its title, the choice Return takes, and the moves of the
 *  sticker and the list under it. */
export class Sticking {
  /** Its top-left corner on its page, in the page's points. */
  readonly at: Point;
  /** Where it was asked for, such as where the page was double tapped, in the page's points. */
  readonly tap: Point;
  /** Whether what it makes comes before the items it could become, as for a line typed as a task. */
  readonly makeFirst: boolean;
  /** Puts back what it was made from, such as a line's words as text, when it's dropped. */
  readonly putBack: (() => void) | null;
  /** The sticker landing, from 0 to 1. */
  readonly landing = new Motion(0);
  /** The list unrolling under it, from 0 to 1, and rolling back up into it. */
  readonly unrolling = new Motion(0);
  /** The sticker fading as it's dropped, or as the item it became shows under it. */
  readonly showing = new Motion(1);
  #state: StickingState;
  readonly #listeners = new Set<() => void>();

  constructor(
    at: Point,
    words = "",
    {
      makeFirst = false,
      putBack = null,
      tap = at,
    }: { makeFirst?: boolean; putBack?: (() => void) | null; tap?: Point },
  ) {
    this.at = at;
    this.tap = tap;
    this.makeFirst = makeFirst;
    this.putBack = putBack;
    this.#state = { words, highlight: 0, open: true };
  }

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  getState = (): StickingState => this.#state;

  /** Lands the sticker under the finger, at Touch, with a light tap on a phone. */
  land(): void {
    this.landing.to(1, paces.touch);
    feel("land");
  }

  /** Unrolls the list under it, at Settle. */
  unroll(): void {
    this.unrolling.to(1, paces.settle);
  }

  type(words: string): void {
    this.#set({ ...this.#state, words, highlight: 0 });
  }

  /** Moves the choice Return takes by one, round the `count` choices. */
  step(by: 1 | -1, count: number): void {
    if (count === 0) return;
    const highlight = (this.#state.highlight + by + count) % count;
    this.#set({ ...this.#state, highlight });
  }

  /** Closes it as it becomes the item now stuck under it: the list rolls up into it, and it fades
   *  as the item's title inks in, then `then` lets it go. */
  become(then: () => void): void {
    if (!this.#close()) return;
    this.unrolling.to(0, paces.travelOut, () => this.showing.to(0, paces.ink, () => then()));
  }

  /** Drops it, making nothing: it fades with its list, then `then` lets it go. */
  drop(then: () => void): void {
    if (!this.#close()) return;
    this.putBack?.();
    this.showing.to(0, paces.fade, () => then());
  }

  #close(): boolean {
    if (!this.#state.open) return false;
    this.#set({ ...this.#state, open: false });
    return true;
  }

  #set(state: StickingState): void {
    this.#state = state;
    for (const listener of this.#listeners) listener();
  }
}

/** The choices the list under a blank sticker offers now, in sections. */
export function useStickSections(sticking: Sticking, choose: Choose): readonly StickSection[] {
  const { words } = useSyncExternalStore(sticking.subscribe, sticking.getState);
  return useMemo(() => choose(words, sticking.makeFirst), [words, choose, sticking]);
}

/** A blank sticker on a page, `size` big, at its spot in the page's points: a task's label with a
 *  dashed ring and edge, the caret in it, whose words are its title. ↑ and ↓ move along the list
 *  under it, Return takes the choice there, and Escape, or ⌫ while it's empty, drops it. */
export function BlankSticker({
  sticking,
  choose,
  size,
  level,
  onPick,
  onDrop,
}: {
  sticking: Sticking;
  choose: Choose;
  size: PageSize;
  level: number;
  onPick: (choice: StickChoice) => void;
  onDrop: () => void;
}) {
  const { words, highlight, open } = useSyncExternalStore(sticking.subscribe, sticking.getState);
  const sections = useStickSections(sticking, choose);
  const choices = sections.flatMap((section) => section.choices);
  const keep = useKeepPointer();
  const reduce = useReduceMotion();
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  useLayoutEffect(() => {
    sticking.land();
    input.current?.focus();
  }, [sticking]);
  const pick = () => {
    const choice = choices[Math.min(highlight, choices.length - 1)];
    if (choice) onPick(choice);
  };
  return (
    <View
      {...keep}
      style={[
        styles.place,
        { left: sticking.at.x, top: sticking.at.y, zIndex: level, ...size },
        open ? null : styles.going,
      ]}
    >
      <MovedView motion={sticking.showing} look={fades} style={styles.fill}>
        <MovedView motion={sticking.landing} look={reduce ? fades : landing} style={styles.fill}>
          <View style={[styles.sticker, { borderRadius: size.height / 2 }]}>
            <View style={[styles.start, { width: size.height }]}>
              <View style={styles.ring} />
            </View>
            <TextInput
              ref={input}
              value={words}
              editable={open}
              accessibilityLabel="Stick something here"
              placeholder="Stick something…"
              placeholderTextColor={colours.faint}
              autoCorrect={false}
              blurOnSubmit={false}
              onChangeText={(typed) => sticking.type(typed)}
              onSubmitEditing={Platform.OS === "web" ? undefined : pick}
              onKeyPress={(event) => {
                const press = event.nativeEvent as KeyPress & { isComposing?: boolean };
                if (press.isComposing) return;
                const key = lineKeyOf(press);
                if (key === "up" || key === "down") {
                  sticking.step(key === "up" ? -1 : 1, choices.length);
                  event.preventDefault();
                } else if (key === "return" && Platform.OS === "web") {
                  event.preventDefault();
                  pick();
                } else if (key === "escape" || (key === "backspace" && words === "")) {
                  event.preventDefault();
                  onDrop();
                }
              }}
              style={[text.note, styles.words]}
            />
          </View>
        </MovedView>
      </MovedView>
    </View>
  );
}

/** The choices under a blank sticker `size` big, at the screen's size, unrolling from its foot.
 *  Where a keyboard would cover them, `onSlide` hears how far up the page should slide. */
export function StickList({
  sticking,
  choose,
  size,
  page,
  onPick,
  onSlide,
}: {
  sticking: Sticking;
  choose: Choose;
  size: PageSize;
  page: PageSize;
  onPick: (choice: StickChoice) => void;
  onSlide: (by: number) => void;
}) {
  const { highlight, open } = useSyncExternalStore(sticking.subscribe, sticking.getState);
  const sections = useStickSections(sticking, choose);
  const scale = useSheetScale();
  const reduce = useReduceMotion();
  const keyboard = useKeyboardHeight();
  const [height, setHeight] = useState(0);
  const view = useRef<HostInstance>(null);
  const slid = useRef(0);
  const unrolled = height > 0;
  useEffect(() => {
    if (unrolled) sticking.unroll();
  }, [unrolled, sticking]);
  useEffect(() => {
    if (!unrolled) return;
    view.current?.measureInWindow((_x, y, _width, shown) => {
      const room = Dimensions.get("window").height - keyboard - spacing.medium;
      const by = Math.max(0, slid.current + y + shown - room);
      if (Math.abs(by - slid.current) < 1) return;
      slid.current = by;
      onSlide(by);
    });
  }, [unrolled, keyboard, onSlide]);
  const keep = useKeepFocus();
  const across = sizes.panel / scale;
  const left = Math.max(0, Math.min(sticking.at.x, page.width - across));
  const room = shadowRoom / scale;
  const unroll: MovedLook = reduce
    ? fades
    : { translateY: { at: [0, 1], is: [-height, 0] }, opacity: { at: [0, 0.2, 1], is: [0, 1, 1] } };
  let index = -1;
  return (
    <View
      ref={view}
      style={[
        styles.list,
        {
          left: left - room,
          top: sticking.at.y + size.height,
          width: sizes.panel + shadowRoom * 2,
          transform: [{ scale: 1 / scale }],
        },
        open ? null : styles.going,
      ]}
    >
      <MovedView
        motion={sticking.showing}
        look={fades}
        style={open ? styles.unrolled : styles.going}
      >
        <MovedView motion={sticking.unrolling} look={unroll}>
          <View
            {...keep}
            accessibilityRole="menu"
            accessibilityLabel="What to stick"
            onLayout={({ nativeEvent }) => setHeight(nativeEvent.layout.height)}
            style={styles.paper}
          >
            {sections.map((section) => (
              <View key={section.heading ?? "under a line"}>
                {section.heading === null ? (
                  <View style={styles.line} />
                ) : (
                  <Text style={styles.heading}>{section.heading}</Text>
                )}
                {section.choices.map((choice) => {
                  index += 1;
                  return (
                    <ChoiceRow
                      key={keyOf(choice)}
                      choice={choice}
                      highlighted={index === highlight}
                      onPress={() => onPick(choice)}
                    />
                  );
                })}
              </View>
            ))}
          </View>
        </MovedView>
      </MovedView>
    </View>
  );
}

function ChoiceRow({
  choice,
  highlighted,
  onPress,
}: {
  choice: StickChoice;
  highlighted: boolean;
  onPress: () => void;
}) {
  const title =
    choice.kind === "item"
      ? titleOf(choice.item)
      : choice.kind === "image"
        ? "An image…"
        : makeTitle(choice);
  return (
    <Pressable
      accessibilityRole="menuitem"
      accessibilityLabel={
        choice.kind === "item" && choice.space ? `${title}, in ${spaceName(choice.space)}` : title
      }
      aria-selected={highlighted}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        highlighted ? styles.highlighted : null,
        pressed ? styles.pressed : null,
      ]}
    >
      <View style={styles.mark}>
        {choice.kind === "item" ? (
          <KindMark kind={choice.item.kind} />
        ) : (
          <Picture
            picture={choice.kind === "image" ? "image" : "add"}
            size={sizes.icon.button}
            colour={colours.strong}
          />
        )}
      </View>
      <Text style={[text.smallButton, styles.title]} numberOfLines={1}>
        {title}
      </Text>
      {choice.kind === "item" && choice.space ? <SpaceName space={choice.space} /> : null}
    </Pressable>
  );
}

function makeTitle(choice: Extract<StickChoice, { kind: "make" }>): string {
  const name = { task: "New task", note: "New note", event: "New event" }[choice.makes];
  return `${name} “${choice.title}”${choice.asksTime ? "…" : ""}`;
}

function keyOf(choice: StickChoice): string {
  if (choice.kind === "image") return "image";
  return choice.kind === "item" ? choice.item.id : `new ${choice.makes}`;
}

const shadowRoom = spacing.extraLarge * 2;

const fades: MovedLook = { opacity: { at: [0, 1], is: [0, 1] } };

const landing: MovedLook = { ...fades, scale: { at: [0, 1], is: [1.04, 1] } };

const styles = StyleSheet.create({
  place: { position: "absolute", pointerEvents: "auto" },
  going: { pointerEvents: "none" },
  fill: { flex: 1 },
  sticker: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colours.sticker,
    borderColor: colours.faint,
    borderStyle: "dashed",
    borderWidth: lines.hairline,
    outlineColor: colours.blue,
    outlineStyle: "solid",
    outlineWidth: lines.stroke,
    ...stuck,
  },
  start: { alignSelf: "stretch", alignItems: "center", justifyContent: "center" },
  ring: {
    width: sizes.sticker.twoLines.tick,
    height: sizes.sticker.twoLines.tick,
    borderRadius: radii.round,
    borderColor: colours.faint,
    borderStyle: "dashed",
    borderWidth: lines.hairline,
  },
  words: {
    flex: 1,
    alignSelf: "stretch",
    padding: 0,
    paddingRight: sizes.sticker.twoLines.end,
    borderWidth: 0,
    outlineStyle: "solid",
    outlineWidth: 0,
  },
  list: {
    position: "absolute",
    paddingHorizontal: shadowRoom,
    paddingBottom: shadowRoom,
    transformOrigin: "left top",
    pointerEvents: "box-none",
    ...clipped,
  },
  unrolled: { pointerEvents: "auto" },
  paper: {
    paddingBottom: spacing.extraSmall,
    backgroundColor: colours.sticker,
    borderBottomLeftRadius: radii.menu,
    borderBottomRightRadius: radii.menu,
    boxShadow: boxShadow(depth.lifted),
  },
  line: {
    height: lines.hairline,
    marginVertical: spacing.extraSmall,
    marginHorizontal: spacing.medium,
    backgroundColor: colours.rule,
  },
  heading: {
    ...text.label,
    paddingTop: spacing.small,
    paddingBottom: spacing.extraSmall,
    paddingHorizontal: spacing.medium,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.small,
    minHeight: sizes.typing.menu.row,
    paddingHorizontal: spacing.medium,
  },
  mark: { width: sizes.typing.menu.mark, alignItems: "center" },
  title: { flex: 1 },
  highlighted: { backgroundColor: colours.picked },
  pressed: { backgroundColor: colours.shade },
});
