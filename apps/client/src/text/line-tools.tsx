import { type ReactNode, useLayoutEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View, type ViewProps } from "react-native";
import { Sinking } from "../design/buttons";
import { LiftedMenu, LiftedMenuItem } from "../design/menu";
import { Motion, MovedView } from "../design/motion-value";
import type { MovedLook } from "../design/moved-look";
import { Picture } from "../design/pictures";
import { text, textState } from "../design/styles";
import { boxShadow, colours, depth, paces, radii, sizes, spacing, weights } from "../design/tokens";
import { inertOnWeb } from "../shell/inert";
import type { HandleFit } from "./handle-room";
import { useKeepFocus } from "./keep-focus";
import type { LineChoice } from "./line-choices";
import type { LineMenu, LineTyping } from "./line-typing";

/** Lays its children out in screen points from a point of the lines, whatever the zoom of a page
 *  they're on, where `scale` screen points are one of the lines' points: at `left` and `top` in the
 *  lines' points, `under` the point or above it. */
export function InScreenPoints({
  left,
  top,
  scale,
  under = true,
  level,
  children,
}: {
  left: number;
  top: number;
  scale: number;
  under?: boolean;
  level?: number;
  children: ReactNode;
}) {
  return (
    <View
      style={[
        styles.point,
        under ? styles.fromTop : styles.fromBottom,
        { left, top, zIndex: level, transform: [{ scale: 1 / scale }] },
      ]}
    >
      {children}
    </View>
  );
}

/** The menu of kinds open over the lines, to choose what the line `menu` names becomes, its
 *  highlighted choice the one Return takes, under the menu's heading and over its note, if any.
 *  A choice says its keys beside it. */
export function KindsMenu({
  typing,
  menu,
}: {
  typing: LineTyping;
  menu: Extract<LineMenu, { kind: "kinds" }>;
}) {
  const keep = useKeepFocus();
  const adding = (menu.from === "strip" || menu.from === "add") && menu.heading === undefined;
  return (
    <View {...keep}>
      <LiftedMenu
        label={adding ? "Add a line" : (menu.heading ?? "Turn into")}
        heading={adding ? undefined : (menu.heading ?? "Turn into")}
        note={menu.note}
        wide={menu.choices.some((choice) => "extra" in choice && choice.extra.shortcut)}
      >
        {menu.choices.map((choice, index) => (
          <LiftedMenuItem
            key={nameOf(choice)}
            title={nameOf(choice)}
            mark={"kind" in choice ? { text: choice.kind.mark } : { picture: choice.extra.picture }}
            hint={hintOf(choice)}
            highlighted={index === menu.highlight}
            onPress={() => typing.choose(choice)}
          />
        ))}
      </LiftedMenu>
    </View>
  );
}

function hintOf(choice: LineChoice): string | undefined {
  if ("extra" in choice) return choice.extra.shortcut?.said;
  return choice.kind.start === "" ? undefined : choice.kind.start;
}

/** The menu of a line, opened by its grip: turn it into another kind, dimmed saying why where the
 *  place keeps its kind, open it if it's a task the place opens, or delete it with what's under
 *  it. */
export function LineMenuOf({ typing, lineId }: { typing: LineTyping; lineId: string }) {
  const keep = useKeepFocus();
  const kept = typing.keeps(lineId);
  return (
    <View {...keep}>
      <LiftedMenu label="This line">
        {typing.turns(lineId) || kept !== null ? (
          <LiftedMenuItem
            title="Turn into"
            mark={{ text: "Aa" }}
            hint="›"
            off={kept ?? undefined}
            onPress={() => typing.openKinds("handle", lineId)}
          />
        ) : null}
        {typing.opens(lineId) ? (
          <LiftedMenuItem
            title="Open"
            mark={{ text: "›" }}
            hint="⌘ Return"
            onPress={() => typing.open(lineId)}
          />
        ) : null}
        <LiftedMenuItem title="Delete" mark={{ text: "⌫" }} onPress={() => typing.remove(lineId)} />
      </LiftedMenu>
    </View>
  );
}

/** The handle in a line's margin while `shown`, as wide as `fit` says, named by `words`: + adds
 *  below, its menu open while `adding`, and the grip opens the line's menu, lifts it as `grip` lets
 *  it, or moves it for a screen reader. Fades in at Fade, out at Fade out, then takes no touches. */
export function LineHandle({
  shown,
  fit,
  words,
  open,
  adding,
  grip,
  onAdd,
  onGrip,
  onMove,
}: {
  shown: boolean;
  fit: HandleFit;
  words: string;
  open: boolean;
  adding: boolean;
  grip: ViewProps;
  onAdd: () => void;
  onGrip: () => void;
  onMove: (by: 1 | -1) => void;
}) {
  const [showing] = useState(() => new Motion(shown ? 1 : 0));
  const keep = useKeepFocus();
  useLayoutEffect(() => {
    showing.to(shown ? 1 : 0, shown ? paces.fade : paces.fadeOut);
  }, [shown, showing]);
  const named = words.trim() === "" ? "this line" : words;
  return (
    <MovedView
      motion={showing}
      look={fadingIn}
      style={[styles.handle, { paddingRight: fit.gap }, shown ? null : styles.away]}
    >
      <View {...keep} aria-hidden={!shown} style={styles.handleRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Add a line below ${named}`}
          aria-expanded={adding || undefined}
          onPress={onAdd}
          style={[styles.add, { width: fit.add }]}
        >
          <Picture picture="add" size={sizes.icon.round} colour={colours.faint} />
        </Pressable>
        <View {...grip}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Move ${named}, or open its menu`}
            accessibilityActions={moves}
            onAccessibilityAction={({ nativeEvent }) => {
              if (nativeEvent.actionName === "moveUp") onMove(-1);
              if (nativeEvent.actionName === "moveDown") onMove(1);
            }}
            aria-haspopup="menu"
            aria-expanded={open}
            onPress={onGrip}
            style={[styles.grip, { width: fit.grip }]}
          >
            <View {...inertOnWeb(true)} style={styles.past}>
              <Picture picture="grip" size={sizes.icon.large} colour={colours.faint} />
            </View>
          </Pressable>
        </View>
      </View>
    </MovedView>
  );
}

/** The small strip lifted over selected words: turn the line into another kind, while it `turns`,
 *  bold and italic. */
export function WordsStrip({
  typing,
  turns,
  styles: takesStyles,
}: {
  typing: LineTyping;
  turns: boolean;
  styles: boolean;
}) {
  const keep = useKeepFocus();
  return (
    <View {...keep} accessibilityRole="toolbar" aria-label="Selected words" style={styles.words}>
      <ToolButton label="Turn into" disabled={!turns} onPress={() => typing.openKinds("words")}>
        <Text style={[text.tag, turns ? null : textState.off]}>Aa ▾</Text>
      </ToolButton>
      <ToolButton label="Bold" disabled={!takesStyles} onPress={() => typing.toggleStyle("bold")}>
        <Text style={[styles.bold, takesStyles ? null : textState.off]}>B</Text>
      </ToolButton>
      <ToolButton
        label="Italic"
        disabled={!takesStyles}
        onPress={() => typing.toggleStyle("italic")}
      >
        <Text style={[styles.italic, takesStyles ? null : textState.off]}>I</Text>
      </ToolButton>
    </View>
  );
}

/** A tool on a strip over typing, such as Bold, named by `label` for screen readers: what it shows,
 *  with no outline, sinking as it's pressed, `wide` on the strip over the keyboard. Faint and off
 *  while `disabled`. */
export function ToolButton({
  label,
  wide = false,
  disabled = false,
  expanded,
  onPress,
  children,
}: {
  label: string;
  wide?: boolean;
  disabled?: boolean;
  expanded?: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <Sinking
      accessibilityRole="button"
      accessibilityLabel={label}
      aria-disabled={disabled}
      aria-expanded={expanded}
      disabled={disabled}
      onPress={onPress}
      look={(pressed) => [
        wide ? styles.stripTool : styles.wordsTool,
        pressed || expanded ? styles.pressedTool : null,
      ]}
    >
      {children}
    </Sinking>
  );
}

/** The name of a choice in a menu of kinds. */
export function nameOf(choice: LineChoice): string {
  return "kind" in choice ? choice.kind.name : choice.extra.name;
}

const fadingIn: MovedLook = { opacity: { at: [0, 1], is: [0, 1] } };

const moves = [
  { name: "moveUp", label: "Move up" },
  { name: "moveDown", label: "Move down" },
];

const { handle, words, strip } = sizes.typing;

const styles = StyleSheet.create({
  point: { position: "absolute", width: 0, height: 0 },
  fromTop: { transformOrigin: "left top" },
  fromBottom: { transformOrigin: "left bottom" },
  handle: {
    position: "absolute",
    right: 0,
    top: -handle.height / 2,
    height: handle.height,
  },
  away: { pointerEvents: "none" },
  past: { pointerEvents: "none" },
  handleRow: { flexDirection: "row", alignItems: "center" },
  add: { height: handle.height, alignItems: "center", justifyContent: "center" },
  grip: { height: handle.height, alignItems: "center", justifyContent: "center" },
  words: {
    position: "absolute",
    left: 0,
    bottom: spacing.extraSmall,
    flexDirection: "row",
    alignItems: "center",
    height: words.height,
    paddingHorizontal: spacing.extraSmall,
    backgroundColor: colours.sticker,
    borderRadius: radii.menu,
    boxShadow: boxShadow(depth.lifted),
  },
  wordsTool: {
    minWidth: words.button,
    height: words.button,
    paddingHorizontal: spacing.small,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.menu,
  },
  stripTool: {
    flexDirection: "row",
    gap: spacing.extraSmall,
    minWidth: strip.button,
    height: strip.press,
    paddingHorizontal: spacing.small,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.menu,
  },
  pressedTool: { backgroundColor: colours.shade },
  bold: { ...text.button, fontWeight: weights.bold },
  italic: { ...text.button, fontStyle: "italic" },
});
