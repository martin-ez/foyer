import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  type HostInstance,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  View,
} from "react-native";
import {
  type Design,
  designWithNames,
  OwnDesign,
  stylesFrom,
  useDesign,
} from "../../design/design";
import { wheelLook, wheelStops } from "../../design/wheel-look";
import { useFitOnLine } from "../../design/whole-words";
import { Words } from "../../design/words";

const rowHeight = 32;
const rowsInSight = 5;
const besideWords = 16;
const stopsAfter = 110;
const leastRows = 130;

/** Numbers that turn like a wheel, round and round, with the one in the middle chosen once it
 *  stops, unless the wheel has closed by then. In pale letters while nothing `isSet`. */
export function Wheel({
  label,
  values,
  value,
  words,
  isSet,
  onPick,
}: {
  label: string;
  values: readonly number[];
  value: number;
  words: (value: number) => string;
  isSet: boolean;
  onPick: (value: number) => void;
}) {
  const design = useDesign();
  const styles = useStyles();
  const room = useRef<HostInstance>(null);
  const { fit, look } = useFitOnLine(room, values.map(words), "wheel", design.grow(besideWords));
  const height = design.grow(rowHeight);
  const rounds = Math.max(3, Math.ceil(leastRows / values.length)) | 1;
  const middle = Math.floor(rounds / 2) * values.length;
  const chosen = Math.max(0, values.indexOf(value));
  const [at, setAt] = useState(middle + chosen);
  const scroller = useRef<ScrollViewInstance>(null);
  const turned = useRef(false);
  const stopping = useRef<ReturnType<typeof setTimeout>>(undefined);
  const latest = useRef(onPick);
  latest.current = onPick;
  useLayoutEffect(() => {
    turned.current = false;
    clearTimeout(stopping.current);
    scroller.current?.scrollTo({ y: (middle + chosen) * height, animated: false });
    setAt(middle + chosen);
  }, [middle, chosen, height]);
  useEffect(() => () => clearTimeout(stopping.current), []);
  const stop = (row: number) => {
    const picked = values[row % values.length];
    if (picked === undefined || !scroller.current) return;
    if (picked !== value || !isSet) latest.current(picked);
    const back = middle + (row % values.length);
    if (back !== row) scroller.current?.scrollTo({ y: back * height, animated: false });
  };
  const step = (by: number) => {
    const next = values[(chosen + by + values.length) % values.length];
    if (next !== undefined) latest.current(next);
  };
  return (
    <View
      ref={room}
      onLayout={look}
      role="spinbutton"
      aria-label={label}
      aria-valuenow={value}
      aria-valuetext={words(value)}
      tabIndex={0}
      onKeyDown={(event) => {
        const by = { ArrowUp: 1, ArrowDown: -1 }[event.nativeEvent.key];
        if (!by) return;
        event.preventDefault();
        step(by);
      }}
      style={styles.wheel}
    >
      <ScrollView
        ref={scroller}
        aria-hidden
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        {...wheelStops(height)}
        onPointerDown={() => {
          turned.current = true;
        }}
        onScroll={({ nativeEvent }) => {
          const row = Math.round(nativeEvent.contentOffset.y / height);
          setAt(row);
          clearTimeout(stopping.current);
          stopping.current = setTimeout(() => {
            if (turned.current || row !== middle + chosen) stop(row);
          }, stopsAfter);
        }}
        style={[styles.rows, wheelLook.scroller]}
        contentContainerStyle={{ paddingVertical: height * Math.floor(rowsInSight / 2) }}
      >
        <OwnDesign design={fit ? withNumbersOf(design, fit.size) : design}>
          {Array.from({ length: rounds * values.length }, (_, row) => (
            <WheelRow
              // biome-ignore lint/suspicious/noArrayIndexKey: a row is only its place on the wheel.
              key={row}
              words={words(values[row % values.length] ?? 0)}
              away={Math.min(2, Math.abs(row - at))}
              isSet={isSet}
              row={row}
              onPick={goTo}
            />
          ))}
        </OwnDesign>
      </ScrollView>
    </View>
  );

  function goTo(row: number) {
    turned.current = true;
    scroller.current?.scrollTo({ y: row * height, animated: true });
  }
}

const WheelRow = memo(
  function WheelRow({
    words,
    away,
    isSet,
    row,
    onPick,
  }: {
    words: string;
    away: number;
    isSet: boolean;
    row: number;
    onPick: (row: number) => void;
  }) {
    const styles = useStyles();
    const isMiddle = away === 0;
    return (
      <Pressable tabIndex={-1} onPress={() => onPick(row)} style={[styles.row, wheelLook.row]}>
        <Words
          kind={isMiddle ? "wheel" : "wheelBeside"}
          {...(isMiddle && !isSet ? { tone: "faint" } : {})}
          numberOfLines={1}
          style={[styles.words, away > 1 && styles.outer]}
        >
          {words}
        </Words>
      </Pressable>
    );
  },
  (before, after) =>
    before.words === after.words &&
    before.away === after.away &&
    before.isSet === after.isSet &&
    before.row === after.row,
);

function withNumbersOf(design: Design, size: number): Design {
  const { wheel, wheelBeside } = design.text;
  const beside = (Number(wheelBeside.fontSize) * size) / Number(wheel.fontSize);
  return designWithNames(designWithNames(design, "wheel", size), "wheelBeside", beside);
}

const useStyles = stylesFrom(({ grow }) => ({
  wheel: { flex: 1, height: grow(rowHeight * rowsInSight) },
  rows: { flex: 1 },
  row: { height: grow(rowHeight), justifyContent: "center" },
  words: { textAlign: "center" },
  outer: { opacity: 0.45 },
}));
