import { type ReactNode, useEffect, useRef, useState } from "react";
import {
  Animated,
  type LayoutChangeEvent,
  type StyleProp,
  StyleSheet,
  Text,
  type TextLayoutEvent,
  type TextStyle,
  View,
  type ViewStyle,
} from "react-native";
import {
  type FieldStroke,
  HandwritingView,
  type HandwritingViewHandle,
  readsHandwriting,
} from "../../modules/foyer-ink";
import { afterNextPaint, moveAt, useReduceMotion } from "../design/motion";
import { colours, lines, paces, spacing } from "../design/tokens";
import {
  addToWord,
  isTap,
  typeAfter,
  type WrittenWord,
  wordRead,
  wordRest,
} from "./handwriting-words";
import { defaultInkSize } from "./ink-width";
import { inkColours, usePencilChoice } from "./pencil-choice";

/** What a field gives the Pencil's handwriting over it. */
export type FieldHandwritingProps = {
  /** What's typed in the field, and how to change it. */
  value: string;
  onChangeText: ((text: string) => void) | undefined;
  /** Whether words typed in the field are spaced apart. */
  spaced: boolean;
  multiline: boolean;
  /** How far a multiline field's text lies inside it, above and below: `spacing.small` unless
   *  given. */
  inset?: number;
  /** How the field's text looks. */
  textStyle: StyleProp<TextStyle>;
  /** Hears whether the Pencil is writing or its words are still turning into type. */
  onInk?: (inked: boolean) => void;
  /** Hears whether words that couldn't be read wait as ink. */
  onUnread?: (unread: boolean) => void;
  /** What a tap of the Pencil does: unless given, it puts the caret in the field, as a finger's
   *  does. */
  onPencilTap?: () => void;
  /** Lays out the view holding the field and the Pencil's ink over it. */
  style?: StyleProp<ViewStyle>;
  /** The field's text input. */
  children: ReactNode;
};

/** Whether the Pencil's handwriting turns into typed text in fields: on an iPad that reads it. */
export const takesHandwriting = readsHandwriting;

/** Turns the Pencil's handwriting over a field's text input, its `children`, into typed text, on
 *  an iPad that reads handwriting, while the field can be changed. Elsewhere, the field takes
 *  handwriting as iOS does. */
export function FieldHandwriting(props: FieldHandwritingProps) {
  if (!readsHandwriting) return props.children;
  return <Handwriting {...props} />;
}

type Point = { x: number; y: number };

type Settling = { key: string; word: string; from: Point; to: Point; typed: boolean };

const reach = spacing.medium;

function Handwriting({
  value,
  onChangeText,
  spaced,
  multiline,
  inset,
  textStyle,
  onInk,
  onUnread,
  onPencilTap,
  style,
  children,
}: FieldHandwritingProps) {
  const view = useRef<HandwritingViewHandle>(null);
  const [choice] = usePencilChoice();
  const reduceMotion = useReduceMotion();
  const [writing, setWriting] = useState(false);
  const open = useRef<WrittenWord | null>(null);
  const [opened, setOpened] = useState(false);
  const [reading, setReading] = useState(0);
  const [unread, setUnread] = useState<readonly WrittenWord[]>([]);
  const unreadNow = useRef(unread);
  unreadNow.current = unread;
  const [settling, setSettling] = useState<readonly Settling[]>([]);
  const [height, setHeight] = useState(0);
  const typed = useRef(value);
  typed.current = value;
  const shown = useRef(value);
  const round = useRef(0);
  const committed = useRef(new Set<string>());
  const rest = useRef<ReturnType<typeof setTimeout> | null>(null);
  const probed = useRef({ line: { x: 0, y: 0, width: 0, height: 0 }, marker: 0, top: 0 });

  useEffect(() => {
    const cleared = value === "" && shown.current !== "";
    shown.current = value;
    if (cleared) dropAll();
  });

  const writable = onChangeText !== undefined;
  const heard = useRef({ onInk, onUnread });
  heard.current = { onInk, onUnread };
  const inked = writing || opened || reading > 0 || settling.length > 0;
  useEffect(() => heard.current.onInk?.(inked), [inked]);
  const waiting = unread.length > 0;
  useEffect(() => heard.current.onUnread?.(waiting), [waiting]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: what's written goes once the field can't take it.
  useEffect(() => {
    if (!writable) dropAll();
  }, [writable]);
  useEffect(
    () => () => {
      if (rest.current) clearTimeout(rest.current);
    },
    [],
  );

  function stopResting() {
    if (rest.current) clearTimeout(rest.current);
    rest.current = null;
  }

  function finishOpen() {
    stopResting();
    const word = open.current;
    open.current = null;
    setOpened(false);
    if (word) read(word);
  }

  function read(word: WrittenWord) {
    setReading((count) => count + 1);
    const asked = round.current;
    const done = (text: string | null) => {
      setReading((count) => count - 1);
      if (round.current !== asked) {
        view.current?.remove([...word.strokeIds]);
        return;
      }
      const typedWord = wordRead(text);
      if (typedWord) settle(word, typedWord);
      else setUnread((words) => [...words, word]);
    };
    const reader = view.current;
    if (!reader) return done(null);
    reader.read([...word.strokeIds]).then(done, () => done(null));
  }

  function settle(word: WrittenWord, typedWord: string) {
    const { line, marker, top } = probed.current;
    const to = { x: Math.max(0, line.x + line.width - marker), y: top + line.y };
    view.current?.fade(
      [...word.strokeIds],
      (reduceMotion ? paces.dissolve : paces.settle).duration,
    );
    const from = { x: word.left, y: (word.top + word.bottom - line.height) / 2 };
    const key = word.strokeIds[0] ?? typedWord;
    setSettling((words) => [...words, { key, word: typedWord, from, to, typed: false }]);
  }

  function settled(key: string, typedWord: string) {
    if (committed.current.has(key)) return;
    committed.current.add(key);
    const text = typeAfter(typed.current, typedWord, spaced);
    typed.current = text;
    onChangeText?.(text);
    setSettling((words) =>
      words.map((each) => (each.key === key ? { ...each, typed: true } : each)),
    );
    afterNextPaint(() => setSettling((words) => words.filter((each) => each.key !== key)));
  }

  function takeUnread() {
    const words = unreadNow.current;
    if (words.length === 0) return;
    view.current?.remove(words.flatMap((word) => [...word.strokeIds]));
    unreadNow.current = [];
    setUnread([]);
  }

  function dropAll() {
    round.current += 1;
    stopResting();
    const word = open.current;
    open.current = null;
    setOpened(false);
    if (word) view.current?.remove([...word.strokeIds]);
    takeUnread();
    setSettling((words) => (words.length === 0 ? words : []));
  }

  const wrote = ({ nativeEvent: stroke }: { nativeEvent: FieldStroke }) => {
    const written = {
      id: stroke.id,
      left: stroke.left - reach,
      top: stroke.top - reach,
      right: stroke.right - reach,
      bottom: stroke.bottom - reach,
    };
    if (!open.current && isTap(written)) {
      view.current?.remove([stroke.id]);
      if (onPencilTap) onPencilTap();
      else view.current?.focusField();
      tapped();
      return;
    }
    const added = addToWord(open.current, written);
    open.current = added.open;
    setOpened(true);
    if (added.finished) read(added.finished);
  };

  const pencil = ({ nativeEvent }: { nativeEvent: { writing: boolean } }) => {
    setWriting(nativeEvent.writing);
    stopResting();
    if (!nativeEvent.writing) rest.current = setTimeout(finishOpen, wordRest);
  };

  const tapped = () => {
    finishOpen();
    takeUnread();
  };

  const typedSoFar = settling
    .filter((each) => !each.typed)
    .reduce((text, each) => typeAfter(text, each.word, spaced), value);
  const probe = typeAfter(typedSoFar, probeLetter, spaced);
  const measured = ({ nativeEvent }: TextLayoutEvent) => {
    const last = nativeEvent.lines.at(-1);
    if (last)
      probed.current.line = { x: last.x, y: last.y, width: last.width, height: last.height };
  };

  return (
    <View
      collapsable={false}
      hitSlop={{ top: reach }}
      style={style}
      onLayout={({ nativeEvent }: LayoutChangeEvent) => setHeight(nativeEvent.layout.height)}
    >
      {children}
      {writable ? (
        <>
          <View
            style={[
              styles.measuring,
              multiline ? styles.measuringLines : styles.measuringLine,
              multiline && inset !== undefined ? { paddingVertical: inset } : null,
            ]}
            aria-hidden
          >
            <Text
              style={[textStyle, styles.hidden]}
              numberOfLines={multiline ? undefined : 1}
              onLayout={({ nativeEvent }) => {
                probed.current.top = nativeEvent.layout.y;
              }}
              onTextLayout={measured}
            >
              {probe}
            </Text>
            <Text
              style={[textStyle, styles.hidden, styles.marker]}
              numberOfLines={1}
              onTextLayout={({ nativeEvent }) => {
                probed.current.marker = nativeEvent.lines[0]?.width ?? 0;
              }}
            >
              {probeLetter}
            </Text>
          </View>
          {unread.map((word) => (
            <View
              key={word.strokeIds[0]}
              style={[
                styles.notRead,
                {
                  left: word.left,
                  width: word.right - word.left,
                  top: Math.max(word.bottom, height) + spacing.extraSmall,
                },
              ]}
            />
          ))}
          <HandwritingView
            ref={view}
            style={styles.pencil}
            colour={inkColours[0].colour}
            size={defaultInkSize}
            mouseDraws={choice.mouseDraws}
            onStroke={wrote}
            onWriting={pencil}
            onTap={tapped}
          />
          {settling.map((each) => (
            <SettlingWord
              key={each.key}
              word={each.word}
              from={each.from}
              to={each.to}
              textStyle={textStyle}
              reduceMotion={reduceMotion}
              onSettled={() => settled(each.key, each.word)}
            />
          ))}
        </>
      ) : null}
    </View>
  );
}

const probeLetter = "x";

function SettlingWord({
  word,
  from,
  to,
  textStyle,
  reduceMotion,
  onSettled,
}: {
  word: string;
  from: Point;
  to: Point;
  textStyle: StyleProp<TextStyle>;
  reduceMotion: boolean;
  onSettled: () => void;
}) {
  const [away] = useState(
    () =>
      new Animated.ValueXY(reduceMotion ? { x: 0, y: 0 } : { x: from.x - to.x, y: from.y - to.y }),
  );
  const [seen] = useState(() => new Animated.Value(0));
  const settled = useRef(onSettled);
  settled.current = onSettled;
  useEffect(() => {
    const pace = reduceMotion ? paces.dissolve : paces.settle;
    Animated.parallel([
      moveAt(away, { x: 0, y: 0 }, pace, true),
      moveAt(seen, 1, pace, true),
    ]).start(({ finished }) => {
      if (finished) settled.current();
    });
  }, [away, seen, reduceMotion]);
  return (
    <Animated.Text
      aria-hidden
      numberOfLines={1}
      style={[
        textStyle,
        styles.settling,
        { left: to.x, top: to.y, opacity: seen, transform: away.getTranslateTransform() },
      ]}
    >
      {word}
    </Animated.Text>
  );
}

const styles = StyleSheet.create({
  pencil: { position: "absolute", top: -reach, bottom: -reach, left: -reach, right: -reach },
  measuring: { position: "absolute", top: 0, bottom: 0, left: 0, right: 0, pointerEvents: "none" },
  measuringLine: { justifyContent: "center" },
  measuringLines: { paddingVertical: spacing.small },
  hidden: { opacity: 0 },
  marker: { position: "absolute", alignSelf: "flex-start" },
  notRead: {
    position: "absolute",
    height: lines.writing,
    backgroundColor: colours.notRead,
    pointerEvents: "none",
  },
  settling: { position: "absolute", pointerEvents: "none" },
});
