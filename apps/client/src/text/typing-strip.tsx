import { createContext, use, useLayoutEffect, useState, useSyncExternalStore } from "react";
import { Keyboard, StyleSheet, Text, View } from "react-native";
import { Lifted } from "../design/menu";
import { Picture } from "../design/pictures";
import { text, textState } from "../design/styles";
import { colours, lines, sizes, spacing, weights } from "../design/tokens";
import { useTouchKeyboard } from "../shell/touch-keyboard";
import { useKeepFocus } from "./keep-focus";
import { kindName } from "./line-choices";
import { KindsMenu, ToolButton } from "./line-tools";
import type { LineTyping } from "./line-typing";
import { takesStyles } from "./lines";

/** The typing the strip over a touch keyboard acts on: the lines whose field has the keyboard's
 *  focus, if any. Only the strip follows it, so that typing never renders the frame around the
 *  views. */
export class TypingStrips {
  #owner: object | null = null;
  #typing: LineTyping | null = null;
  #listeners = new Set<() => void>();

  /** Makes the strip act on `typing`, the lines of `owner`. */
  show(owner: object, typing: LineTyping): void {
    this.#owner = owner;
    this.#typing = typing;
    this.#tell();
  }

  /** Takes the strip off the lines of `owner`, if it's on them. */
  hide(owner: object): void {
    if (this.#owner !== owner) return;
    this.#owner = null;
    this.#typing = null;
    this.#tell();
  }

  now = (): LineTyping | null => this.#typing;

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  #tell() {
    for (const listener of this.#listeners) listener();
  }
}

/** Where lines say they're typed, for the strip over a touch keyboard. Without it, there's none. */
export const TypingStripsContext = createContext<TypingStrips | null>(null);

/** Puts the strip over a touch keyboard on `typing` while it's `active`, as when the keyboard's
 *  focus is in one of its lines. */
export function useTypingStrip(typing: LineTyping, active: boolean): void {
  const strips = use(TypingStripsContext);
  const [owner] = useState(() => ({}));
  useLayoutEffect(() => {
    if (!strips) return;
    if (active) strips.show(owner, typing);
    else strips.hide(owner);
  });
  useLayoutEffect(() => () => strips?.hide(owner), [strips, owner]);
}

/** The strip over a touch keyboard while lines are typed with one, and none with a hardware
 *  keyboard: +, Aa with the line's kind, outdent, indent, bold, italic, the date in a task where
 *  the place picks one, Open where the line opens, and Done. Lay it over the whole frame. */
export function TypingStripLayer({ strips }: { strips: TypingStrips }) {
  const typing = useSyncExternalStore(strips.subscribe, strips.now, strips.now);
  const keyboard = useTouchKeyboard();
  const line = typing?.lines.find(({ id }) => id === typing.caretLineId);
  const shown = keyboard > 0 && typing !== null && line !== undefined;
  return (
    <View style={[styles.layer, { bottom: keyboard }]}>
      {typing && line ? (
        <Lifted shown={shown} from="above" style={styles.lifted}>
          <Strip typing={typing} lineId={line.id} />
        </Lifted>
      ) : null}
    </View>
  );
}

function Strip({ typing, lineId }: { typing: LineTyping; lineId: string }) {
  const keep = useKeepFocus();
  const line = typing.lines.find(({ id }) => id === lineId);
  if (!line) return null;
  const { menu } = typing;
  const adding = menu?.kind === "kinds" && menu.from === "strip" ? menu : null;
  const styled = takesStyles(line.kind);
  const { date } = typing;
  const name = kindName(line.kind);
  const turns = typing.turns(lineId);
  const off = turns ? null : textState.off;
  return (
    <View {...keep}>
      <View style={styles.adding}>
        <Lifted shown={adding !== null} from="above">
          {adding ? <KindsMenu typing={typing} menu={adding} /> : null}
        </Lifted>
      </View>
      <View accessibilityRole="toolbar" aria-label="Typing" style={styles.strip}>
        <ToolButton
          wide
          label="Add a line, or turn this one into another kind"
          expanded={adding !== null}
          onPress={() => (adding ? typing.closeMenu() : typing.openKinds("strip"))}
        >
          <Picture picture="add" size={sizes.icon.round} colour={colours.strong} />
        </ToolButton>
        <ToolButton
          wide
          label={`Kind of line: ${name}. Tap for the next`}
          disabled={!turns}
          onPress={typing.nextKind}
        >
          <Text style={[styles.kind, off]}>Aa</Text>
          <Text style={[styles.kindName, off]}>{name}</Text>
        </ToolButton>
        <View style={styles.rule} />
        <ToolButton
          wide
          label="Outdent"
          disabled={!typing.canStep(lineId, -1)}
          onPress={() => typing.step(lineId, -1)}
        >
          <Picture
            picture="outdent"
            size={sizes.icon.large}
            colour={typing.canStep(lineId, -1) ? colours.strong : colours.faint}
          />
        </ToolButton>
        <ToolButton
          wide
          label="Indent"
          disabled={!typing.canStep(lineId, 1)}
          onPress={() => typing.step(lineId, 1)}
        >
          <Picture
            picture="indent"
            size={sizes.icon.large}
            colour={typing.canStep(lineId, 1) ? colours.strong : colours.faint}
          />
        </ToolButton>
        <View style={styles.rule} />
        <ToolButton wide label="Bold" disabled={!styled} onPress={() => typing.toggleStyle("bold")}>
          <Text style={[styles.bold, styled ? null : textState.off]}>B</Text>
        </ToolButton>
        <ToolButton
          wide
          label="Italic"
          disabled={!styled}
          onPress={() => typing.toggleStyle("italic")}
        >
          <Text style={[styles.italic, styled ? null : textState.off]}>I</Text>
        </ToolButton>
        {date && line.kind === "task" ? (
          <>
            <View style={styles.rule} />
            <ToolButton wide label="Date" onPress={() => date(lineId)}>
              <Picture picture="calendar" size={sizes.icon.large} colour={colours.strong} />
            </ToolButton>
          </>
        ) : null}
        {typing.opens(lineId) ? (
          <ToolButton wide label="Open" onPress={() => typing.open(lineId)}>
            <Picture picture="next" size={sizes.icon.large} colour={colours.strong} />
          </ToolButton>
        ) : null}
        <View style={styles.space} />
        <ToolButton
          wide
          label="Done: put the keyboard away"
          onPress={() => {
            typing.finish();
            Keyboard.dismiss();
          }}
        >
          <Text style={styles.done}>Done</Text>
        </ToolButton>
      </View>
    </View>
  );
}

const { strip } = sizes.typing;

const styles = StyleSheet.create({
  layer: { position: "absolute", left: 0, right: 0, height: 0, pointerEvents: "box-none" },
  lifted: { position: "absolute", left: 0, right: 0, bottom: 0 },
  adding: { position: "absolute", left: spacing.small, bottom: strip.height + spacing.small },
  strip: {
    flexDirection: "row",
    alignItems: "center",
    height: strip.height,
    paddingHorizontal: spacing.small,
    backgroundColor: colours.sticker,
    borderTopColor: colours.rule,
    borderTopWidth: lines.hairline,
  },
  rule: {
    width: lines.hairline,
    height: strip.rule,
    marginHorizontal: spacing.extraSmall,
    backgroundColor: colours.rule,
  },
  space: { flex: 1 },
  kind: text.tag,
  kindName: text.detail,
  bold: { ...text.button, fontWeight: weights.bold },
  italic: { ...text.button, fontStyle: "italic" },
  done: { ...text.smallButton, ...textState.chosen },
});
