import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { type HostInstance, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Picture, type PictureName } from "./pictures";
import { choice, sheet, text, textState } from "./styles";
import { colours, lines, radii, sizes, spacing } from "./tokens";

/** A menu at the end of a view's title row, opened by its dots, named by `label` for screen
 *  readers, such as "This space: rename, change its colour or archive". While it's `open`, its `children` lie under
 *  it: its items, or what one of them opened in their place. Faint and off while `disabled`. */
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

/** A title menu's items, listed under its dots, with a `note` under them when there's something
 *  to say about what the menu is for, such as where a space's calendar stands. */
export function MenuItems({ note, children }: { note?: string; children: ReactNode }) {
  return (
    <View style={[styles.under, styles.items]}>
      <View accessibilityRole="menu">{children}</View>
      {note ? <Text style={styles.note}>{note}</Text> : null}
    </View>
  );
}

/** One of a title menu's items, named by its `title`. */
export function MenuItem({ title, onPress }: { title: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="menuitem"
      onPress={onPress}
      style={({ pressed }) => [styles.item, pressed ? styles.pressed : null]}
    >
      <Text style={text.message}>{title}</Text>
    </Pressable>
  );
}

/** What an item of a title menu opened, under its dots in the items' place, such as a field to
 *  rename what the menu is for, or what a picture menu holds, with a `heading` when it says what
 *  it's for. It scrolls when it's taller than a panel is wide. */
export function MenuPanel({ heading, children }: { heading?: string; children: ReactNode }) {
  return (
    <View style={[styles.under, styles.panel]}>
      <ScrollView contentContainerStyle={styles.inside}>
        {heading ? <Text style={[text.message, textState.chosen]}>{heading}</Text> : null}
        {children}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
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
  items: { minWidth: sizes.panel / 2, paddingVertical: spacing.extraSmall },
  note: {
    ...text.detail,
    maxWidth: sizes.panel / 2,
    marginTop: spacing.extraSmall,
    paddingHorizontal: spacing.medium,
    paddingTop: spacing.small,
    paddingBottom: spacing.extraSmall,
    borderTopColor: colours.rule,
    borderTopWidth: lines.hairline,
  },
  panel: { width: sizes.panel, maxHeight: sizes.panel },
  inside: { gap: spacing.small, padding: spacing.small },
  item: { ...choice, borderRadius: radii.sticker },
  pressed: { backgroundColor: colours.shade },
});
