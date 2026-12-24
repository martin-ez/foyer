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
import { lineBeside } from "./line-beside";
import { isUndo } from "./undo-key";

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
    const { key, metaKey, ctrlKey, altKey, shiftKey, repeat, nativeEvent } = event;
    if (nativeEvent.isComposing) return;
    const element = event.currentTarget;
    editor.choose(at.id, element.selectionStart, element.selectionEnd);
    const isDone = () => {
      event.preventDefault();
      event.stopPropagation();
    };
    if (isUndo(nativeEvent)) {
      isDone();
      return editor.takeBack();
    }
    const asked = { d: "date", enter: "page" }[key.toLowerCase()];
    if ((metaKey || ctrlKey) && !altKey && !shiftKey && asked) {
      isDone();
      return asked === "date" ? editor.giveDate() : editor.goInto();
    }
    if (metaKey || ctrlKey) {
      const style = { b: "bold", i: "italic" }[key.toLowerCase()];
      if (style !== "bold" && style !== "italic") return;
      event.preventDefault();
      editor.setStyle(style);
      return;
    }
    if (!at.isTitle && key === "Tab" && !altKey) {
      isDone();
      return shiftKey ? editor.takeOut() : editor.putInside();
    }
    if (!at.isTitle && altKey && !shiftKey && (key === "ArrowUp" || key === "ArrowDown")) {
      isDone();
      return editor.step(key === "ArrowUp" ? "up" : "down");
    }
    if (altKey || (shiftKey && key !== "Enter")) return;
    if (editor.press(key, repeat)) return isDone();
    const way = { ArrowUp: "up", ArrowDown: "down" }[key];
    if (way !== "up" && way !== "down") return;
    if (element.selectionStart !== element.selectionEnd) return;
    const caret = element.selectionStart;
    const from = { id: at.isTitle ? null : at.id, caret };
    const next = lineBeside(parts, from, way, (id) => editor.canWriteRow(id));
    if (!next) return;
    isDone();
    editor.goToRow(at.paper, next.id, next.caret);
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
