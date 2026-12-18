import type { Item } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { useLayoutEffect, useRef, useState } from "react";
import type { LinePoint } from "./lifted-lines";
import { choicesFor, type LineChoice, type LineExtra, nextKind, slashQuery } from "./line-choices";
import type { LineKey } from "./line-keys";
import { LineUndo } from "./line-undo";
import {
  addLineBelow,
  backspaceAtStart,
  type Caret,
  canStep,
  canTurn,
  changesHeld,
  deleteLine,
  emptyLine,
  isTyped,
  type Line,
  type LineKind,
  type LineRules,
  landLines,
  moveLines,
  pickedLines,
  pickLines,
  pressReturn,
  stepIn,
  type Typing,
  toggleStyle,
  turnInto,
  typeText,
  writeText,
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
  /** Whether the line `line`, as typed, is behind what's stored, as once another device changed it:
   *  nothing typed in it waits to be sent, yet saving it would change what's stored. */
  behind(line: Line): boolean;
  /** Hears where the caret is, as it moves or its line is typed in. Neither this nor `type` hears
   *  what's typed after a / while its menu of kinds is open, nor the / itself: that waits for a
   *  choice, the menu's closing or the caret leaving the line. */
  selected?(caret: Caret): void;
  /** Ticks or unticks a task. */
  tick?(lineId: string): void;
  /** Opens a task, a note or an event, or the lines `opens` says it opens. */
  open?(lineId: string): void;
  /** Whether a line opens: by default, a task, a note or an event does. */
  opens?(lineId: string): boolean;
  /** Picks a task's date, as the date button over the keyboard does. */
  date?(lineId: string): void;
  /** What the place offers in the menu of kinds besides them, such as sticking something on a
   *  page. */
  readonly extras?: readonly LineExtra[];
  /** What a line's + offers first where it adds below the line `lineId`, such as an item placed
   *  after it. With any, the + opens a menu of them and the kinds to add, not an empty line. */
  adds?(lineId: string): readonly LineExtra[];
  /** What the menus of kinds say and offer on the line `lineId` where it may be only some kinds,
   *  as the rules' `kindsAt` says, such as a line under a task, or null elsewhere. */
  under?(lineId: string): LineUnder | null;
  /** The item a line stands for, such as a task in a space's list, which lifting the line carries
   *  to the spaces' cards, or null for a line that stands for none. */
  carried?(lineId: string): Item | null;
  /** Where lines lifted off the others land when they're let go away from them, as on a page,
   *  where they land on its guides as text of their own. */
  readonly away?: LinesAway;
  /** Stops typing, as Escape does. */
  finish(): void;
};

/** What the menus of kinds say on a line that may be only some kinds where it stands: a heading
 *  naming where it is, such as under a task, a note saying where the other kinds go, and what else
 *  they offer there, such as opening the task to write in it. */
export type LineUnder = {
  readonly heading: string;
  readonly note: string;
  readonly extras: readonly LineExtra[];
};

/** Where lines lifted off the others land away from them: the line `lineId`, with what's under it,
 *  its corner moved to `corner` from the first line's, lands at the corner `at` gives, or nowhere
 *  when it gives null, and `land` puts it there, out of the lines. */
export type LinesAway = {
  at(lineId: string, corner: LinePoint): LinePoint | null;
  land(lineId: string, corner: LinePoint): void;
};

/** Where a menu of kinds was opened from, which says where it lies and what choosing does: the
 *  strip over the keyboard's + turns an empty line into the kind or adds a line of it below, a
 *  line's own + adds a line of it below, and the others turn the line into it. */
export type KindsFrom = "slash" | "strip" | "add" | "handle" | "words";

/** A menu open over the lines: the kinds, the one Return takes highlighted, under a heading and
 *  over a note where the line may be only some kinds, or a line's own menu, opened by its grip. */
export type LineMenu =
  | {
      readonly kind: "kinds";
      readonly from: KindsFrom;
      readonly lineId: string;
      readonly choices: readonly LineChoice[];
      readonly highlight: number;
      readonly heading?: string;
      readonly note?: string;
    }
  | { readonly kind: "line"; readonly lineId: string };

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
  /** Whether words are selected in the caret's line. */
  readonly selecting: boolean;
  /** Whether the keyboard's focus is in one of the lines. */
  readonly focused: boolean;
  /** The menu open over the lines, if any. */
  readonly menu: LineMenu | null;
  /** The kinds of line the place takes. */
  readonly kinds: readonly LineKind[];
  /** What the place allows its lines. */
  readonly rules: LineRules;
  /** Whether the lines can be changed now. */
  readonly editable: boolean;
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
  /** Takes the text the Pencil's handwriting left in the line `lineId`, without moving the caret or
   *  the keyboard's focus there. */
  writeIn(lineId: string, text: string): void;
  /** Acts on a key pressed in a line, and says whether it did, so the field doesn't too. */
  press(key: LineKey): boolean;
  /** Steps a line in or out, as a swipe along it does, and says whether it stepped. */
  step(lineId: string, by: 1 | -1): boolean;
  /** Whether a line can step in or out. */
  canStep(lineId: string, by: 1 | -1): boolean;
  /** Ticks or unticks a task by its ring. */
  tick(lineId: string): void;
  /** Whether the line `lineId` can turn into another kind. */
  turns(lineId: string): boolean;
  /** Why the place keeps the line `lineId` the kind it is, or null when it doesn't. */
  keeps(lineId: string): string | null;
  turnInto(kind: LineKind): void;
  /** Turns the caret's line into the next of text and the headings, as Aa over the keyboard does. */
  nextKind(): void;
  toggleStyle(style: "bold" | "italic"): void;
  /** Opens the kinds from the strip over the keyboard, the menu of the line `lineId`, or the strip
   *  over selected words. */
  openKinds(from: Exclude<KindsFrom, "slash">, lineId?: string): void;
  /** Opens the menu of the line `lineId`, as tapping its grip does. */
  openLineMenu(lineId: string): void;
  /** Closes the menu open, leaving a / typed as it is. */
  closeMenu(): void;
  /** Takes a choice of the menu of kinds open. */
  choose(choice: LineChoice): void;
  /** Adds below the line `lineId`, as its + does: an empty line, or a menu of what the place adds
   *  there first. */
  add(lineId: string): void;
  /** Deletes the line `lineId` with what's under it, as its menu does. */
  remove(lineId: string): void;
  /** Moves the line `lineId` with what's under it past the line above or below, as ⌥↑ and ⌥↓ move
   *  the caret's. */
  moveLine(lineId: string, by: 1 | -1): void;
  /** Lands the line `lineId`, lifted with what's under it, in the gap before the `to`th of the
   *  other lines, or after them all, `depth` steps in, keeping the caret where it was. */
  land(lineId: string, to: number, depth: number): void;
  /** The item a line stands for, which lifting it carries to the spaces' cards, or null where the
   *  place carries none. */
  readonly carried: ((lineId: string) => Item | null) | null;
  /** Where lines lifted off the others land away from them, or null where they land only among
   *  them. */
  readonly away: LinesAway | null;
  /** Whether the place opens the line `lineId`, such as a task, a note or an event. */
  opens(lineId: string): boolean;
  /** Opens the line `lineId`, as its menu does. */
  open(lineId: string): void;
  /** Picks the date of the task `lineId`, or null where the place doesn't. */
  readonly date: ((lineId: string) => void) | null;
  /** Stops typing, as Done does. */
  finish(): void;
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
  const [selecting, setSelecting] = useState(false);
  const [focused, setFocused] = useState(false);
  const [slash, setSlash] = useState<Slash | null>(null);
  const [opened, setOpened] = useState<Opened | null>(null);
  const [highlight, setHighlight] = useState(0);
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
  const keepSelection = (at: Selection) => {
    selection.current = at;
    setSelecting(at.start !== at.end);
  };
  const show = (next: Typing) => {
    const line = next.lines.find(({ id }) => id === next.caret.lineId);
    setTyped(line ? { lineId: line.id, text: line.text } : null);
    setCaretLineId(next.caret.lineId);
    setPicked(next.picked);
    keepSelection(next.caret.selection);
    requestFocus(next.caret);
  };
  const handOver = (lineId: string) =>
    setSlash((was) => (was?.held && was.lineId === lineId ? { ...was, held: false } : was));
  const write = (written: readonly Line[]) => {
    const waits = lineHoldingQuery();
    if (waits === null) {
      if (slash?.held) handOver(slash.lineId);
      place.write(written);
      return;
    }
    const kept = place.lines.find(({ id }) => id === waits)?.text ?? "";
    place.write(written.map((line) => (line.id === waits ? { ...line, text: kept } : line)));
  };
  const apply = (before: Typing, next: Typing, typed = true, asked = false): boolean => {
    if (next === before) {
      if (!typed) requestFocus(before.caret);
      return false;
    }
    if (!place.editable) return true;
    if (changesHeld(before, next, place.held)) {
      requestFocus(before.caret);
      return true;
    }
    setOpened(null);
    const typingIn = onlyTextOf(before, next);
    undo.keep(before, typed ? typingIn : null, Date.now());
    if (typingIn !== null) {
      const line = next.lines.find(({ id }) => id === typingIn);
      if (!line) return true;
      setTyped({ lineId: line.id, text: line.text });
      keepSelection(next.caret.selection);
      if (!asked) {
        handOver(line.id);
        place.type(line);
        place.selected?.(next.caret);
      }
      if (!typed) requestFocus(next.caret);
      return true;
    }
    write(next.lines);
    show(next);
    return true;
  };
  const acting = (
    act: (typing: Typing) => Typing,
    lineId?: string,
    typed = true,
    asked = false,
  ): boolean => {
    const before = typingNow(lineId);
    return before ? apply(before, act(before), typed, asked) : false;
  };
  const caretLine = () => lines.find(({ id }) => id === caretLineId);
  const opens = (lineId: string) => {
    const line = lines.find(({ id }) => id === lineId);
    return (
      place.open !== undefined &&
      line !== undefined &&
      (place.opens?.(lineId) ?? opensKind(line.kind))
    );
  };
  const undoLast = (before: Typing | null) => {
    const back = before && undo.undo(before, rules.newId);
    if (!back || !place.editable || changesHeld(before, back, place.held)) return;
    write(back.lines);
    show(back);
  };
  const seen = useRef<{ lineId: string; text: string } | null>(null);
  useLayoutEffect(() => {
    const stored = typed && place.lines.find(({ id }) => id === typed.lineId);
    if (!typed || !stored) return;
    const was = seen.current;
    seen.current = { lineId: stored.id, text: stored.text };
    if (was?.lineId !== stored.id || was.text === stored.text || typed.text === stored.text) return;
    if (slash?.held && slash.lineId === stored.id) return;
    if (!place.behind({ ...stored, text: typed.text })) return;
    const { start, end } = selection.current;
    const kept = {
      start: Math.min(start, stored.text.length),
      end: Math.min(end, stored.text.length),
    };
    setTyped({ lineId: stored.id, text: stored.text });
    keepSelection(kept);
    if (focused) requestFocus({ lineId: stored.id, selection: kept });
  });
  const now = typingNow();
  const extras = place.extras ?? noExtras;
  const underOf = (lineId: string) => place.under?.(lineId) ?? null;
  const addsAt = (lineId: string) => place.adds?.(lineId) ?? noExtras;
  const menu = menuOf();
  function menuOf(): LineMenu | null {
    if (opened?.kind === "line") return opened;
    if (opened) {
      const line = lines.find(({ id }) => id === opened.lineId);
      const adding = addsBelow(opened.from, line);
      const offered = kindsFor(
        adding ? undefined : line,
        opened.from === "strip" || opened.from === "add" ? extras : [],
        undefined,
        adding ? addsAt(opened.lineId) : noExtras,
      );
      return {
        ...opened,
        kind: "kinds",
        ...offered,
        highlight: within(highlight, offered.choices),
      };
    }
    const line = caretLine();
    const query = line && slash?.lineId === line.id && !slash.dismissed && slashQuery(line.text);
    if (!line || typeof query !== "string") return null;
    const offered = kindsFor(line, extras, query);
    if (offered.choices.length === 0) return null;
    return {
      kind: "kinds",
      from: "slash",
      lineId: line.id,
      ...offered,
      highlight: within(highlight, offered.choices),
    };
  }
  function lineHoldingQuery(): string | null {
    const asking = menu?.kind === "kinds" && menu.from === "slash";
    return asking && slash?.held && slash.lineId === menu.lineId ? slash.lineId : null;
  }
  function keepsQueryHeld(line: Line | undefined, text: string, asked: Slash): boolean {
    const query = slashQuery(text);
    if (!line || asked.lineId !== line.id || !asked.held || asked.dismissed) return false;
    return query !== null && kindsFor(line, extras, query).choices.length > 0;
  }
  function kindsFor(
    line: Line | undefined,
    extras: readonly LineExtra[],
    query?: string,
    first: readonly LineExtra[] = noExtras,
  ) {
    const under = line ? underOf(line.id) : null;
    const kinds = (line && rules.kindsAt?.(line)) ?? rules.kinds;
    const offered = under ? [...extras, ...under.extras] : extras;
    return {
      choices: [...first.map((extra) => ({ extra })), ...choicesFor(kinds, offered, query)],
      heading: under?.heading,
      note: under?.note,
    };
  }
  const leaveMenus = () => {
    setOpened(null);
    setSlash(null);
    setHighlight(0);
  };
  const choose = (choice: LineChoice) => {
    if (menu?.kind !== "kinds") return;
    const { from, lineId } = menu;
    leaveMenus();
    if ("extra" in choice) {
      if (from === "slash") acting((typing) => emptyLine(typing, lineId), lineId);
      choice.extra.act();
      return;
    }
    const { kind } = choice.kind;
    const line = lines.find(({ id }) => id === lineId);
    acting(
      (typing) => {
        if (from === "slash") return turnInto(emptyLine(typing, lineId), rules, kind, lineId);
        if (addsBelow(from, line)) return addLineBelow(typing, rules, lineId, kind);
        return turnInto(typing, rules, kind, lineId);
      },
      lineId,
      false,
    );
  };
  const inMenu = (key: LineKey): boolean => {
    if (!menu) return false;
    if (key === "escape") {
      if (menu.kind === "kinds" && menu.from === "slash") {
        setSlash((was) => (was ? { ...was, dismissed: true } : was));
      } else setOpened(null);
      return true;
    }
    if (menu.kind !== "kinds") return false;
    const { choices } = menu;
    const keyed = choices.find((choice) => "extra" in choice && choice.extra.shortcut?.key === key);
    if (keyed) {
      choose(keyed);
      return true;
    }
    if (key === "up" || key === "down") {
      const by = key === "up" ? -1 : 1;
      setHighlight((menu.highlight + by + choices.length) % choices.length);
      return true;
    }
    if (key === "return") {
      const choice = choices[menu.highlight];
      if (choice) choose(choice);
      return true;
    }
    return false;
  };

  return {
    lines,
    caretLineId,
    picked: new Set(now ? pickedLines(now).map(({ id }) => id) : []),
    selecting,
    focused,
    menu,
    kinds: rules.kinds,
    rules,
    editable: place.editable,
    focusRequest,
    caret: () =>
      caretLineId === null ? null : { lineId: caretLineId, selection: selection.current },
    caretAt: (lineId, at) => {
      if (caretLineId !== null && caretLineId !== lineId) place.leave(caretLineId);
      const line = lines.find(({ id }) => id === lineId);
      setTyped(line ? { lineId, text: line.text } : null);
      setCaretLineId(lineId);
      setPicked(null);
      if (lineId !== caretLineId) leaveMenus();
      keepSelection(at);
      requestFocus({ lineId, selection: at });
    },
    focus: (lineId) => {
      setFocused(true);
      if (lineId === caretLineId) return;
      if (caretLineId !== null) place.leave(caretLineId);
      const line = place.lines.find(({ id }) => id === lineId);
      setTyped(line ? { lineId, text: line.text } : null);
      setCaretLineId(lineId);
      setPicked(null);
      leaveMenus();
      keepSelection({ start: 0, end: 0 });
    },
    select: (lineId, at) => {
      if (lineId !== caretLineId) return;
      keepSelection(at);
      if (!(slash?.held && slash.lineId === lineId)) place.selected?.({ lineId, selection: at });
    },
    leave: (lineId) => {
      setFocused(false);
      place.leave(lineId);
    },
    change: (lineId, text) => {
      if (lineId !== caretLineId) return;
      const was = caretLine()?.text ?? "";
      if (menu?.kind === "kinds" && text.includes("\n") && !was.includes("\n")) {
        inMenu("return");
        return;
      }
      const opening = was === "" && text === "/";
      const slashed = opening ? { lineId, dismissed: false, held: true } : slash;
      if (opening) setSlash(slashed);
      setHighlight(0);
      const asked = slashed !== null && keepsQueryHeld(caretLine(), text, slashed);
      acting((typing) => typeText(typing, rules, text), undefined, true, asked);
    },
    writeIn: (lineId, text) => {
      if (lineId === caretLineId) {
        acting((typing) => writeText(typing, rules, lineId, text), lineId, !focused);
        return;
      }
      const before = typingNow(caretLineId ?? lineId);
      if (!before || !place.editable) return;
      const next = writeText(before, rules, lineId, text);
      if (next === before || changesHeld(before, next, place.held)) return;
      if (caretLineId !== null) undo.keep(before, null, Date.now());
      write(next.lines);
    },
    press: (key) => {
      if (inMenu(key)) return true;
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
        case "up":
        case "down":
          return false;
        case "bold":
        case "italic":
          apply(before, toggleStyle(before, rules, key), false);
          return true;
        case "tick":
          if (line?.kind !== "task" || !place.tick) return false;
          place.tick(line.id);
          return true;
        case "open":
          if (!line || !opens(line.id)) return false;
          place.open?.(line.id);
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
    turns: (lineId) => {
      const line = lines.find(({ id }) => id === lineId);
      return (
        line !== undefined &&
        ((underOf(lineId)?.extras.length ?? 0) > 0 ||
          rules.kinds.some((kind) => kind !== line.kind && canTurn(rules, line, kind)))
      );
    },
    keeps: (lineId) => {
      const line = lines.find(({ id }) => id === lineId);
      if (!line || !isTyped(line.kind) || (underOf(lineId)?.extras.length ?? 0) > 0) return null;
      return rules.keeps?.(line) ?? null;
    },
    turnInto: (kind) => {
      acting((typing) => turnInto(typing, rules, kind), undefined, false);
    },
    nextKind: () => {
      const line = caretLine();
      if (!line) return;
      acting((typing) => turnInto(typing, rules, nextKind(line.kind, rules.kinds)), line.id, false);
    },
    toggleStyle: (style) => {
      acting((typing) => toggleStyle(typing, rules, style), undefined, false);
    },
    openKinds: (from, lineId = caretLineId ?? undefined) => {
      if (lineId === undefined || !place.editable) return;
      setHighlight(0);
      setOpened({ kind: "kinds", from, lineId });
    },
    openLineMenu: (lineId) => {
      if (place.editable) setOpened({ kind: "line", lineId });
    },
    closeMenu: () => {
      inMenu("escape");
    },
    choose,
    add: (lineId) => {
      if (addsAt(lineId).length === 0) {
        acting((typing) => addLineBelow(typing, rules, lineId), lineId, false);
      } else if (place.editable) {
        setHighlight(0);
        setOpened({ kind: "kinds", from: "add", lineId });
      }
    },
    remove: (lineId) => {
      acting((typing) => deleteLine(typing, rules, lineId), lineId, false);
    },
    moveLine: (lineId, by) => {
      acting((typing) => moveLines({ ...typing, picked: null }, by), lineId, false);
    },
    land: (lineId, to, depth) => {
      const before = typingNow(caretLineId ?? lineId);
      const landed = before && landLines(before.lines, rules, lineId, to, depth);
      if (!before || !landed || sameLines(before.lines, landed)) return;
      const next = { ...before, lines: landed, picked: null };
      if (!place.editable || changesHeld(before, next, place.held)) return;
      setOpened(null);
      setPicked(null);
      undo.keep(before, null, Date.now());
      write(landed);
      if (focused) requestFocus(before.caret);
    },
    carried: place.carried ? (lineId) => place.carried?.(lineId) ?? null : null,
    away: place.away ?? null,
    opens,
    open: (lineId) => {
      setOpened(null);
      if (opens(lineId)) place.open?.(lineId);
    },
    date: place.date ? (lineId) => place.date?.(lineId) : null,
    finish: () => {
      leaveMenus();
      place.finish();
    },
    undo: () => undoLast(typingNow()),
    forget: () => undo.forget(),
    stop: () => {
      undo.forget();
      setCaretLineId(null);
      setTyped(null);
      setPicked(null);
      setSelecting(false);
      setFocused(false);
      leaveMenus();
    },
  };
}

type Opened =
  | { kind: "kinds"; from: Exclude<KindsFrom, "slash">; lineId: string }
  | { kind: "line"; lineId: string };

type Slash = { lineId: string; dismissed: boolean; held: boolean };

const noExtras: readonly LineExtra[] = [];

/** Whether choosing a kind in a menu opened `from` adds a line of it below `line`, rather than
 *  turning the line into it: a line's +, or the strip's + on a line with words. */
function addsBelow(from: KindsFrom, line: Line | undefined): boolean {
  return from === "add" || (from === "strip" && line?.text !== "");
}

function opensKind(kind: LineKind): boolean {
  return kind === "task" || !isTyped(kind);
}

function within(highlight: number, choices: readonly LineChoice[]): number {
  return Math.max(0, Math.min(highlight, choices.length - 1));
}

function sameLines(was: readonly Line[], now: readonly Line[]): boolean {
  return (
    was.length === now.length &&
    was.every((line, index) => line.id === now[index]?.id && line.depth === now[index]?.depth)
  );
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
