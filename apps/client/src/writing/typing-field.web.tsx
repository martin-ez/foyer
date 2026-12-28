import {
  type ClipboardEvent,
  type CSSProperties,
  type FocusEvent,
  type FormEvent,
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
import { bringFieldTo, fieldIn, isField, putFieldIn, sayIn } from "./field-places";
import { useTitleAmongLines } from "./line-beside";
import { pressedIn } from "./pressed";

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
  const place = useRef<HTMLDivElement>(null);
  const parts = use(PagePartsContext);
  useTitleAmongLines(parts, at);
  const wanted = useWanted(at);
  const on = useOn(at);
  const hasPanel = on?.panel != null;
  const isOn = on !== null;
  const { id } = at;

  useLayoutEffect(() => (place.current ? putFieldIn(place.current) : undefined), []);
  const says = useRef({ words: shown, label });
  const sayShown = () => {
    const field = fieldIn(place.current);
    if (field) sayIn(field, says.current);
  };
  useLayoutEffect(() => {
    says.current = { words: shown, label };
    sayShown();
  });
  useLayoutEffect(() => {
    if (!wanted) return;
    let frame = 0;
    const take = () => {
      if (!place.current) return;
      bringFieldTo(place.current);
      const field = fieldIn(place.current);
      field?.focus({ preventScroll: true });
      if (field && document.activeElement === field) {
        field.setSelectionRange(wanted.from, wanted.to);
        editor.took(wanted);
      } else frame = requestAnimationFrame(take);
    };
    take();
    return () => cancelAnimationFrame(frame);
  }, [editor, wanted]);
  useLayoutEffect(() => {
    if (hasPanel || (!isOn && editor.on.get() === null)) fieldIn(place.current)?.blur();
  }, [editor, hasPanel, isOn]);
  useLayoutEffect(() => {
    if (!isOn) return;
    const chosen = () => {
      const field = fieldIn(place.current);
      if (field && document.activeElement === field) {
        editor.choose(id, field.selectionStart, field.selectionEnd);
      }
    };
    document.addEventListener("selectionchange", chosen);
    return () => document.removeEventListener("selectionchange", chosen);
  }, [editor, id, isOn]);

  useEffect(() => {
    const element = place.current;
    const undo = (event: InputEvent) => {
      if (event.inputType !== "historyUndo") return;
      event.preventDefault();
      editor.takeBack();
    };
    element?.addEventListener("beforeinput", undo);
    return () => element?.removeEventListener("beforeinput", undo);
  }, [editor]);

  const typed = ({ target }: FormEvent) => {
    if (!isField(target)) return;
    editor.type(id, target.value, target.selectionEnd);
    queueMicrotask(sayShown);
  };
  const pressed = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing || !isField(event.target)) return;
    const { selectionStart: from, selectionEnd: to } = event.target;
    if (!pressedIn(editor, parts, at, event, { from, to })) return;
    event.preventDefault();
    event.stopPropagation();
  };
  const pasted = (event: ClipboardEvent) => {
    const { files, types } = event.clipboardData;
    const spot = editor.spot();
    if (files.length === 0 || types.includes("text/plain") || !spot) return;
    event.preventDefault();
    editor.pictures.add(spot, [...files]);
  };
  const entered = ({ target }: FocusEvent) => {
    if (!isField(target)) return;
    if (!editor.enter(at, target.selectionStart, target.selectionEnd)) target.blur();
  };
  const left = ({ relatedTarget }: FocusEvent) => {
    const on = editor.on.get();
    const goesOn = isField(relatedTarget);
    if (on?.id !== id || on.panel || goesOn || editor.wanted.get() || !document.hasFocus()) {
      return;
    }
    editor.stop();
  };
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: these come from the field that's in it.
    <div
      ref={place}
      onInput={typed}
      onKeyDown={pressed}
      onPaste={pasted}
      onFocus={entered}
      onBlur={left}
      style={{
        ...fieldOver(text[kind], colours.pens[household.penOf(household.memberId)]),
        ...takesTouches,
      }}
    />
  );
}
