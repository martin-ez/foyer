import { type Cloth, clothsOf, placeOnBoard } from "@foyer/shared";
import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  type AccessibilityActionEvent,
  type HostInstance,
  View,
  type ViewProps,
  type ViewStyle,
} from "react-native";
import { stylesFrom } from "../../design/design";
import { drawnSquare } from "../../design/drawn-square";
import { focusOn } from "../../design/focus";
import { elementOf } from "../../design/moved-view";
import { pressedByReader } from "../../design/views";
import type { Key } from "../../frame/key";
import { useStore } from "../../frame/store";
import { useBoardKeys } from "../board-keys";
import { leftOn } from "./blanket-game";
import { type BlanketLayout, type Box, cutLines, placeBeside } from "./board-layout";
import { clothWords, cutLineWords, squareWords } from "./board-words";
import { followClothFingers } from "./cloth-fingers";
import { laid as laidOut } from "./drawn-part";
import { boxOfCloth, wholeBoard } from "./laid-cloths";
import type { LayingHands } from "./laying-hands";

const arrows: Record<string, readonly [right: number, down: number]> = {
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
};

const whileHeld = [
  { name: "left", label: "Move left", key: "ArrowLeft" },
  { name: "right", label: "Move right", key: "ArrowRight" },
  { name: "up", label: "Move up", key: "ArrowUp" },
  { name: "down", label: "Move down", key: "ArrowDown" },
  { name: "lay", label: "Lay it here", key: "Enter" },
  { name: "back", label: "Put it back", key: "Escape" },
];
const onBoard = [{ name: "beside", label: "Put it beside the board", key: "Backspace" }];
const onPart = [{ name: "sew", label: "Sew it back", key: "Backspace" }];

const [firstLine, firstSquare] = [20, 100];

/** What fingers, the keyboard and screen readers find on a blanket that someone makes: a button for
 *  each cloth, wherever it lies, and for each line to cut, and a grid of the squares. */
export function ClothsToLay({
  name,
  hands,
  layout,
  around,
  takesFocus,
}: {
  name: string;
  hands: LayingHands;
  layout: BlanketLayout;
  around: RefObject<HostInstance | null>;
  takesFocus: boolean;
}) {
  const { game } = hands;
  const { blanket } = game;
  const { size } = blanket;
  const styles = useStyles();
  const shown = useStore(game.shown);
  const { laid, held } = shown;
  const [square, setSquare] = useState(0);
  const at = useRef(0);
  const cells = useRef(new Map<number, HostInstance>());
  const goesTo = useRef<number | null>(takesFocus ? 0 : null);
  useEffect(() => {
    if (around.current) return followClothFingers(elementOf(around.current), hands);
  }, [around, hands]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a cut changes which cloths there are.
  useLayoutEffect(() => {
    const cell = goesTo.current === null ? undefined : cells.current.get(goesTo.current);
    if (!cell) return;
    goesTo.current = null;
    focusOn(elementOf(cell));
  }, [laid.cut]);

  const cloths = clothsOf(blanket, laid.cut);
  const lines = laid.cut > 0 ? [] : cutLines(layout);
  const left = leftOn(blanket, shown);
  const side = drawnSquare * layout.scale;
  const isHeld = held !== null && !held.isLetGo;

  const pressCloth = (index: number, key: string): number | null => {
    const isPart = index >= blanket.cloths.length;
    if (isHeld) {
      const [right, down] = arrows[key] ?? [];
      if (right !== undefined && down !== undefined) hands.nudge(right, down);
      else if (key === "Enter" || key === " ") hands.layDown();
      else if (key === "Escape") hands.letGo("back");
      else if (key === "Backspace") hands.letGo("beside");
      else return null;
      return index;
    }
    if (key === "Enter" || key === " ") {
      hands.pickUp(index);
      return index;
    }
    if (key !== "Backspace") return null;
    const isBeside = (laid.corners[index] ?? null) === null;
    hands.putAway(index);
    if (!isPart || !isBeside) return index;
    goesTo.current = firstLine + laid.cut;
    return goesTo.current;
  };
  const cut = (along: number): number => {
    hands.cut(along);
    goesTo.current = blanket.cloths.length;
    return goesTo.current;
  };
  const press = ({ key, altKey, ctrlKey, metaKey, shiftKey }: Key): number | null => {
    if (altKey || ctrlKey || metaKey || shiftKey || game.isOver) return null;
    const on = at.current;
    if (on < firstLine) return pressCloth(on, key);
    if (on < firstSquare) return key === "Enter" || key === " " ? cut(on - firstLine) : null;
    const [right, down] = arrows[key] ?? [];
    if (right === undefined || down === undefined) return null;
    const { x, y } = placeOnBoard(blanket, on - firstSquare);
    const [toX, toY] = [Math.min(size - 1, Math.max(0, x + right)), y + down];
    return toY < 0 || toY >= size ? on : go(firstSquare + toY * size + toX);
  };
  const go = (to: number): number => {
    at.current = to;
    if (to >= firstSquare) setSquare(to - firstSquare);
    return to;
  };
  const tab = (by: 1 | -1): number | null => {
    if (isHeld) hands.letGo("back");
    const stops = [
      ...cloths.map((_, index) => index),
      ...lines.map(({ along }) => firstLine + along),
      firstSquare + square,
    ];
    const to = stops[stops.indexOf(at.current) + by];
    return to === undefined ? null : go(to);
  };
  const ringed = useBoardKeys(cells, around, press, tab);
  const onPage = ({ x, y, ...box }: Box) =>
    laidOut({ ...box, x: x - layout.whole.x, y: y - layout.whole.y }, layout.scale);
  const cell = (id: number, place: ViewStyle) => ({
    ref: (view: HostInstance | null) => {
      if (view) cells.current.set(id, view);
      return () => void cells.current.delete(id);
    },
    accessible: true,
    onFocus: () => void go(id),
    style: [styles.cell, place, ringed === id && styles.ringed] as ViewStyle[],
  });

  const boxOf = (cloth: Cloth, index: number): Box => {
    const corner = held?.index === index && !held.isLetGo ? held.over : laid.corners[index];
    if (typeof corner === "number") {
      const { x, y } = placeOnBoard(blanket, corner);
      return { ...boxOfCloth(cloth), x: x * drawnSquare, y: y * drawnSquare };
    }
    const { x, y, width, height } = placeBeside(layout, blanket, laid.cut, index);
    return { x: x - width / 2, y: y - height / 2, width, height };
  };

  return (
    <View
      role={"application" as ViewProps["role"]}
      aria-label={`${name}. Tab moves between cloths. Enter picks one up, the arrow keys move it, Enter lays it and Escape puts it back`}
      style={[styles.whole, laidOut({ ...layout.whole, x: 0, y: 0 }, layout.scale)]}
    >
      {cloths.map((cloth, index) => {
        const isOnBoard = (laid.corners[index] ?? null) !== null;
        const isPart = index >= blanket.cloths.length;
        const isThisHeld = isHeld && held.index === index;
        const actions = isThisHeld ? whileHeld : isOnBoard ? onBoard : isPart ? onPart : [];
        const act = (key: string) => {
          at.current = index;
          pressCloth(index, key);
        };
        return (
          <View
            // biome-ignore lint/suspicious/noArrayIndexKey: a cloth is its place.
            key={index}
            {...cell(index, onPage(boxOf(cloth, index)))}
            {...pressedByReader(() => act("Enter"))}
            role="button"
            aria-label={clothWords(blanket, laid, index, held)}
            tabIndex={0}
            onBlur={() => {
              const now = game.shown.get().held;
              if (now?.index === index) hands.letGo("back");
            }}
            accessibilityActions={actions}
            onAccessibilityAction={({ nativeEvent }: AccessibilityActionEvent) => {
              const action = actions.find(({ name }) => name === nativeEvent.actionName);
              if (action) act(action.key);
            }}
          />
        );
      })}
      {lines.map(({ along, ...box }) => (
        <View
          key={along}
          {...cell(firstLine + along, onPage(box))}
          {...pressedByReader(() => cut(along))}
          role="button"
          aria-label={cutLineWords(along)}
          tabIndex={0}
        />
      ))}
      <View
        role={"grid" as ViewProps["role"]}
        aria-label="The board. Arrow keys move between squares"
        style={[styles.whole, onPage(wholeBoard(size))]}
      >
        {Array.from({ length: size }, (_, row) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: a row is its place.
          <View key={row} role={"row" as ViewProps["role"]} style={styles.row}>
            {Array.from({ length: size }, (_, column) => {
              const each = row * size + column;
              return (
                <View
                  key={each}
                  {...cell(firstSquare + each, { position: "relative", width: side, height: side })}
                  role={"gridcell" as ViewProps["role"]}
                  aria-label={squareWords(blanket, left, each)}
                  tabIndex={each === square ? 0 : -1}
                />
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
}

const useStyles = stylesFrom(({ colours, lines, radii }) => ({
  whole: { position: "absolute", left: 0, top: 0 },
  row: { flexDirection: "row" },
  cell: { position: "absolute", borderRadius: radii.key },
  ringed: { borderWidth: lines.focus, borderColor: colours.focus },
}));
