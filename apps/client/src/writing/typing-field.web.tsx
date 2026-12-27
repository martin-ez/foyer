import {
  type ClipboardEvent,
  type CSSProperties,
  type FocusEvent,
  type KeyboardEvent,
  use,
  useEffect,
  useLayoutEffect,
  useRef,
} from "react";
import type { HostInstance, ViewProps } from "react-native";
import { useDesign } from "../design/design";
import { fieldOver } from "../design/field-over";
import { elementOf } from "../design/moved-view";
import type { TextKind } from "../design/tokens";
import { PagePartsContext } from "../frame/parts";
import { useHousehold } from "../household/household-context";
import type { At } from "./editor";
import { useEditor, useOn, useWanted } from "./editor-context";
import { useTitleAmongLines } from "./line-beside";
import { pressedIn } from "./pressed";

const ours = "data-writes";

const touches = "--fields-take-touches";

const takesTouches = { pointerEvents: `var(${touches}, auto)` } as unknown as CSSProperties;

/** Keeps the fields in a view from taking touches while nobody types, so that a finger that rests on
 *  a row takes hold of it, and not of its words. */
export function useFieldsAtRest(view: { current: HostInstance | null }) {
  const { on } = useEditor();
  useLayoutEffect(() => {
    const look = () => {
      if (!view.current) return;
      elementOf(view.current).style.setProperty(touches, on.get() ? "auto" : "none");
    };
    look();
    return on.follow(look);
  }, [view, on]);
}

/** What makes a view start typing where it's tapped. */
export function typesWhereTapped(tapped: (event: MouseEvent) => void): ViewProps {
  return { onClick: tapped } as object;
}

/** What makes the row of an item someone can type in do so where it's tapped beside its words, which
 *  a browser does by itself. */
export function typesBesideWords(_: (event: MouseEvent) => void): ViewProps {
  return {};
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
  const field = useRef<HTMLTextAreaElement>(null);
  const parts = use(PagePartsContext);
  useTitleAmongLines(parts, at);
  const wanted = useWanted(at);
  const on = useOn(at);
  const hasPanel = on?.panel != null;
  const isOn = on !== null;

  useLayoutEffect(() => {
    if (!wanted) return;
    let frame = 0;
    const take = () => {
      const element = field.current;
      if (!element) return;
      element.focus({ preventScroll: true });
      if (document.activeElement === element) {
        element.setSelectionRange(wanted.from, wanted.to);
        editor.took(wanted);
      } else frame = requestAnimationFrame(take);
    };
    take();
    return () => cancelAnimationFrame(frame);
  }, [editor, wanted]);
  useLayoutEffect(() => {
    if (hasPanel || (!isOn && editor.on.get() === null)) field.current?.blur();
  }, [editor, hasPanel, isOn]);

  useEffect(() => {
    const element = field.current;
    const undo = (event: InputEvent) => {
      if (event.inputType !== "historyUndo") return;
      event.preventDefault();
      editor.takeBack();
    };
    element?.addEventListener("beforeinput", undo);
    return () => element?.removeEventListener("beforeinput", undo);
  }, [editor]);

  const pressed = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) return;
    const { selectionStart: from, selectionEnd: to } = event.currentTarget;
    if (!pressedIn(editor, parts, at, event, { from, to })) return;
    event.preventDefault();
    event.stopPropagation();
  };
  const pasted = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const { files, types } = event.clipboardData;
    const spot = editor.spot();
    if (files.length === 0 || types.includes("text/plain") || !spot) return;
    event.preventDefault();
    editor.pictures.add(spot, [...files]);
  };
  const left = ({ relatedTarget }: FocusEvent) => {
    const on = editor.on.get();
    const goesOn = relatedTarget instanceof Element && relatedTarget.hasAttribute(ours);
    if (on?.id !== at.id || on.panel || goesOn || editor.wanted.get() || !document.hasFocus()) {
      return;
    }
    editor.stop();
  };
  return (
    <textarea
      ref={field}
      {...{ [ours]: "" }}
      aria-label={label}
      rows={1}
      spellCheck
      autoCapitalize="sentences"
      enterKeyHint="enter"
      value={shown}
      onChange={({ target }) => editor.type(at.id, target.value, target.selectionEnd)}
      onFocus={({ target }) => {
        if (!editor.enter(at, target.selectionStart, target.selectionEnd)) target.blur();
      }}
      onSelect={({ currentTarget: { selectionStart, selectionEnd } }) =>
        editor.choose(at.id, selectionStart, selectionEnd)
      }
      onKeyDown={pressed}
      onPaste={pasted}
      onBlur={left}
      style={{
        ...fieldOver(text[kind], colours.pens[household.penOf(household.memberId)]),
        ...takesTouches,
      }}
    />
  );
}
