import { type FocusEvent, type KeyboardEvent, useEffect, useLayoutEffect, useRef } from "react";
import { useDesign } from "../design/design";
import type { TextKind } from "../design/tokens";
import { fieldOver } from "../design/typed";
import { useHousehold } from "../household/household-context";
import type { At } from "./editor";
import { useEditor, useOn, useWanted } from "./editor-context";
import { isUndo } from "./undo-key";

const ours = "data-writes";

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
  const wanted = useWanted(at.id);
  const on = useOn(at.id);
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
    if (altKey || (shiftKey && key !== "Enter") || !editor.press(key, repeat)) return;
    isDone();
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
      onBlur={left}
      style={fieldOver(text[kind], colours.pens[household.penOf(household.memberId)])}
    />
  );
}
