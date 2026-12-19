import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import {
  type HostInstance,
  Pressable,
  ScrollView,
  type StyleProp,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type ViewStyle,
} from "react-native";
import type { Shown } from "./edge-scroll";
import { measureNow } from "./measure-now";
import { reducingMotion, useReduceMotion } from "./motion";
import { Motion, MovedView } from "./motion-value";
import type { MovedLook } from "./moved-look";
import { type BesideLine, besideLine, shiftOntoScreen } from "./on-screen";
import { Picture, type PictureName } from "./pictures";
import { choice, sheet, text, textState } from "./styles";
import {
  boxShadow,
  colours,
  depth,
  liftedMenu,
  lines,
  paces,
  radii,
  sizes,
  spacing,
} from "./tokens";

/** A menu at the end of a view's title row, opened by its dots, named by `label` for screen
 *  readers. While it's `open`, its `children` lie under it: its items, or what one of them
 *  opened in their place. Faint and off while `disabled`. */
export function TitleMenu({
  label,
  open,
  disabled = false,
  onToggle,
  children,
}: {
  label: string;
  open: boolean;
  disabled?: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-disabled={disabled}
        disabled={disabled}
        focusable={!disabled}
        onPress={onToggle}
        style={styles.more}
      >
        <Picture
          picture="more"
          size={sizes.icon.large}
          colour={disabled ? colours.faint : colours.strong}
        />
      </Pressable>
      {open && !disabled ? children : null}
    </View>
  );
}

/** A menu in a bar opened by a picture of what's chosen in it, in `colour`, such as a page's
 *  guides, named by `label` for screen readers. While it's `open`, its `children` lie under it,
 *  over what's below the bar, moved right as far as a panel needs to stay on the screen. */
export function PictureMenu({
  label,
  picture,
  colour = colours.strong,
  open,
  onToggle,
  children,
}: {
  label: string;
  picture: PictureName;
  colour?: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const menu = useRef<HostInstance>(null);
  const [reach, setReach] = useState(0);
  const measure = () =>
    menu.current?.measureInWindow((left, _top, width) =>
      setReach(Math.max(0, sizes.panel + spacing.large - (left + width))),
    );
  // biome-ignore lint/correctness/useExhaustiveDependencies: measured again each time it opens
  useLayoutEffect(() => {
    if (open) measure();
  }, [open]);
  return (
    <View ref={menu} onLayout={measure}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onPress={onToggle}
        style={[styles.picture, open ? styles.pressed : null]}
      >
        <Picture picture={picture} size={sizes.icon.large} colour={colour} />
      </Pressable>
      {open ? <View style={[styles.reach, { right: -reach }]}>{children}</View> : null}
    </View>
  );
}

/** A title menu's items, listed under its dots, with a `heading` over them when it says whom they
 *  change things for, and a `note` under them when there's something to say about what the menu
 *  is for, such as where a space's calendar stands. */
export function MenuItems({
  heading,
  note,
  wide = false,
  children,
}: {
  heading?: string;
  note?: string;
  /** As wide as a panel, for items that say more than their titles. */
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <View style={[styles.under, styles.items, wide ? styles.wideItems : null]}>
      {heading ? <Text style={styles.heading}>{heading}</Text> : null}
      <View accessibilityRole="menu" aria-label={heading}>
        {children}
      </View>
      {note ? (
        <View style={styles.note}>
          <Text style={styles.noteText}>{note}</Text>
        </View>
      ) : null}
    </View>
  );
}

/** One of a title menu's items, named by its `title`, over a `detail` line when there's more to
 *  say about it, and `marked` at its end with a word in the Pencil's blue, such as the one that's
 *  open. */
export function MenuItem({
  title,
  detail,
  marked,
  onPress,
}: {
  title: string;
  detail?: string;
  marked?: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="menuitem"
      accessibilityLabel={[title, detail, marked].filter(Boolean).join(", ")}
      onPress={onPress}
      style={({ pressed }) => [
        styles.item,
        detail || marked ? styles.detailed : null,
        pressed ? styles.pressed : null,
      ]}
    >
      <View style={detail || marked ? styles.itemWords : null}>
        <Text style={text.message}>{title}</Text>
        {detail ? <Text style={text.detail}>{detail}</Text> : null}
      </View>
      {marked ? <Text style={[text.detail, styles.marked]}>{marked}</Text> : null}
    </Pressable>
  );
}

/** A part of a title menu's items, under a `heading` set in capitals, after a rule when it isn't
 *  the first. */
export function MenuSection({
  heading,
  first = false,
  children,
}: {
  heading: string;
  first?: boolean;
  children: ReactNode;
}) {
  return (
    <View style={first ? null : styles.section} role="group" aria-label={heading}>
      <Text style={styles.sectionHeading}>{heading}</Text>
      {children}
    </View>
  );
}

/** One of a title menu's items that turns a setting on or off, named by its `title`, with a switch
 *  at its end whose knob slides over at Touch as it turns `on`. */
export function MenuSwitch({
  title,
  on,
  onPress,
}: {
  title: string;
  on: boolean;
  onPress: () => void;
}) {
  const [knob] = useState(() => new Motion(on ? 1 : 0));
  const was = useRef(on);
  useLayoutEffect(() => {
    if (was.current === on) return;
    was.current = on;
    if (reducingMotion()) knob.set(on ? 1 : 0);
    else knob.to(on ? 1 : 0, paces.touch);
  });
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={title}
      aria-checked={on}
      onPress={onPress}
      style={({ pressed }) => [styles.item, styles.switchItem, pressed ? styles.pressed : null]}
    >
      <Text style={[text.message, styles.switchTitle]}>{title}</Text>
      <View aria-hidden style={[styles.toggle, on ? styles.toggleOn : null]}>
        <MovedView motion={knob} look={sliding} style={styles.knob}>
          {null}
        </MovedView>
      </View>
    </Pressable>
  );
}

/** What an item of a title menu opened, under its dots, or `fromStart` under the start of what
 *  opened it, such as a field to rename what the menu is for or what a picture menu holds, with a
 *  `heading` when it says what it's for. It scrolls when it's taller than a panel is wide. */
export function MenuPanel({
  heading,
  fromStart = false,
  children,
}: {
  heading?: string;
  fromStart?: boolean;
  children: ReactNode;
}) {
  return (
    <View style={[styles.under, fromStart ? styles.underStart : null, styles.panel]}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.inside}>
        {heading ? <Text style={[text.message, textState.chosen]}>{heading}</Text> : null}
        {children}
      </ScrollView>
    </View>
  );
}

/** What lifts out of where it's called while `shown`, such as the / menu: it rises at Touch from
 *  `from` its place and goes at Put away, taking no touches and hidden from screen readers
 *  meanwhile, or with Reduce Motion on only fades. While `waiting`, it's laid out but doesn't rise. */
export function Lifted({
  shown,
  from,
  waiting = false,
  style,
  children,
}: {
  shown: boolean;
  from: "below" | "above";
  waiting?: boolean;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const [motion] = useState(() => new Motion(0));
  const [kept, setKept] = useState(shown);
  const last = useRef(children);
  if (shown) last.current = children;
  if (shown && !kept) setKept(true);
  const reduce = useReduceMotion();
  const rising = shown && !waiting;
  useLayoutEffect(() => {
    if (rising) {
      motion.to(1, paces.touch);
      return;
    }
    if (shown) {
      motion.set(0);
      return;
    }
    motion.to(0, paces.putAway, ({ finished }) => {
      if (finished) setKept(false);
    });
  }, [shown, rising, motion]);
  if (!kept) return null;
  return (
    <MovedView
      motion={motion}
      look={reduce ? fading : from === "below" ? liftingDown : liftingUp}
      style={[
        style,
        from === "below" ? styles.fromTop : styles.fromBottom,
        rising ? null : styles.going,
      ]}
    >
      <View aria-hidden={!rising}>{last.current}</View>
    </MovedView>
  );
}

/** What lifts out from under a line while `shown`, such as the / menu, `gap` from the line: under
 *  it, laid out from its foot, or over it, `line` points tall, when it would end past the part of
 *  the window `room` hears it may lie in, then moved only as far as it needs to stay in it. */
export function LiftedFromLine({
  shown,
  line,
  gap,
  room,
  children,
}: {
  shown: boolean;
  line: number;
  gap: number;
  room: (then: (room: Shown) => void) => void;
  children: ReactNode;
}) {
  const anchor = useRef<HostInstance>(null);
  const menu = useRef<HostInstance>(null);
  const [place, setPlace] = useState<BesideLine | null>(null);
  const [opened, setOpened] = useState(shown);
  if (shown !== opened) {
    setOpened(shown);
    if (shown) setPlace(null);
  }
  useLayoutEffect(() => {
    const from = anchor.current;
    const lifted = menu.current;
    if (!shown || !from || !lifted) return;
    room((free) =>
      measureNow(from, (foot) =>
        measureNow(lifted, (_top, height) => {
          if (height === 0) return;
          const edge = spacing.large;
          setPlace((was) => {
            const now = besideLine({
              foot,
              line,
              height,
              gap,
              top: free.top + edge,
              bottom: free.bottom - edge,
              was: was?.side,
            });
            return was?.side === now.side && was.shift === now.shift ? was : now;
          });
        }),
      ),
    );
  });
  const above = place?.side === "above";
  const shift = place?.shift ?? 0;
  return (
    <View ref={anchor}>
      <Lifted
        shown={shown}
        waiting={place === null}
        from={above ? "above" : "below"}
        style={
          above ? [styles.overLine, { bottom: line + gap - shift }] : { marginTop: gap + shift }
        }
      >
        <View ref={menu}>{children}</View>
      </Lifted>
    </View>
  );
}

/** A small menu lifted out of what opens it, such as the / menu under the caret or a line's own
 *  menu beside its grip, on sticker paper, named by `label`, with a `heading` over its rows and a
 *  `note` under them, `wide` when its rows say their keys, moved left to stay on the screen. */
export function LiftedMenu({
  label,
  heading,
  note,
  wide = false,
  children,
}: {
  label: string;
  heading?: string;
  note?: string;
  wide?: boolean;
  children: ReactNode;
}) {
  const place = useRef<HostInstance>(null);
  const [shift, setShift] = useState(0);
  const screen = useWindowDimensions().width;
  const width = wide ? sizes.typing.menu.wide : sizes.typing.menu.width;
  useLayoutEffect(() => {
    place.current?.measureInWindow((left) =>
      setShift(shiftOntoScreen(left, width, screen, spacing.large)),
    );
  });
  return (
    <View ref={place}>
      <View
        accessibilityRole="menu"
        accessibilityLabel={label}
        style={[
          styles.lifted,
          { width },
          shift === 0 ? null : { transform: [{ translateX: shift }] },
        ]}
      >
        {heading ? <Text style={styles.liftedHeading}>{heading}</Text> : null}
        {children}
        {note ? <Text style={styles.liftedNote}>{note}</Text> : null}
      </View>
    </View>
  );
}

/** What goes before a lifted menu's row: a short mark, such as H1, or a picture. */
export type RowMark = { text: string } | { picture: PictureName };

/** One row of a lifted menu, named by its `title`, after its `mark` and before a `hint`, such as
 *  the Markdown or the keys that do the same. `highlighted` while Return takes it. Dimmed and
 *  doing nothing while it's `off`, with a line saying why. */
export function LiftedMenuItem({
  title,
  mark,
  hint,
  highlighted = false,
  off,
  onPress,
}: {
  title: string;
  mark: RowMark;
  hint?: string;
  highlighted?: boolean;
  off?: string;
  onPress: () => void;
}) {
  const dimmed = off === undefined ? null : textState.off;
  return (
    <Pressable
      accessibilityRole="menuitem"
      accessibilityLabel={title}
      accessibilityHint={off}
      aria-disabled={off !== undefined}
      aria-selected={highlighted}
      disabled={off !== undefined}
      onPress={onPress}
      style={({ pressed }) => [
        styles.liftedItem,
        highlighted ? styles.highlighted : null,
        pressed ? styles.pressed : null,
      ]}
    >
      <View style={styles.liftedMark}>
        {"text" in mark ? (
          <Text style={[text.tag, dimmed]}>{mark.text}</Text>
        ) : (
          <Picture
            picture={mark.picture}
            size={sizes.icon.button}
            colour={off === undefined ? colours.strong : colours.faint}
          />
        )}
      </View>
      <View style={styles.liftedTitle}>
        <Text style={[text.smallButton, dimmed]} numberOfLines={1}>
          {title}
        </Text>
        {off === undefined ? null : <Text style={text.detail}>{off}</Text>}
      </View>
      {hint && off === undefined ? <Text style={text.detail}>{hint}</Text> : null}
    </Pressable>
  );
}

const sliding: MovedLook = {
  translateX: { at: [0, 1], is: [0, sizes.toggle.width - sizes.toggle.height] },
};
const lifting = { at: [0, 1], is: [liftedMenu.scale, 1] };
const fading: MovedLook = { opacity: { at: [0, 1], is: [0, 1] } };
const liftingDown: MovedLook = {
  ...fading,
  translateY: { at: [0, 1], is: [-liftedMenu.rise, 0] },
  scale: lifting,
};
const liftingUp: MovedLook = {
  ...fading,
  translateY: { at: [0, 1], is: [liftedMenu.rise, 0] },
  scale: lifting,
};

const switchWidth = (sizes.panel * 3) / 4;

const styles = StyleSheet.create({
  fromTop: { transformOrigin: "left top" },
  fromBottom: { transformOrigin: "left bottom" },
  going: { pointerEvents: "none" },
  overLine: { position: "absolute", left: 0 },
  lifted: {
    paddingBottom: spacing.extraSmall,
    backgroundColor: colours.sticker,
    borderRadius: radii.menu,
    boxShadow: boxShadow(depth.lifted),
  },
  liftedHeading: {
    ...text.label,
    paddingTop: spacing.small,
    paddingBottom: spacing.extraSmall,
    paddingHorizontal: spacing.medium,
  },
  liftedNote: {
    ...text.detail,
    paddingTop: spacing.small,
    paddingHorizontal: spacing.medium,
  },
  liftedItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.small,
    minHeight: sizes.typing.menu.row,
    paddingHorizontal: spacing.medium,
  },
  liftedMark: { width: sizes.typing.menu.mark, alignItems: "center" },
  liftedTitle: { flex: 1, paddingVertical: spacing.extraSmall },
  highlighted: { backgroundColor: colours.picked },
  more: {
    width: sizes.touchTarget,
    height: sizes.touchTarget,
    marginRight: -(sizes.touchTarget - sizes.icon.large) / 2,
    alignItems: "center",
    justifyContent: "center",
  },
  picture: {
    width: sizes.touchTarget,
    height: sizes.touchTarget,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.round,
  },
  reach: { position: "absolute", top: 0, bottom: 0, width: 0 },
  under: { ...sheet, position: "absolute", top: "100%", right: 0 },
  underStart: { right: undefined, left: 0 },
  items: { minWidth: sizes.panel / 2, paddingVertical: spacing.extraSmall },
  wideItems: { width: sizes.panel },
  detailed: { flexDirection: "row", alignItems: "center", gap: spacing.small },
  itemWords: { flex: 1, minWidth: 0 },
  marked: { color: colours.blue },
  section: {
    marginTop: spacing.extraSmall,
    borderTopColor: colours.rule,
    borderTopWidth: lines.hairline,
  },
  sectionHeading: {
    ...text.label,
    paddingHorizontal: spacing.medium,
    paddingTop: spacing.small,
    paddingBottom: spacing.extraSmall,
  },
  heading: {
    ...text.detail,
    paddingHorizontal: spacing.medium,
    paddingTop: spacing.small,
    paddingBottom: spacing.extraSmall,
  },
  note: {
    marginTop: spacing.extraSmall,
    paddingHorizontal: spacing.medium,
    paddingTop: spacing.small,
    paddingBottom: spacing.extraSmall,
    borderTopColor: colours.rule,
    borderTopWidth: lines.hairline,
  },
  noteText: { ...text.detail, maxWidth: switchWidth - 2 * spacing.medium },
  panel: { width: sizes.panel, maxHeight: sizes.panel },
  inside: { gap: spacing.small, padding: spacing.small },
  item: { ...choice, borderRadius: radii.sticker },
  switchItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.medium,
    minWidth: switchWidth,
  },
  switchTitle: { flex: 1 },
  toggle: {
    width: sizes.toggle.width,
    height: sizes.toggle.height,
    padding: (sizes.toggle.height - sizes.toggle.knob) / 2,
    borderRadius: radii.round,
    backgroundColor: colours.rule,
  },
  toggleOn: { backgroundColor: colours.black },
  knob: {
    width: sizes.toggle.knob,
    height: sizes.toggle.knob,
    borderRadius: radii.round,
    backgroundColor: colours.sticker,
    boxShadow: boxShadow(depth.stuck),
  },
  pressed: { backgroundColor: colours.shade },
});
