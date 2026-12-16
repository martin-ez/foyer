import { useRef, useState } from "react";
import type { LineKey } from "./line-keys";
import { LineUndo } from "./line-undo";
import {
  backspaceAtStart,
  type Caret,
  canStep,
  changesHeld,
  type Line,
  type LineKind,
  type LineRules,
  moveLines,
  pickedLines,
  pickLines,
  pressReturn,
  stepIn,
  type Typing,
  toggleStyle,
  turnInto,
  typeText,
} from "./lines";
import type { Selection } from "./typed-text";

/** Where typed lines are kept, such as a page's text or a space's list, and what it does with
 *  them. The editor knows nothing else of it. */
export type LinePlace = {
  readonly rules: LineRules;
  /** The lines as stored, in their order. */
  readonly lines: readonly Line[];
  /** Whether the lines can be changed now. */
  readonly editable: boolean;
  /** The lines someone else is writing in, which nothing here changes meanwhile. */
  readonly held?: ReadonlySet<string>;
  /** Makes the lines stored these, as one action. */
  write(lines: readonly Line[]): void;
  /** Keeps what's typed in a line, to save once typing pauses. */
  type(line: Line): void;
  /** Saves what's typed in a line now, as the caret leaves it. */
  leave(lineId: string): void;
  /** Ticks or unticks a task. */
  tick?(lineId: string): void;
  /** Opens a task. */
  open?(lineId: string): void;
  /** Stops typing, as Escape does. */
  finish(): void;
};

/** A request to put the caret in a line, at a selection. Each new request has a new serial. */
export type FocusRequest = { lineId: string; selection: Selection; serial: number };

/** Typing in a place's lines: the lines shown, with what's typed in the caret's line, and what the
 *  keyboard, the fingers and the tools around the lines do to them. */
export type LineTyping = {
  readonly lines: readonly Line[];
  /** The line the caret is in, or null. */
  readonly caretLineId: string | null;
  /** The ids of the lines picked whole. */
  readonly picked: ReadonlySet<string>;
  readonly focusRequest: FocusRequest | null;
  /** The caret's line and selection now, or null. */
  caret(): Caret | null;
  /** Puts the caret in a line, at a selection, and the keyboard's focus with it. */
  caretAt(lineId: string, selection: Selection): void;
  /** Hears that a line's field took the keyboard's focus. */
  focus(lineId: string): void;
  /** Hears where the selection is in a line. */
  select(lineId: string, selection: Selection): void;
  /** Hears that a line's field lost the keyboard's focus. */
  leave(lineId: string): void;
  /** Takes the text the keyboard left in a line. */
  change(lineId: string, text: string): void;
  /** Acts on a key pressed in a line, and says whether it did, so the field doesn't too. */
  press(key: LineKey): boolean;
  /** Steps a line in or out, as a swipe along it does, and says whether it stepped. */
  step(lineId: string, by: 1 | -1): boolean;
  /** Whether a line can step in or out. */
  canStep(lineId: string, by: 1 | -1): boolean;
  /** Ticks or unticks a task by its ring. */
  tick(lineId: string): void;
  turnInto(kind: LineKind): void;
  toggleStyle(style: "bold" | "italic"): void;
  /** Takes back the last change, as ⌘Z does. */
  undo(): void;
  /** Forgets every change kept for Undo, as when the lines are changed some other way. */
  forget(): void;
  /** Lets go of the caret and forgets every change, as typing ends. */
  stop(): void;
};

/** Typing in the lines of a place, with Undo of every change since the caret came into them. */
export function useLineTyping(place: LinePlace): LineTyping {
  const [caretLineId, setCaretLineId] = useState<string | null>(null);
  const [typed, setTyped] = useState<{ lineId: string; text: string } | null>(null);
  const [picked, setPicked] = useState<Typing["picked"]>(null);
  const [focusRequest, setFocusRequest] = useState<FocusRequest | null>(null);
  const selection = useRef<Selection>({ start: 0, end: 0 });
  const [undo] = useState(() => new LineUndo());
  const serial = useRef(0);

  const lines =
    typed === null || place.held?.has(typed.lineId)
      ? place.lines
      : place.lines.map((line) =>
          line.id === typed.lineId ? { ...line, text: typed.text } : line,
        );
  const { rules } = place;

  const typingNow = (lineId = caretLineId): Typing | null =>
    lineId === null ? null : { lines, caret: { lineId, selection: selection.current }, picked };
  const requestFocus = (caret: Caret) => {
    serial.current += 1;
    setFocusRequest({ ...caret, serial: serial.current });
  };
  const show = (next: Typing) => {
    const line = next.lines.find(({ id }) => id === next.caret.lineId);
    setTyped(line ? { lineId: line.id, text: line.text } : null);
    setCaretLineId(next.caret.lineId);
    setPicked(next.picked);
    selection.current = next.caret.selection;
    requestFocus(next.caret);
  };
  const apply = (before: Typing, next: Typing, typed = true): boolean => {
    if (next === before) {
      if (!typed) requestFocus(before.caret);
      return false;
    }
    if (!place.editable) return true;
    if (changesHeld(before, next, place.held)) {
      requestFocus(before.caret);
      return true;
    }
    const typingIn = onlyTextOf(before, next);
    undo.keep(before, typed ? typingIn : null, Date.now());
    if (typingIn !== null) {
      const line = next.lines.find(({ id }) => id === typingIn);
      if (!line) return true;
      setTyped({ lineId: line.id, text: line.text });
      selection.current = next.caret.selection;
      place.type(line);
      if (!typed) requestFocus(next.caret);
      return true;
    }
    place.write(next.lines);
    show(next);
    return true;
  };
  const acting = (act: (typing: Typing) => Typing, lineId?: string, typed = true): boolean => {
    const before = typingNow(lineId);
    return before ? apply(before, act(before), typed) : false;
  };
  const caretLine = () => lines.find(({ id }) => id === caretLineId);
  const undoLast = (before: Typing | null) => {
    const back = before && undo.undo(before, rules.newId);
    if (!back || !place.editable || changesHeld(before, back, place.held)) return;
    place.write(back.lines);
    show(back);
  };
  const now = typingNow();

  return {
    lines,
    caretLineId,
    picked: new Set(now ? pickedLines(now).map(({ id }) => id) : []),
    focusRequest,
    caret: () =>
      caretLineId === null ? null : { lineId: caretLineId, selection: selection.current },
    caretAt: (lineId, at) => {
      if (caretLineId !== null && caretLineId !== lineId) place.leave(caretLineId);
      const line = lines.find(({ id }) => id === lineId);
      setTyped(line ? { lineId, text: line.text } : null);
      setCaretLineId(lineId);
      setPicked(null);
      selection.current = at;
      requestFocus({ lineId, selection: at });
    },
    focus: (lineId) => {
      if (lineId === caretLineId) return;
      if (caretLineId !== null) place.leave(caretLineId);
      const line = place.lines.find(({ id }) => id === lineId);
      setTyped(line ? { lineId, text: line.text } : null);
      setCaretLineId(lineId);
      setPicked(null);
      selection.current = { start: 0, end: 0 };
    },
    select: (lineId, at) => {
      if (lineId === caretLineId) selection.current = at;
    },
    leave: (lineId) => place.leave(lineId),
    change: (lineId, text) => {
      if (lineId !== caretLineId) return;
      acting((typing) => typeText(typing, rules, text));
    },
    press: (key) => {
      const before = typingNow();
      if (!before) return false;
      const line = caretLine();
      switch (key) {
        case "return":
          apply(before, pressReturn(before, rules));
          return true;
        case "stepIn":
        case "stepOut":
          apply(before, stepIn(before, rules, key === "stepIn" ? 1 : -1));
          return true;
        case "backspace": {
          const { start, end } = before.caret.selection;
          if (!before.picked && (start !== 0 || end !== 0)) return false;
          apply(before, backspaceAtStart(before, rules));
          return true;
        }
        case "moveUp":
        case "moveDown":
          apply(before, moveLines(before, key === "moveUp" ? -1 : 1));
          return true;
        case "pickUp":
        case "pickDown":
          setPicked(pickLines(before, key === "pickUp" ? -1 : 1).picked);
          return true;
        case "bold":
        case "italic":
          apply(before, toggleStyle(before, rules, key), false);
          return true;
        case "tick":
          if (line?.kind !== "task" || !place.tick) return false;
          place.tick(line.id);
          return true;
        case "open":
          if (line?.kind !== "task" || !place.open) return false;
          place.open(line.id);
          return true;
        case "undo":
          undoLast(before);
          return true;
        case "escape":
          if (before.picked) setPicked(null);
          else place.finish();
          return true;
      }
    },
    step: (lineId, by) =>
      acting((typing) => stepIn(typing, rules, by, lineId), caretLineId ?? lineId),
    canStep: (lineId, by) => {
      const typing = typingNow(caretLineId ?? lineId);
      return typing !== null && place.editable && canStep(typing, rules, by, lineId);
    },
    tick: (lineId) => place.tick?.(lineId),
    turnInto: (kind) => {
      acting((typing) => turnInto(typing, rules, kind), undefined, false);
    },
    toggleStyle: (style) => {
      acting((typing) => toggleStyle(typing, rules, style), undefined, false);
    },
    undo: () => undoLast(typingNow()),
    forget: () => undo.forget(),
    stop: () => {
      undo.forget();
      setCaretLineId(null);
      setTyped(null);
      setPicked(null);
    },
  };
}

function onlyTextOf(before: Typing, next: Typing): string | null {
  const { lineId } = before.caret;
  if (next.caret.lineId !== lineId || next.lines.length !== before.lines.length) return null;
  if (next.picked !== before.picked) return null;
  for (let index = 0; index < next.lines.length; index += 1) {
    const was = before.lines[index];
    const now = next.lines[index];
    if (!was || !now || was.id !== now.id || was.kind !== now.kind || was.depth !== now.depth) {
      return null;
    }
    if (was.text !== now.text && now.id !== lineId) return null;
  }
  return lineId;
}
