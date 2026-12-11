import {
  createContext,
  type ReactNode,
  type RefObject,
  use,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  Animated,
  Easing,
  type HostInstance,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { RoundButton } from "../design/buttons";
import { sheet, text, useLayout } from "../design/styles";
import { boxShadow, colours, depth, lines, radii, spacing } from "../design/tokens";
import type { Box } from "../page/beside-list";
import type { Size } from "../page/sheet-camera";
import { useCovered, useInFront } from "./in-front";
import { useKeyboardHeight } from "./keyboard-height";
import { pulledAway, type SheetPlace, type SheetWidth, sheetPlace } from "./sheet-place";

const useNativeDriver = Platform.OS !== "web";
const moveMilliseconds = 260;
const easing = Easing.out(Easing.cubic);
const pullAfterPoints = 8;

type Shown = {
  id: string;
  label: string;
  width: SheetWidth;
  asking: boolean;
  besideCloses: boolean;
  close: () => void;
  content: ReactNode;
  above: ReactNode;
  inView: boolean;
  away: boolean;
  leaving: boolean;
};

type Snapshot = { sheets: readonly Shown[]; list: RefObject<HostInstance | null> | null };

class SheetsStore {
  #snapshot: Snapshot = { sheets: [], list: null };
  #lists: RefObject<HostInstance | null>[] = [];
  #listeners = new Set<() => void>();

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  snapshot = () => this.#snapshot;

  show(sheet: Omit<Shown, "leaving">) {
    const { sheets } = this.#snapshot;
    const shown = { ...sheet, leaving: false };
    this.#set({
      sheets: sheets.some(({ id }) => id === sheet.id)
        ? sheets.map((was) => (was.id === sheet.id ? shown : was))
        : [...sheets, shown],
    });
  }

  hide(id: string) {
    this.#set({
      sheets: this.#snapshot.sheets.map((was) => (was.id === id ? { ...was, leaving: true } : was)),
    });
  }

  remove(id: string) {
    const { sheets } = this.#snapshot;
    if (sheets.some((was) => was.id === id && was.leaving))
      this.#set({ sheets: sheets.filter((was) => was.id !== id) });
  }

  holdList(list: RefObject<HostInstance | null>) {
    this.#lists = [...this.#lists, list];
    this.#set({ list });
    return () => {
      this.#lists = this.#lists.filter((held) => held !== list);
      this.#set({ list: this.#lists.at(-1) ?? null });
    };
  }

  #set(change: Partial<Snapshot>) {
    this.#snapshot = { ...this.#snapshot, ...change };
    for (const listener of this.#listeners) listener();
  }
}

const SheetsContext = createContext<SheetsStore | null>(null);
const AwayContext = createContext<boolean | null>(null);

/** Lets the views inside it open sheets with `Sheet`, which `SheetLayer` draws over them. */
export function SheetsProvider({ children }: { children: ReactNode }) {
  const [store] = useState(() => new SheetsStore());
  return <SheetsContext value={store}>{children}</SheetsContext>;
}

/** Holds a view: the sheets opened inside it lie over its list, and go down while `away`, such as
 *  while all the cards show, coming back once it's not. */
export function SheetsAway({ away, children }: { away: boolean; children: ReactNode }) {
  return <AwayContext value={away}>{children}</AwayContext>;
}

function useSheets(): SheetsStore {
  const store = use(SheetsContext);
  if (!store) throw new Error("Sheets need a SheetsProvider around them.");
  return store;
}

/** A sheet over the view, holding `children`, while this is drawn and its view is in front. On a
 *  phone it rises from the foot, over the view dimmed behind it; on a wide screen it lies at the
 *  foot of the view's list, never over the page beside it. */
export function Sheet({
  label,
  width = "question",
  asking = false,
  besideCloses = false,
  onClose,
  above = null,
  children,
}: {
  /** What the sheet is, for screen readers. */
  label: string;
  width?: SheetWidth;
  /** Waits for an answer: dims the view on every screen, and a tap beside it does nothing. */
  asking?: boolean;
  /** Closes it at a tap beside it on a wide screen too, where the view isn't dimmed behind it. */
  besideCloses?: boolean;
  /** Closes it, by its Close button, or on a phone by pulling it down or tapping beside it. */
  onClose: () => void;
  /** Lies over its top edge and moves with it, such as a menu lifted out of it. */
  above?: ReactNode;
  children: ReactNode;
}) {
  const store = useSheets();
  const id = useId();
  const covered = useCovered();
  const inFront = useInFront() && !covered;
  const away = use(AwayContext);
  const latestClose = useRef(onClose);
  latestClose.current = onClose;
  useLayoutEffect(() => {
    if (inFront)
      store.show({
        id,
        label,
        width,
        asking,
        besideCloses,
        close: () => latestClose.current(),
        content: children,
        above,
        inView: away !== null,
        away: away === true,
      });
  });
  useLayoutEffect(() => {
    if (!inFront) return;
    return () => store.hide(id);
  }, [inFront, store, id]);
  return null;
}

/** Lays sheets over `list` on a wide screen while `holding`, rather than in the middle of the
 *  view. */
export function useSheetsOverList(list: RefObject<HostInstance | null>, holding: boolean) {
  const store = useSheets();
  const covered = useCovered();
  const inFront = useInFront() && !covered;
  useLayoutEffect(
    () => (holding && inFront ? store.holdList(list) : undefined),
    [holding, inFront, store, list],
  );
}

/** Where the list that the view in front holds with `useSheetsOverList` lies on a wide screen, as a
 *  box in `layer`'s points, measured whenever `measuring` starts and when `measure` is called, such
 *  as once the layer is laid out. Null on a phone, or while no list is held. */
export function useHeldList(
  layer: RefObject<HostInstance | null>,
  measuring: boolean,
): { box: Box | null; measure: () => void } {
  const store = useSheets();
  const { list } = useSyncExternalStore(store.subscribe, store.snapshot);
  const { wide } = useLayout();
  const [box, setBox] = useState<Box | null>(null);
  const measure = useCallback(() => {
    const over = layer.current;
    const column = list?.current;
    if (!wide || !over || !column) {
      setBox(null);
      return;
    }
    over.measureInWindow((x, y) =>
      column.measureInWindow((left, top, width, height) =>
        setBox({ left: left - x, top: top - y, width, height }),
      ),
    );
  }, [wide, layer, list]);
  useEffect(() => {
    if (measuring) measure();
  }, [measuring, measure]);
  return { box, measure };
}

/** The heading across the top of a sheet, over a faint red rule, as on an index card: a question,
 *  or a `label` naming what the sheet is for. With `onClose`, the sheet's Close button sits beside
 *  it. */
export function SheetHeading({
  title,
  label = false,
  onClose,
}: {
  title: string;
  label?: boolean;
  onClose?: () => void;
}) {
  return (
    <View style={styles.heading}>
      <Text style={[label ? text.label : text.heading, styles.headingText]} role="heading">
        {title}
      </Text>
      {onClose ? (
        <View style={styles.close}>
          <RoundButton label="Close" picture="close" onPress={onClose} />
        </View>
      ) : null}
    </View>
  );
}

/** What a sheet holds under its heading, or `alone`, with no heading above it. */
export function SheetBody({ alone = false, children }: { alone?: boolean; children: ReactNode }) {
  return <View style={alone ? styles.alone : styles.body}>{children}</View>;
}

/** Draws the sheets open over the view, the last opened on top, each rising into its place and
 *  going back down once closed or away. Lay it over the whole frame. */
export function SheetLayer() {
  const store = useSheets();
  const { sheets } = useSyncExternalStore(store.subscribe, store.snapshot);
  const layout = useLayout();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  const layerRef = useRef<HostInstance>(null);
  const [layer, setLayer] = useState<Size>({ width: 0, height: 0 });
  const overList = sheets.some((shown) => shown.inView && !shown.away && !shown.leaving);
  const { box: listBox, measure: measureList } = useHeldList(layerRef, overList);

  return (
    <View
      ref={layerRef}
      style={styles.layer}
      onLayout={({ nativeEvent }) => {
        setLayer({ width: nativeEvent.layout.width, height: nativeEvent.layout.height });
        if (overList) measureList();
      }}
    >
      {sheets.map((shown) => (
        <PlacedSheet
          key={shown.id}
          shown={shown}
          place={sheetPlace({
            layer,
            layout,
            width: shown.width,
            keyboard,
            insets,
            list: shown.inView ? listBox : null,
          })}
          dimmed={!layout.wide || shown.asking}
          pullable={!layout.wide}
          onGone={() => store.remove(shown.id)}
        />
      ))}
    </View>
  );
}

function PlacedSheet({
  shown,
  place,
  dimmed,
  pullable,
  onGone,
}: {
  shown: Shown;
  place: SheetPlace;
  dimmed: boolean;
  pullable: boolean;
  onGone: () => void;
}) {
  const [motion] = useState(() => ({
    in: new Animated.Value(0),
    away: new Animated.Value(10_000),
    pull: new Animated.Value(0),
  }));
  const [height, setHeight] = useState(0);
  const latest = useRef({ shown, height, onGone });
  latest.current = { shown, height, onGone };
  const below = height + place.bottom;
  const down = shown.leaving || shown.away;

  useEffect(() => {
    if (height === 0) return;
    motion.away.setValue(below);
  }, [motion, height, below]);

  useEffect(() => {
    if (height === 0) {
      if (shown.leaving) latest.current.onGone();
      return;
    }
    const moves = [
      Animated.timing(motion.in, {
        toValue: down ? 0 : 1,
        duration: moveMilliseconds,
        easing,
        useNativeDriver,
      }),
    ];
    if (down)
      moves.push(
        Animated.timing(motion.pull, {
          toValue: 0,
          duration: moveMilliseconds,
          easing,
          useNativeDriver,
        }),
      );
    const moving = Animated.parallel(moves);
    moving.start(({ finished }) => {
      if (finished && latest.current.shown.leaving) latest.current.onGone();
    });
    return () => moving.stop();
  }, [motion, height, shown.leaving, down]);

  const responder = useMemo(() => {
    const letGo = (dy: number, speed: number) => {
      if (pulledAway(dy, latest.current.height, speed)) latest.current.shown.close();
      else Animated.spring(motion.pull, { toValue: 0, useNativeDriver }).start();
    };
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_, { dx, dy }) =>
        dy > pullAfterPoints && Math.abs(dy) > Math.abs(dx),
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, { dy }) => motion.pull.setValue(Math.max(0, dy)),
      onPanResponderRelease: (_, { dy, vy }) => letGo(dy, vy),
      onPanResponderTerminate: (_, { dy, vy }) => letGo(dy, vy),
    });
  }, [motion]);

  const lowered = Animated.add(
    Animated.multiply(Animated.subtract(1, motion.in), motion.away),
    motion.pull,
  );
  const blocking = (dimmed || shown.besideCloses) && !down;
  const beside = blocking ? (
    <Pressable
      style={StyleSheet.absoluteFill}
      accessible={false}
      aria-hidden
      focusable={false}
      onPress={() => (shown.asking ? undefined : shown.close())}
    />
  ) : null;

  return (
    <View style={[StyleSheet.absoluteFill, blocking ? styles.blocking : styles.passing]}>
      {dimmed ? (
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            styles.dim,
            blocking ? null : styles.inert,
            { opacity: motion.in },
          ]}
        >
          {beside}
        </Animated.View>
      ) : (
        beside
      )}
      <Animated.View
        {...(pullable ? responder.panHandlers : null)}
        role="dialog"
        aria-label={shown.label}
        aria-modal={blocking}
        aria-hidden={down}
        onLayout={({ nativeEvent }) => setHeight(nativeEvent.layout.height)}
        style={[
          styles.placed,
          down ? styles.inert : null,
          {
            left: place.left,
            width: place.width,
            bottom: place.bottom,
            transform: [{ translateY: lowered }],
          },
        ]}
      >
        <View
          style={[
            styles.sheet,
            shown.width === "capture" ? styles.capture : null,
            { maxHeight: place.maxHeight },
          ]}
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            bounces={false}
            style={styles.scroll}
            contentContainerStyle={styles.content}
          >
            {shown.content}
          </ScrollView>
        </View>
        {shown.above ? <View style={styles.above}>{shown.above}</View> : null}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  layer: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    overflow: "hidden",
    pointerEvents: "box-none",
  },
  blocking: { pointerEvents: "auto" },
  passing: { pointerEvents: "box-none" },
  inert: { pointerEvents: "none" },
  dim: { backgroundColor: colours.dimmed },
  placed: { position: "absolute" },
  sheet: { ...sheet, overflow: "hidden" },
  capture: { borderRadius: radii.capture, boxShadow: boxShadow(depth.lifted) },
  above: { position: "absolute", left: 0, right: 0, bottom: "100%", pointerEvents: "box-none" },
  scroll: { flexGrow: 0 },
  content: { flexGrow: 0 },
  heading: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.small,
    paddingTop: spacing.large,
    paddingBottom: spacing.medium,
    paddingHorizontal: spacing.extraLarge,
    borderBottomColor: colours.margin,
    borderBottomWidth: lines.stroke,
  },
  headingText: { flex: 1 },
  close: { marginVertical: -spacing.medium, marginRight: -spacing.small },
  body: {
    gap: spacing.medium,
    paddingTop: spacing.medium,
    paddingBottom: spacing.large,
    paddingHorizontal: spacing.extraLarge,
  },
  alone: { gap: spacing.medium, paddingVertical: spacing.medium, paddingHorizontal: spacing.large },
});
