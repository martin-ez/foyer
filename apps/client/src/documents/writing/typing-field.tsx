import { use, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  type GestureResponderEvent,
  type HostInstance,
  StyleSheet,
  type ViewProps,
} from "react-native";
import {
  letRowsTakeTouches,
  type PressedKey,
  WritingField,
  type WritingFieldHandle,
} from "../../../modules/documents";
import { useDesign } from "../design/design";
import type { TextKind } from "../design/tokens";
import { PagePartsContext } from "../frame/parts";
import { Store, useStore } from "../frame/store";
import { useHousehold, useRead } from "../household/household-context";
import { lettersOf } from "../ipad/letters";
import { pressOnPage } from "../ipad/pressed-keys";
import { followTapsElsewhere, keepsTyping } from "../ipad/taps";
import { typedOver } from "../ipad/typed-over";
import type { At, WantedCaret } from "./editor";
import { useEditor, useOn, useWanted } from "./editor-context";
import { useTitleAmongLines } from "./line-beside";
import { pressedIn } from "./pressed";
import { shownIn } from "./words";

let rowsTakeTouches = false;

/** Keeps the fields in a view from taking touches while nobody types, so that a finger that rests on
 *  a row takes hold of it, and not of its words. */
export function useFieldsAtRest(_: { current: HostInstance | null }) {
  const { on } = useEditor();
  useLayoutEffect(() => {
    const look = () => {
      const isTyping = on.get() !== null;
      if (isTyping === rowsTakeTouches) return;
      rowsTakeTouches = isTyping;
      letRowsTakeTouches(isTyping);
    };
    look();
    return on.follow(look);
  }, [on]);
}

/** What makes a view start typing where it's tapped, but for its field, which does that itself. */
export function typesWhereTapped(tapped: (event: MouseEvent) => void): ViewProps {
  return {
    ...keepsTyping,
    onStartShouldSetResponder: () => true,
    onResponderRelease: ({ target, nativeEvent }: GestureResponderEvent) => {
      if ((target as unknown as HTMLElement).tagName.endsWith("_WritingField")) return;
      const { pageX: clientX, pageY: clientY } = nativeEvent;
      tapped({ target: null, clientX, clientY } as unknown as MouseEvent);
    },
  };
}

/** The field that changes the words of a row or a title, which are drawn exactly under it. What's
 *  typed goes to the editor, and `shown` is what the words say now. */
export function TypingField({
  at,
  shown,
  kind,
  label,
}: {
  at: At;
  shown: string;
  kind: TextKind;
  label: string;
}) {
  const editor = useEditor();
  const household = useHousehold();
  const { text, colours } = useDesign();
  const field = useRef<WritingFieldHandle>(null);
  const hasCaret = useRef(false);
  const parts = use(PagePartsContext);
  useTitleAmongLines(parts, at);
  const [count] = useState(() => new Store(0));
  const seen = useStore(count);
  const asks = useAsks(useWanted(at));
  const on = useOn(at);
  const hasPanel = on?.panel != null;
  const isOn = on !== null;
  const listKeys = useListKeys(isOn);
  const letters = useMemo(() => lettersOf(text[kind]), [text, kind]);

  const leave = () => {
    if (hasCaret.current) field.current?.leave().catch(() => {});
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: `leave` only reads refs.
  useLayoutEffect(() => {
    if (hasPanel || (!isOn && editor.on.get() === null)) leave();
  }, [editor, hasPanel, isOn]);

  useEffect(() => {
    if (!isOn || hasPanel) return;
    return followTapsElsewhere(() => {
      if (editor.on.get()?.id === at.id && !editor.wanted.get()) editor.stop();
    });
  }, [editor, at.id, isOn, hasPanel]);

  const now = () => {
    const on = editor.on.get();
    if (on?.id !== at.id) return null;
    return { words: shownIn(editor.piecesOn(on)), from: on.from, to: on.to };
  };
  const pressed = (key: PressedKey, words: string, chosen: { from: number; to: number }) => {
    const here = now();
    if (!here) return;
    const { from, to } = here.words === words ? chosen : here;
    if (pressedIn(editor, parts, at, key, { from, to })) return;
    const end = { ArrowUp: 0, ArrowDown: here.words.length }[key.key];
    if (end !== undefined) editor.goTo(at, end);
    else pressOnPage(key);
  };
  return (
    <WritingField
      ref={field}
      {...keepsTyping}
      words={shown}
      seen={seen}
      caret={on ? [on.from, on.to] : []}
      asked={asks.now}
      letters={letters}
      colour={colours.pens[household.penOf(household.memberId)]}
      label={label}
      isTitle={at.isTitle}
      listKeys={listKeys}
      onTyped={({ nativeEvent: { words, before, caret, count: done } }) => {
        count.set(done);
        const here = now();
        if (!here) return;
        const wanted = editor.wanted.get();
        if (wanted?.id === at.id) editor.took(wanted);
        const next = typedOver(here, before, { words, caret });
        editor.type(at.id, next.words, next.caret);
      }}
      onChosen={({ nativeEvent: { words, from, to } }) => {
        if (now()?.words === words) editor.choose(at.id, from, to);
      }}
      onEntered={({ nativeEvent: { from, to } }) => {
        hasCaret.current = true;
        if (!editor.enter(at, from, to)) leave();
      }}
      onTook={({ nativeEvent: { asked } }) => {
        hasCaret.current = true;
        const wanted = asks.of(asked);
        if (wanted) editor.took(wanted);
        const on = editor.on.get();
        if (!on || on.panel) leave();
      }}
      onLeft={() => {
        hasCaret.current = false;
        const on = editor.on.get();
        if (on?.id === at.id && !on.panel && !editor.wanted.get()) editor.stop();
      }}
      onKey={({ nativeEvent: { words, from, to, count: done, ...key } }) => {
        count.set(done);
        pressed(key, words, { from, to });
      }}
      style={StyleSheet.absoluteFill}
    />
  );
}

/** Counts the carets a field was asked to take, so that it can tell one from the last. */
function useAsks(wanted: WantedCaret | null) {
  const last = useRef<{ count: number; wanted: WantedCaret | null }>({ count: 0, wanted: null });
  if (wanted && wanted !== last.current.wanted) {
    last.current = { count: last.current.count + 1, wanted };
  }
  const { count } = last.current;
  return {
    now: wanted ? [count, wanted.from, wanted.to] : [],
    of: (asked: number) => (last.current.count === asked ? last.current.wanted : null),
  };
}

const none: readonly string[] = [];
const upAndDown = ["ArrowUp", "ArrowDown"];
const allArrows = [...upAndDown, "ArrowLeft", "ArrowRight"];

/** The keys that go through the list that's open for what someone types, while they're here. */
function useListKeys(isOn: boolean): readonly string[] {
  const { slash, linking } = useEditor();
  const hasSlash = useRead(slash, (list) => isOn && list !== null);
  const hasLinking = useRead(linking, (list) => isOn && list !== null);
  return hasSlash ? allArrows : hasLinking ? upAndDown : none;
}
